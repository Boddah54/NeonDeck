import { app, nativeImage } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import type { AudioFormat, Track } from '../src/types/audio';

const SUPPORTED_EXTENSIONS = new Set(['.mp3', '.flac', '.wav']);

function detectFormat(filePath: string): AudioFormat {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.flac') return 'FLAC';
  if (ext === '.wav') return 'WAV';
  return 'MP3';
}

function stableTrackId(filePath: string): string {
  const normalized = path.resolve(filePath).toLowerCase();
  return crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 16);
}

async function collectAudioFiles(inputPath: string, results: string[]): Promise<void> {
  try {
    const stat = await fs.stat(inputPath);
    if (stat.isDirectory()) {
      const entries = await fs.readdir(inputPath, { withFileTypes: true });
      for (const entry of entries) {
        await collectAudioFiles(path.join(inputPath, entry.name), results);
      }
    } else if (stat.isFile()) {
      const ext = path.extname(inputPath).toLowerCase();
      if (SUPPORTED_EXTENSIONS.has(ext)) {
        results.push(path.resolve(inputPath));
      }
    }
  } catch (err) {
    console.warn(`Skipping inaccessible path ${inputPath}:`, err);
  }
}

const COVER_DIR_PROMISE_CACHE = new Map<string, Promise<void>>();

async function cacheAlbumCover(rawBytes: Uint8Array): Promise<string | undefined> {
  try {
    const buf = Buffer.from(rawBytes);
    const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 24);
    const fileName = `${hash}.jpg`;
    const coversDir = path.join(app.getPath('userData'), 'covers');
    const coverPath = path.join(coversDir, fileName);

    if (!COVER_DIR_PROMISE_CACHE.has(fileName)) {
      const writePromise = (async () => {
        await fs.mkdir(coversDir, { recursive: true });
        try {
          await fs.access(coverPath);
          return;
        } catch {
          // Not cached yet
        }
        const img = nativeImage.createFromBuffer(buf);
        if (img.isEmpty()) return;
        const size = img.getSize();
        const resized = size.width > 256 ? img.resize({ width: 256, quality: 'good' }) : img;
        const jpeg = resized.toJPEG(82);
        await fs.writeFile(coverPath, jpeg);
      })();
      COVER_DIR_PROMISE_CACHE.set(fileName, writePromise);
    }

    await COVER_DIR_PROMISE_CACHE.get(fileName);
    await fs.access(coverPath);
    return `neondeck-media://cover?file=${fileName}`;
  } catch {
    return undefined;
  }
}

export async function parseAudioTrack(filePath: string): Promise<Track | null> {
  try {
    const stat = await fs.stat(filePath);
    const meta = await parseFile(filePath, { duration: true });
    const fileName = path.basename(filePath);
    const baseTitle = path.basename(filePath, path.extname(filePath));

    let coverDataUrl: string | undefined;
    const pic = meta.common.picture?.[0];
    if (pic && pic.data?.length) {
      coverDataUrl = await cacheAlbumCover(pic.data);
    }

    return {
      id: stableTrackId(filePath),
      filePath: path.resolve(filePath),
      fileName,
      format: detectFormat(filePath),
      title: meta.common.title?.trim() || baseTitle,
      artist: meta.common.artist?.trim() || 'Artista Desconhecido',
      album: meta.common.album?.trim() || 'Álbum Desconhecido',
      duration: meta.format.duration ?? 0,
      sampleRate: meta.format.sampleRate ?? 44100,
      bitrate: meta.format.bitrate ? Math.round(meta.format.bitrate / 1000) : 0,
      channels: meta.format.numberOfChannels ?? 2,
      bitsPerSample: meta.format.bitsPerSample,
      coverDataUrl,
      mtimeMs: Math.floor(stat.mtimeMs),
      addedAt: Date.now(),
    };
  } catch (err) {
    console.warn(`Failed to parse audio metadata for ${filePath}:`, err);
    return null;
  }
}

export async function scanAudioPaths(paths: string[]): Promise<Track[]> {
  const discoveredFiles: string[] = [];
  for (const p of paths) {
    await collectAudioFiles(p, discoveredFiles);
  }

  const uniqueFiles = Array.from(new Set(discoveredFiles));
  const results: Array<Track | null> = new Array(uniqueFiles.length).fill(null);
  const CONCURRENCY = 6;
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < uniqueFiles.length) {
      const idx = nextIndex++;
      results[idx] = await parseAudioTrack(uniqueFiles[idx]);
    }
  }

  const workerCount = Math.min(CONCURRENCY, uniqueFiles.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return results.filter((t): t is Track => t !== null);
}
