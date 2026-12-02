import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { PersistedAppState } from '../src/types/audio';

const MAX_WAVEFORM_CACHE_ENTRIES = 500;

function getDataDir(): string {
  return app.getPath('userData');
}

function getStateFilePath(): string {
  return path.join(getDataDir(), 'neondeck-state.json');
}

function getWaveformFilePath(): string {
  return path.join(getDataDir(), 'neondeck-waveforms.json');
}

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data), 'utf8');
  await fs.rename(tmpPath, filePath);
}

export async function loadAppState(): Promise<Partial<PersistedAppState> | null> {
  try {
    const raw = await fs.readFile(getStateFilePath(), 'utf8');
    return JSON.parse(raw) as Partial<PersistedAppState>;
  } catch {
    return null;
  }
}

export async function saveAppState(state: PersistedAppState): Promise<boolean> {
  try {
    await atomicWriteJson(getStateFilePath(), state);
    return true;
  } catch (err) {
    console.error('Failed to save NEONDECK state:', err);
    return false;
  }
}

type WaveformCacheMap = Record<string, number[]>;

let waveformMemoryCache: WaveformCacheMap | null = null;

async function loadWaveformMap(): Promise<WaveformCacheMap> {
  if (waveformMemoryCache) {
    return waveformMemoryCache;
  }
  try {
    const raw = await fs.readFile(getWaveformFilePath(), 'utf8');
    waveformMemoryCache = JSON.parse(raw) as WaveformCacheMap;
    return waveformMemoryCache;
  } catch {
    waveformMemoryCache = {};
    return waveformMemoryCache;
  }
}

export async function getCachedWaveform(key: string): Promise<number[] | null> {
  const map = await loadWaveformMap();
  return Array.isArray(map[key]) ? map[key] : null;
}

export async function saveCachedWaveform(key: string, peaks: number[]): Promise<boolean> {
  try {
    const map = await loadWaveformMap();
    const keys = Object.keys(map);
    if (keys.length >= MAX_WAVEFORM_CACHE_ENTRIES && !(key in map)) {
      const toDelete = keys.slice(0, keys.length - MAX_WAVEFORM_CACHE_ENTRIES + 1);
      for (const oldKey of toDelete) {
        delete map[oldKey];
      }
    }
    map[key] = peaks;
    await atomicWriteJson(getWaveformFilePath(), map);
    return true;
  } catch (err) {
    console.error('Failed to save waveform cache:', err);
    return false;
  }
}
