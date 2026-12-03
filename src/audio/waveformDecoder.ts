import type { Track } from '../types/audio';

export function buildMediaUrl(filePath: string): string {
  return `neondeck-media://local?path=${encodeURIComponent(filePath)}`;
}

export function buildTrackMediaUrl(track: Track): string {
  if (track.source === 'youtube' || track.source === 'soundcloud') {
    const target = track.sourceUrl || track.filePath;
    return `neondeck-media://stream?url=${encodeURIComponent(target)}`;
  }
  return buildMediaUrl(track.filePath);
}

function generateDeterministicStreamWaveform(seedText: string, buckets: number): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const peaks = new Array<number>(buckets);
  for (let i = 0; i < buckets; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const rand = ((hash >>> 0) % 1000) / 1000;
    const wave = 0.35 + 0.45 * Math.abs(Math.sin((i / buckets) * Math.PI * 5 + (hash & 7)));
    peaks[i] = Number(Math.min(1, Math.max(0.14, wave * 0.72 + rand * 0.34)).toFixed(4));
  }
  return peaks;
}

export function formatFreqLabel(hz: number): string {
  if (hz >= 1000) {
    const khz = hz / 1000;
    return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
  }
  return `${Math.round(hz)} Hz`;
}

export async function decodeTrackWaveform(
  track: Track,
  buckets = 180,
  signal?: AbortSignal
): Promise<number[]> {
  if (track.source === 'youtube' || track.source === 'soundcloud') {
    return generateDeterministicStreamWaveform(track.id || track.filePath, buckets);
  }

  const cacheKey = `${track.filePath}::${track.mtimeMs}`;

  if (window.neondeck?.getWaveform) {
    const cached = await window.neondeck.getWaveform(cacheKey);
    if (cached && cached.length > 0) {
      return cached;
    }
  }

  const res = await fetch(buildMediaUrl(track.filePath), { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading audio for waveform`);
  }

  const arrayBuffer = await res.arrayBuffer();
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();
  try {
    const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer);
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const numChannels = audioBuffer.numberOfChannels;
    const totalSamples = audioBuffer.length;
    const blockSize = Math.max(1, Math.floor(totalSamples / buckets));
    const peaks = new Array<number>(buckets).fill(0);

    const channelsData: Float32Array[] = [];
    for (let c = 0; c < numChannels; c++) {
      channelsData.push(audioBuffer.getChannelData(c));
    }

    let globalMax = 0.001;
    for (let i = 0; i < buckets; i++) {
      const start = i * blockSize;
      const end = Math.min(totalSamples, start + blockSize);
      // Sample step keeps large FLAC/WAV files super fast to scan
      const step = Math.max(1, Math.floor((end - start) / 64));
      let peak = 0;
      for (let s = start; s < end; s += step) {
        let sum = 0;
        for (let c = 0; c < numChannels; c++) {
          sum += Math.abs(channelsData[c][s]);
        }
        const avg = sum / numChannels;
        if (avg > peak) peak = avg;
      }
      peaks[i] = peak;
      if (peak > globalMax) globalMax = peak;
    }

    const normalized = peaks.map((p) => Number(Math.max(0.06, p / globalMax).toFixed(4)));

    if (window.neondeck?.saveWaveform) {
      void window.neondeck.saveWaveform(cacheKey, normalized);
    }

    return normalized;
  } finally {
    void decodeCtx.close().catch(() => {});
  }
}
