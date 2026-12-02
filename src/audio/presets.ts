import type { DspState, EqBand, EqPreset } from '../types/audio';

export const DEFAULT_EQ_BANDS: EqBand[] = [
  { id: 0, frequency: 31, gain: 0, q: 0.7, type: 'lowshelf', label: '31 Hz' },
  { id: 1, frequency: 62, gain: 0, q: 1.4, type: 'peaking', label: '62 Hz' },
  { id: 2, frequency: 125, gain: 0, q: 1.4, type: 'peaking', label: '125 Hz' },
  { id: 3, frequency: 250, gain: 0, q: 1.4, type: 'peaking', label: '250 Hz' },
  { id: 4, frequency: 500, gain: 0, q: 1.4, type: 'peaking', label: '500 Hz' },
  { id: 5, frequency: 1000, gain: 0, q: 1.4, type: 'peaking', label: '1 kHz' },
  { id: 6, frequency: 2000, gain: 0, q: 1.4, type: 'peaking', label: '2 kHz' },
  { id: 7, frequency: 4000, gain: 0, q: 1.4, type: 'peaking', label: '4 kHz' },
  { id: 8, frequency: 8000, gain: 0, q: 1.4, type: 'peaking', label: '8 kHz' },
  { id: 9, frequency: 16000, gain: 0, q: 0.7, type: 'highshelf', label: '16 kHz' },
];

export function cloneBands(bands: EqBand[]): EqBand[] {
  return bands.map((b) => ({ ...b }));
}

function makePreset(
  id: string,
  name: string,
  preamp: number,
  gains: number[]
): EqPreset {
  return {
    id,
    name,
    isFactory: true,
    preamp,
    bands: DEFAULT_EQ_BANDS.map((band, idx) => ({
      ...band,
      gain: gains[idx] ?? 0,
    })),
  };
}

export const FACTORY_PRESETS: EqPreset[] = [
  makePreset('flat', 'Flat (Referência)', 0, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  makePreset('synthwave', 'Synthwave Outrun', -1.5, [4.5, 5.0, 3.0, 0.5, -1.5, -0.5, 2.0, 4.0, 4.8, 3.5]),
  makePreset('bass-boost', 'Bass Boost', -2.5, [6.5, 5.5, 4.0, 2.0, 0, 0, 0.5, 1.0, 1.5, 1.0]),
  makePreset('electronic', 'Electronic / Club', -1.5, [4.5, 4.0, 2.0, 0, -1.5, 1.5, 2.5, 3.5, 4.5, 4.0]),
  makePreset('vocal', 'Vocal Presence', -1.0, [-2.5, -1.5, -0.5, 1.0, 2.5, 4.0, 4.5, 3.5, 1.5, 0.5]),
  makePreset('rock', 'Rock / Drive', -1.5, [4.0, 3.0, 1.5, -0.5, -1.0, 0.5, 2.5, 3.5, 4.0, 3.0]),
  makePreset('acoustic', 'Acoustic Warmth', -0.5, [2.0, 2.5, 1.5, 1.0, 1.5, 1.5, 2.0, 2.5, 3.0, 2.0]),
  makePreset('late-night', 'Late Night (Suave)', -1.0, [-3.0, -1.5, 1.5, 2.5, 2.0, 1.5, 1.0, 0.5, -1.0, -2.5]),
];

export const DEFAULT_DSP_STATE: DspState = {
  limiterEnabled: true,
  limiterThreshold: -1.5,
  limiterRatio: 12,
  pan: 0,
  stereoWidth: 1.0,
  reverbWet: 0,
  reverbDecay: 2.6,
  playbackRate: 1.0,
  preservesPitch: true,
  crossfadeSeconds: 2.5,
  volume: 0.85,
  muted: false,
  outputDeviceId: 'default',
};
