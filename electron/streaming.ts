import { app } from 'electron';
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import type {
  StreamEngineStatus,
  StreamProvider,
  StreamSearchResult,
  Track,
} from '../src/types/audio';

const execFileAsync = promisify(execFile);

const YTDLP_RELEASE_URL =
  'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';

const STREAM_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const SC_CLIENT_ID_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const YT_VISITOR_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

const YT_WEB_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const YT_VISIONOS_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

export interface ResolvedAudioStream {
  streamUrl: string;
  mimeType: string;
  headers: Record<string, string>;
  isHls: boolean;
  formatId?: string;
  duration?: number;
  expiresAt: number;
}

interface ScTranscoding {
  url: string;
  snipped?: boolean;
  format?: {
    protocol?: string;
    mime_type?: string;
  };
}

interface ScTrackData {
  id?: number;
  title?: string;
  permalink_url?: string;
  duration?: number;
  artwork_url?: string;
  user?: { username?: string; avatar_url?: string };
  media?: { transcodings?: ScTranscoding[] };
}

const resolvedCache = new Map<string, ResolvedAudioStream>();
const inflightResolve = new Map<string, Promise<ResolvedAudioStream>>();
const searchCache = new Map<string, { results: StreamSearchResult[]; expiresAt: number }>();
const scTranscodingsCache = new Map<
  string,
  { transcodings: ScTranscoding[]; duration?: number }
>();

let binaryDownloadPromise: Promise<string> | null = null;
let cachedBinaryPath: string | null = null;
let scClientId: { value: string; expiresAt: number } | null = null;
let scClientIdPromise: Promise<string | null> | null = null;
let ytVisitorData: { value: string; expiresAt: number } | null = null;
let ytVisitorPromise: Promise<string | null> | null = null;

async function isValidBinary(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile() && stat.size > 1_000_000;
  } catch {
    return false;
  }
}

export async function ensureYtDlpBinary(): Promise<string> {
  if (cachedBinaryPath && (await isValidBinary(cachedBinaryPath))) {
    return cachedBinaryPath;
  }

  const candidates = [
    path.join(process.resourcesPath || '', 'bin', 'yt-dlp.exe'),
    path.resolve('bin', 'yt-dlp.exe'),
    path.join(app.getPath('userData'), 'bin', 'yt-dlp.exe'),
  ];

  for (const candidate of candidates) {
    if (candidate && (await isValidBinary(candidate))) {
      cachedBinaryPath = candidate;
      return candidate;
    }
  }

  const fallbackTarget = candidates[2];
  if (!binaryDownloadPromise) {
    binaryDownloadPromise = (async () => {
      await fs.mkdir(path.dirname(fallbackTarget), { recursive: true });
      const res = await fetch(YTDLP_RELEASE_URL, { redirect: 'follow' });
      if (!res.ok) {
        throw new Error(`Falha ao baixar motor de streaming (HTTP ${res.status})`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const tmp = `${fallbackTarget}.${process.pid}.tmp`;
      await fs.writeFile(tmp, buf);
      await fs.rename(tmp, fallbackTarget);
      cachedBinaryPath = fallbackTarget;
      return fallbackTarget;
    })().finally(() => {
      binaryDownloadPromise = null;
    });
  }

  return binaryDownloadPromise;
}

export async function getStreamEngineStatus(): Promise<StreamEngineStatus> {
  try {
    const bin = await ensureYtDlpBinary();
    return { ready: true, binaryPath: bin };
  } catch (err) {
    return {
      ready: false,
      error: err instanceof Error ? err.message : 'Motor yt-dlp indisponível',
    };
  }
}

export function detectStreamProvider(rawUrl: string): StreamProvider | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
      return 'youtube';
    }
    if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com')) {
      return 'soundcloud';
    }
    return null;
  } catch {
    return null;
  }
}

function stableStreamTrackId(sourceUrl: string): string {
  return crypto.createHash('sha1').update(sourceUrl.trim()).digest('hex').slice(0, 16);
}

function parseDurationText(text?: string): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] ?? 0;
}

function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const seg = u.pathname.split('/').filter(Boolean)[0];
      return seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    const v = u.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const parts = u.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'shorts' || parts[0] === 'embed') && /^[a-zA-Z0-9_-]{11}$/.test(parts[1] || '')) {
      return parts[1];
    }
    return null;
  } catch {
    return null;
  }
}

function extractBestThumbnail(entry: Record<string, unknown>): string | undefined {
  if (typeof entry.thumbnail === 'string' && entry.thumbnail.startsWith('http')) {
    return entry.thumbnail;
  }
  const thumbs = entry.thumbnails;
  if (Array.isArray(thumbs) && thumbs.length > 0) {
    for (let i = thumbs.length - 1; i >= 0; i--) {
      const t = thumbs[i] as { url?: unknown };
      if (typeof t?.url === 'string' && t.url.startsWith('http')) {
        return t.url;
      }
    }
  }
  return undefined;
}

function normalizeEntryUrl(
  entry: Record<string, unknown>,
  provider: StreamProvider
): string | null {
  const webpage = typeof entry.webpage_url === 'string' ? entry.webpage_url : null;
  if (webpage && webpage.startsWith('http')) return webpage;

  const url = typeof entry.url === 'string' ? entry.url : null;
  if (url && url.startsWith('http')) return url;

  const id = typeof entry.id === 'string' ? entry.id : url;
  if (provider === 'youtube' && id) {
    return `https://www.youtube.com/watch?v=${id}`;
  }
  return null;
}

function guessAudioMime(ext?: unknown, acodec?: unknown): string {
  const e = typeof ext === 'string' ? ext.toLowerCase() : '';
  const c = typeof acodec === 'string' ? acodec.toLowerCase() : '';
  if (e === 'mp3' || c.includes('mp3')) return 'audio/mpeg';
  if (e === 'm4a' || e === 'mp4' || e === 'aac' || c.includes('mp4a')) return 'audio/mp4';
  if (e === 'webm' || c.includes('opus')) return 'audio/webm';
  if (e === 'ogg' || e === 'opus') return 'audio/ogg';
  return 'audio/mp4';
}

async function runYtDlpJson(args: string[]): Promise<Record<string, unknown>> {
  const bin = await ensureYtDlpBinary();
  const { stdout } = await execFileAsync(bin, args, {
    maxBuffer: 24 * 1024 * 1024,
    windowsHide: true,
    timeout: 45000,
  });
  return JSON.parse(stdout) as Record<string, unknown>;
}

// ---------- Fast Native SoundCloud API v2 ----------

export async function warmSoundCloudClientId(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && scClientId && scClientId.expiresAt > Date.now()) {
    return scClientId.value;
  }
  if (scClientIdPromise && !forceRefresh) {
    return scClientIdPromise;
  }

  scClientIdPromise = (async () => {
    try {
      const homeRes = await fetch('https://soundcloud.com', {
        headers: { 'User-Agent': YT_WEB_UA },
      });
      if (!homeRes.ok) return null;
      const html = await homeRes.text();
      const scriptUrls = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js/g)].map(
        (m) => m[0]
      );
      for (const scriptUrl of scriptUrls.reverse()) {
        const jsRes = await fetch(scriptUrl, { headers: { 'User-Agent': YT_WEB_UA } });
        if (!jsRes.ok) continue;
        const js = await jsRes.text();
        const match =
          /client_id:"([a-zA-Z0-9]{20,40})"/.exec(js) ||
          /client_id=([a-zA-Z0-9]{20,40})/.exec(js);
        if (match) {
          scClientId = { value: match[1], expiresAt: Date.now() + SC_CLIENT_ID_TTL_MS };
          return match[1];
        }
      }
      return null;
    } catch {
      return null;
    } finally {
      scClientIdPromise = null;
    }
  })();

  return scClientIdPromise;
}

function normalizeScArtwork(raw?: string): string | undefined {
  if (!raw) return undefined;
  return raw.replace('-large.', '-t500x500.');
}

function mapScTrack(t: ScTrackData, albumOverride?: string): Track | null {
  const sourceUrl = t.permalink_url?.trim();
  if (!sourceUrl) return null;

  const transcodings = t.media?.transcodings;
  const durationSec =
    typeof t.duration === 'number' && Number.isFinite(t.duration)
      ? Math.round(t.duration / 1000)
      : 0;
  if (Array.isArray(transcodings) && transcodings.length > 0) {
    scTranscodingsCache.set(sourceUrl, { transcodings, duration: durationSec });
  }

  const title = t.title?.trim() || 'Faixa SoundCloud';
  const artist = t.user?.username?.trim() || 'SoundCloud';
  const thumb = normalizeScArtwork(t.artwork_url || t.user?.avatar_url);

  return {
    id: stableStreamTrackId(sourceUrl),
    filePath: sourceUrl,
    fileName: `${title}.soundcloud`,
    format: 'SOUNDCLOUD',
    title,
    artist,
    album: albumOverride || 'SoundCloud Stream',
    duration: durationSec,
    sampleRate: 48000,
    bitrate: 160,
    channels: 2,
    coverDataUrl: thumb,
    mtimeMs: 0,
    addedAt: Date.now(),
    source: 'soundcloud',
    sourceUrl,
  };
}

async function fetchScJson(urlWithParams: string): Promise<Record<string, unknown>> {
  let cid = await warmSoundCloudClientId();
  if (!cid) throw new Error('SC client_id unavailable');

  const joiner = urlWithParams.includes('?') ? '&' : '?';
  let res = await fetch(`${urlWithParams}${joiner}client_id=${cid}`, {
    headers: { 'User-Agent': YT_WEB_UA },
  });
  if (res.status === 401 || res.status === 403) {
    cid = await warmSoundCloudClientId(true);
    if (!cid) throw new Error('SC client_id refresh failed');
    res = await fetch(`${urlWithParams}${joiner}client_id=${cid}`, {
      headers: { 'User-Agent': YT_WEB_UA },
    });
  }
  if (!res.ok) {
    throw new Error(`SoundCloud API HTTP ${res.status}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

async function fastSoundCloudSearch(query: string): Promise<StreamSearchResult[]> {
  const json = await fetchScJson(
    `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&limit=12`
  );
  const collection = Array.isArray(json.collection) ? (json.collection as ScTrackData[]) : [];
  const results: StreamSearchResult[] = [];
  for (const item of collection) {
    const mapped = mapScTrack(item);
    if (!mapped) continue;
    results.push({
      id: mapped.id,
      source: 'soundcloud',
      sourceUrl: mapped.sourceUrl!,
      title: mapped.title,
      artist: mapped.artist,
      duration: mapped.duration,
      thumbnailUrl: mapped.coverDataUrl,
    });
  }
  return results;
}

async function fastSoundCloudResolve(sourceUrl: string): Promise<ResolvedAudioStream> {
  const cleanUrl = sourceUrl.trim();
  let entry = scTranscodingsCache.get(cleanUrl);

  if (!entry || entry.transcodings.length === 0) {
    const data = (await fetchScJson(
      `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(cleanUrl)}`
    )) as unknown as ScTrackData;
    const mapped = mapScTrack(data);
    if (mapped) {
      entry = scTranscodingsCache.get(mapped.sourceUrl || cleanUrl);
    }
    if (!entry && Array.isArray(data.media?.transcodings)) {
      entry = {
        transcodings: data.media.transcodings,
        duration:
          typeof data.duration === 'number' ? Math.round(data.duration / 1000) : undefined,
      };
    }
  }

  const transcodings = (entry?.transcodings ?? []).filter((t) => t.url && !t.snipped);
  if (transcodings.length === 0) {
    throw new Error('No playable SoundCloud transcodings');
  }

  // Prefer progressive non-HLS if available, else HLS AAC/fMP4 (audio/mp4), else any HLS
  const picked =
    transcodings.find((t) => t.format?.protocol === 'progressive') ||
    transcodings.find(
      (t) =>
        t.format?.protocol === 'hls' &&
        (t.format?.mime_type || '').toLowerCase().includes('mp4')
    ) ||
    transcodings.find((t) => t.format?.protocol === 'hls') ||
    transcodings[0];

  const resolvedData = await fetchScJson(picked.url);
  const streamUrl = typeof resolvedData.url === 'string' ? resolvedData.url : '';
  if (!streamUrl) {
    throw new Error('SoundCloud transcoding returned empty url');
  }

  const isHls =
    picked.format?.protocol === 'hls' || streamUrl.toLowerCase().includes('.m3u8');
  const mimeRaw = (picked.format?.mime_type || '').toLowerCase();
  const mimeType = mimeRaw.includes('mpeg') ? 'audio/mpeg' : 'audio/mp4';

  return {
    streamUrl,
    mimeType,
    headers: {},
    isHls,
    duration: entry?.duration,
    expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
  };
}

async function fastSoundCloudImportUrl(rawUrl: string): Promise<Track[]> {
  const data = await fetchScJson(
    `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(rawUrl.trim())}`
  );
  if (data.kind === 'playlist') {
    const playlistName =
      (typeof data.title === 'string' && data.title.trim()) || 'SoundCloud Playlist';
    const rawTracks = Array.isArray(data.tracks) ? (data.tracks as ScTrackData[]) : [];
    const hydrated: ScTrackData[] = [];
    const missingIds: number[] = [];

    for (const rt of rawTracks) {
      if (rt.permalink_url && rt.media?.transcodings) {
        hydrated.push(rt);
      } else if (typeof rt.id === 'number') {
        missingIds.push(rt.id);
      }
    }

    if (missingIds.length > 0) {
      for (let i = 0; i < missingIds.length; i += 40) {
        const batch = missingIds.slice(i, i + 40).join(',');
        const cid = await warmSoundCloudClientId();
        if (!cid) break;
        const res = await fetch(
          `https://api-v2.soundcloud.com/tracks?ids=${batch}&client_id=${cid}`,
          { headers: { 'User-Agent': YT_WEB_UA } }
        );
        if (res.ok) {
          const batchTracks = (await res.json()) as ScTrackData[];
          if (Array.isArray(batchTracks)) hydrated.push(...batchTracks);
        }
      }
    }

    return hydrated
      .map((t) => mapScTrack(t, playlistName))
      .filter((t): t is Track => t !== null);
  }

  const single = mapScTrack(data as unknown as ScTrackData);
  return single ? [single] : [];
}

// ---------- Fast Native YouTube InnerTube ----------

async function fastYoutubeSearch(query: string): Promise<StreamSearchResult[]> {
  const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': YT_WEB_UA,
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20250101.00.00',
          hl: 'pt',
          gl: 'BR',
        },
      },
      query,
    }),
  });
  if (!res.ok) {
    throw new Error(`YT search HTTP ${res.status}`);
  }
  const json = (await res.json()) as Record<string, unknown>;
  const primary = (
    json?.contents as Record<string, unknown> | undefined
  )?.twoColumnSearchResultsRenderer as Record<string, unknown> | undefined;
  const sections =
    ((
      (primary?.primaryContents as Record<string, unknown> | undefined)
        ?.sectionListRenderer as Record<string, unknown> | undefined
    )?.contents as Array<Record<string, unknown>>) || [];

  const results: StreamSearchResult[] = [];
  for (const sec of sections) {
    const items =
      ((sec?.itemSectionRenderer as Record<string, unknown> | undefined)
        ?.contents as Array<Record<string, unknown>>) || [];
    for (const item of items) {
      const v = item?.videoRenderer as Record<string, unknown> | undefined;
      const videoId = typeof v?.videoId === 'string' ? v.videoId : null;
      if (!videoId) continue;

      const lengthSimple = (v?.lengthText as { simpleText?: string } | undefined)?.simpleText;
      const duration = parseDurationText(lengthSimple);
      // Skip live streams without VOD duration
      if (!lengthSimple || duration <= 0) continue;

      const titleRuns = (v?.title as { runs?: Array<{ text?: string }> } | undefined)?.runs;
      const title =
        titleRuns?.map((r) => r.text || '').join('').trim() || 'Sem título';

      const ownerRuns =
        (v?.ownerText as { runs?: Array<{ text?: string }> } | undefined)?.runs ||
        (v?.longBylineText as { runs?: Array<{ text?: string }> } | undefined)?.runs;
      const artist =
        ownerRuns?.map((r) => r.text || '').join('').trim() || 'YouTube';

      const thumbs = (v?.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)
        ?.thumbnails;
      const thumbnailUrl =
        thumbs?.[thumbs.length - 1]?.url ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      const sourceUrl = `https://www.youtube.com/watch?v=${videoId}`;
      results.push({
        id: stableStreamTrackId(sourceUrl),
        source: 'youtube',
        sourceUrl,
        title,
        artist,
        duration,
        thumbnailUrl,
      });

      if (results.length >= 12) return results;
    }
  }
  return results;
}

export async function warmYouTubeVisitorData(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && ytVisitorData && ytVisitorData.expiresAt > Date.now()) {
    return ytVisitorData.value;
  }
  if (ytVisitorPromise && !forceRefresh) {
    return ytVisitorPromise;
  }

  ytVisitorPromise = (async () => {
    try {
      const res = await fetch('https://www.youtube.com/embed/dQw4w9WgXcQ', {
        headers: { 'User-Agent': YT_WEB_UA },
      });
      if (!res.ok) return null;
      const html = await res.text();
      const m = /"VISITOR_DATA":"([^"]+)"/.exec(html);
      if (m?.[1]) {
        ytVisitorData = { value: m[1], expiresAt: Date.now() + YT_VISITOR_TTL_MS };
        return m[1];
      }
      return null;
    } catch {
      return null;
    } finally {
      ytVisitorPromise = null;
    }
  })();

  return ytVisitorPromise;
}

async function fastYoutubeResolve(sourceUrl: string): Promise<ResolvedAudioStream> {
  const videoId = extractYouTubeVideoId(sourceUrl);
  if (!videoId) {
    throw new Error('Could not extract YouTube videoId');
  }

  const requestPlayer = async (visitorData: string | null) => {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': YT_VISIONOS_UA,
        ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'VISIONOS',
            clientVersion: '0.1',
            deviceMake: 'Apple',
            deviceModel: 'RealityDevice14,1',
            osName: 'visionOS',
            osVersion: '1.3.21O771',
            hl: 'en',
            timeZone: 'UTC',
            utcOffsetMinutes: 0,
            ...(visitorData ? { visitorData } : {}),
          },
        },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true,
      }),
    });
    if (!res.ok) {
      throw new Error(`YT player HTTP ${res.status}`);
    }
    return (await res.json()) as {
      playabilityStatus?: { status?: string };
      videoDetails?: { lengthSeconds?: string };
      streamingData?: {
        adaptiveFormats?: Array<{
          url?: string;
          mimeType?: string;
          bitrate?: number;
        }>;
      };
    };
  };

  let vd = await warmYouTubeVisitorData();
  let json = await requestPlayer(vd);

  if (json.playabilityStatus?.status !== 'OK') {
    vd = await warmYouTubeVisitorData(true);
    json = await requestPlayer(vd);
  }

  if (json.playabilityStatus?.status !== 'OK') {
    throw new Error(`YT playability=${json.playabilityStatus?.status || 'UNKNOWN'}`);
  }

  const audioFormats = (json.streamingData?.adaptiveFormats || [])
    .filter((f) => {
      if (!f.url || !f.mimeType) return false;
      const mt = f.mimeType.toLowerCase();
      return (
        (mt.startsWith('audio/webm') || mt.startsWith('audio/mp4')) &&
        (mt.includes('opus') || mt.includes('mp4a'))
      );
    })
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

  const best = audioFormats[0];
  if (!best?.url) {
    throw new Error('No Chromium-playable audio format from YT VISIONOS player');
  }

  const rawMime = (best.mimeType || 'audio/mp4').split(';')[0].trim();
  const dur = json.videoDetails?.lengthSeconds
    ? Number.parseInt(json.videoDetails.lengthSeconds, 10)
    : undefined;

  return {
    streamUrl: best.url,
    mimeType: rawMime,
    headers: { 'User-Agent': YT_VISIONOS_UA },
    isHls: false,
    duration: Number.isFinite(dur) ? dur : undefined,
    expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
  };
}

// ---------- Public API (Fast Native + Automatic yt-dlp Fallback) ----------

export async function searchStream(
  provider: StreamProvider,
  query: string
): Promise<StreamSearchResult[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

  const cacheKey = `${provider}::${cleaned.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.results;
  }

  let results: StreamSearchResult[] = [];
  try {
    results =
      provider === 'youtube'
        ? await fastYoutubeSearch(cleaned)
        : await fastSoundCloudSearch(cleaned);
  } catch (err) {
    console.warn(`Fast ${provider} search failed, falling back to yt-dlp:`, err);
  }

  if (results.length === 0) {
    const prefix = provider === 'youtube' ? 'ytsearch12:' : 'scsearch12:';
    const data = await runYtDlpJson([
      '--flat-playlist',
      '--dump-single-json',
      '--no-warnings',
      '--quiet',
      '--skip-download',
      `${prefix}${cleaned}`,
    ]);

    const entries = Array.isArray(data.entries)
      ? (data.entries as Array<Record<string, unknown>>)
      : [];

    for (const entry of entries) {
      const sourceUrl = normalizeEntryUrl(entry, provider);
      if (!sourceUrl) continue;

      const title =
        (typeof entry.title === 'string' && entry.title.trim()) || 'Sem título';
      const artist =
        (typeof entry.uploader === 'string' && entry.uploader.trim()) ||
        (typeof entry.channel === 'string' && entry.channel.trim()) ||
        (typeof entry.artist === 'string' && entry.artist.trim()) ||
        (provider === 'youtube' ? 'YouTube' : 'SoundCloud');
      const duration =
        typeof entry.duration === 'number' && Number.isFinite(entry.duration)
          ? entry.duration
          : 0;

      results.push({
        id: stableStreamTrackId(sourceUrl),
        source: provider,
        sourceUrl,
        title,
        artist,
        duration,
        thumbnailUrl: extractBestThumbnail(entry),
      });
    }
  }

  if (results.length > 0) {
    searchCache.set(cacheKey, {
      results,
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
    });
  }
  return results;
}

export async function importStreamUrl(rawUrl: string): Promise<Track[]> {
  const provider = detectStreamProvider(rawUrl);
  if (!provider) {
    throw new Error('URL inválida. Informe um link do YouTube ou SoundCloud.');
  }

  if (provider === 'soundcloud') {
    try {
      const fastTracks = await fastSoundCloudImportUrl(rawUrl);
      if (fastTracks.length > 0) return fastTracks;
    } catch (err) {
      console.warn('Fast SoundCloud URL import failed, falling back to yt-dlp:', err);
    }
  }

  const data = await runYtDlpJson([
    '--flat-playlist',
    '--dump-single-json',
    '--no-warnings',
    '--quiet',
    '--skip-download',
    rawUrl.trim(),
  ]);

  const rawEntries = Array.isArray(data.entries)
    ? (data.entries as Array<Record<string, unknown>>)
    : [data];

  const tracks: Track[] = [];
  for (const entry of rawEntries) {
    const sourceUrl = normalizeEntryUrl(entry, provider) || rawUrl.trim();
    const title =
      (typeof entry.title === 'string' && entry.title.trim()) || 'Faixa Online';
    const artist =
      (typeof entry.artist === 'string' && entry.artist.trim()) ||
      (typeof entry.uploader === 'string' && entry.uploader.trim()) ||
      (typeof entry.channel === 'string' && entry.channel.trim()) ||
      (provider === 'youtube' ? 'YouTube' : 'SoundCloud');
    const album =
      (typeof data.title === 'string' && Array.isArray(data.entries) && data.title.trim()) ||
      (provider === 'youtube' ? 'YouTube Stream' : 'SoundCloud Stream');
    const duration =
      typeof entry.duration === 'number' && Number.isFinite(entry.duration)
        ? entry.duration
        : 0;
    const abr =
      typeof entry.abr === 'number' && entry.abr > 0 ? Math.round(entry.abr) : 160;

    tracks.push({
      id: stableStreamTrackId(sourceUrl),
      filePath: sourceUrl,
      fileName: `${title}.${provider}`,
      format: provider === 'youtube' ? 'YOUTUBE' : 'SOUNDCLOUD',
      title,
      artist,
      album,
      duration,
      sampleRate: 48000,
      bitrate: abr,
      channels: 2,
      coverDataUrl: extractBestThumbnail(entry) ?? extractBestThumbnail(data),
      mtimeMs: 0,
      addedAt: Date.now(),
      source: provider,
      sourceUrl,
    });
  }

  return tracks;
}

export async function resolveAudioStream(
  sourceUrl: string,
  options: boolean | { forceRefresh?: boolean; skipFast?: boolean } = false
): Promise<ResolvedAudioStream> {
  const forceRefresh =
    typeof options === 'boolean' ? options : Boolean(options.forceRefresh);
  const skipFast =
    typeof options === 'boolean' ? false : Boolean(options.skipFast);

  const key = sourceUrl.trim();
  if (!forceRefresh) {
    const cached = resolvedCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }
  } else {
    resolvedCache.delete(key);
  }

  const pending = inflightResolve.get(key);
  if (pending) return pending;

  const task = (async (): Promise<ResolvedAudioStream> => {
    const provider = detectStreamProvider(key);

    if (!skipFast) {
      if (provider === 'youtube') {
        try {
          const fast = await fastYoutubeResolve(key);
          resolvedCache.set(key, fast);
          return fast;
        } catch (err) {
          console.warn('Fast YT resolve failed, falling back to yt-dlp:', err);
        }
      } else if (provider === 'soundcloud') {
        try {
          const fast = await fastSoundCloudResolve(key);
          resolvedCache.set(key, fast);
          return fast;
        } catch (err) {
          console.warn('Fast SC resolve failed, falling back to yt-dlp:', err);
        }
      }
    }

    const info = await runYtDlpJson([
      '-j',
      '--no-playlist',
      '--no-warnings',
      '--quiet',
      '-f',
      'bestaudio[protocol^=http][protocol!*=m3u8][ext!=m3u8]/bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio[ext=mp3]/bestaudio',
      key,
    ]);

    const streamUrl = typeof info.url === 'string' ? info.url : '';
    if (!streamUrl) {
      throw new Error('Não foi possível obter URL de áudio para esta faixa.');
    }

    const protocol = typeof info.protocol === 'string' ? info.protocol.toLowerCase() : '';
    const ext = typeof info.ext === 'string' ? info.ext.toLowerCase() : '';
    const isHls =
      protocol.includes('m3u8') || ext === 'm3u8' || streamUrl.includes('.m3u8');

    const rawHeaders = (info.http_headers ?? {}) as Record<string, string>;
    const headers: Record<string, string> = {};
    for (const [hk, hv] of Object.entries(rawHeaders)) {
      if (typeof hv === 'string') {
        headers[hk] = hv;
      }
    }

    const resolved: ResolvedAudioStream = {
      streamUrl,
      mimeType: guessAudioMime(info.ext, info.acodec),
      headers,
      isHls,
      formatId: typeof info.format_id === 'string' ? info.format_id : undefined,
      duration:
        typeof info.duration === 'number' && Number.isFinite(info.duration)
          ? info.duration
          : undefined,
      expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
    };

    resolvedCache.set(key, resolved);
    return resolved;
  })().finally(() => {
    inflightResolve.delete(key);
  });

  inflightResolve.set(key, task);
  return task;
}

export async function prefetchStream(sourceUrl: string): Promise<void> {
  if (!detectStreamProvider(sourceUrl)) return;
  try {
    await resolveAudioStream(sourceUrl);
  } catch {
    // Ignore prefetch errors
  }
}

export async function createHlsFallbackStream(
  sourceUrl: string,
  formatId?: string
): Promise<ReadableStream<Uint8Array>> {
  const bin = await ensureYtDlpBinary();
  const child = spawn(
    bin,
    [
      '-q',
      '--no-warnings',
      '--no-playlist',
      '-f',
      formatId || 'bestaudio',
      '-o',
      '-',
      sourceUrl,
    ],
    {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }
  );

  const webStream = Readable.toWeb(child.stdout) as unknown as ReadableStream<Uint8Array>;
  const reader = webStream.getReader();

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        controller.enqueue(value);
      } catch (err) {
        controller.error(err);
      }
    },
    cancel() {
      try {
        child.kill();
      } catch {
        // ignore
      }
    },
  });
}
