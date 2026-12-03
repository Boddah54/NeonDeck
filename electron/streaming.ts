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

export interface ResolvedAudioStream {
  streamUrl: string;
  mimeType: string;
  headers: Record<string, string>;
  isHls: boolean;
  formatId?: string;
  expiresAt: number;
}

const resolvedCache = new Map<string, ResolvedAudioStream>();
const inflightResolve = new Map<string, Promise<ResolvedAudioStream>>();
let binaryDownloadPromise: Promise<string> | null = null;
let cachedBinaryPath: string | null = null;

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
    if (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be'
    ) {
      return 'youtube';
    }
    if (
      host === 'soundcloud.com' ||
      host.endsWith('.soundcloud.com')
    ) {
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

async function runYtDlpJson(args: string[]): Promise<Record<string, unknown>> {
  const bin = await ensureYtDlpBinary();
  const { stdout } = await execFileAsync(bin, args, {
    maxBuffer: 24 * 1024 * 1024,
    windowsHide: true,
    timeout: 45000,
  });
  return JSON.parse(stdout) as Record<string, unknown>;
}

export async function searchStream(
  provider: StreamProvider,
  query: string
): Promise<StreamSearchResult[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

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

  const results: StreamSearchResult[] = [];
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

  return results;
}

export async function importStreamUrl(rawUrl: string): Promise<Track[]> {
  const provider = detectStreamProvider(rawUrl);
  if (!provider) {
    throw new Error('URL inválida. Informe um link do YouTube ou SoundCloud.');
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

function guessAudioMime(ext?: unknown, acodec?: unknown): string {
  const e = typeof ext === 'string' ? ext.toLowerCase() : '';
  const c = typeof acodec === 'string' ? acodec.toLowerCase() : '';
  if (e === 'mp3' || c.includes('mp3')) return 'audio/mpeg';
  if (e === 'm4a' || e === 'mp4' || e === 'aac' || c.includes('mp4a')) return 'audio/mp4';
  if (e === 'webm' || c.includes('opus')) return 'audio/webm';
  if (e === 'ogg' || e === 'opus') return 'audio/ogg';
  return 'audio/mp4';
}

export async function resolveAudioStream(
  sourceUrl: string,
  forceRefresh = false
): Promise<ResolvedAudioStream> {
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
