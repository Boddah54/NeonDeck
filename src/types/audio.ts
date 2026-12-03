export type AudioFormat = 'MP3' | 'FLAC' | 'WAV' | 'YOUTUBE' | 'SOUNDCLOUD';

export type StreamProvider = 'youtube' | 'soundcloud';

export interface StreamSearchResult {
  id: string;
  source: StreamProvider;
  sourceUrl: string;
  title: string;
  artist: string;
  duration: number;
  thumbnailUrl?: string;
}

export interface StreamEngineStatus {
  ready: boolean;
  binaryPath?: string;
  error?: string;
}

export interface ResolvedStreamInfo {
  isHls: boolean;
  duration?: number;
}

export interface Track {
  id: string;
  filePath: string;
  fileName: string;
  format: AudioFormat;
  title: string;
  artist: string;
  album: string;
  duration: number;
  sampleRate: number;
  bitrate: number;
  channels: number;
  bitsPerSample?: number;
  coverDataUrl?: string;
  mtimeMs: number;
  addedAt: number;
  source?: 'local' | StreamProvider;
  sourceUrl?: string;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
}

export type EqFilterType = 'lowshelf' | 'peaking' | 'highshelf';

export interface EqBand {
  id: number;
  frequency: number;
  gain: number;
  q: number;
  type: EqFilterType;
  label: string;
}

export interface EqPreset {
  id: string;
  name: string;
  isFactory: boolean;
  preamp: number;
  bands: EqBand[];
}

export interface DspState {
  limiterEnabled: boolean;
  limiterThreshold: number;
  limiterRatio: number;
  pan: number;
  stereoWidth: number;
  reverbWet: number;
  reverbDecay: number;
  playbackRate: number;
  preservesPitch: boolean;
  crossfadeSeconds: number;
  volume: number;
  muted: boolean;
  outputDeviceId: string;
}

export type VisualizerMode = 'outrun' | 'spectrum' | 'oscilloscope' | 'orbital' | 'mandala';

export type RepeatMode = 'off' | 'all' | 'one';

export interface PersistedAppState {
  tracks: Track[];
  history?: Track[];
  playlists: Playlist[];
  favoriteIds: string[];
  customPresets: EqPreset[];
  activePresetId: string;
  preamp: number;
  eqBypass: boolean;
  bands: EqBand[];
  dsp: DspState;
  visualizerMode: VisualizerMode;
  crtScanlines: boolean;
  minimizeToTrayOnClose: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
}

export type MediaCommand = 'play-pause' | 'next' | 'prev' | 'stop';

export interface WindowStateInfo {
  isMaximized: boolean;
  isMiniMode: boolean;
}

export interface TrayPlaybackState {
  isPlaying: boolean;
  title: string;
  artist: string;
}

export interface NeondeckApi {
  openFiles: () => Promise<Track[]>;
  openFolder: () => Promise<Track[]>;
  scanPaths: (paths: string[]) => Promise<Track[]>;
  getPathForFile: (file: File) => string;
  loadState: () => Promise<Partial<PersistedAppState> | null>;
  saveState: (state: PersistedAppState) => Promise<boolean>;
  getWaveform: (key: string) => Promise<number[] | null>;
  saveWaveform: (key: string, peaks: number[]) => Promise<boolean>;
  minimizeWindow: () => Promise<void>;
  maximizeToggleWindow: () => Promise<boolean>;
  hideToTray: () => Promise<void>;
  closeWindow: (minimizeToTray: boolean) => Promise<void>;
  setMiniMode: (enabled: boolean) => Promise<boolean>;
  getWindowState: () => Promise<WindowStateInfo>;
  updateTrayState: (info: TrayPlaybackState) => Promise<void>;
  searchStream: (provider: StreamProvider, query: string) => Promise<StreamSearchResult[]>;
  importStreamUrl: (url: string) => Promise<Track[]>;
  getStreamEngineStatus: () => Promise<StreamEngineStatus>;
  resolveStreamInfo: (url: string) => Promise<ResolvedStreamInfo>;
  prefetchStream: (url: string) => Promise<void>;
  onMediaCommand: (cb: (cmd: MediaCommand) => void) => () => void;
  onWindowStateChange: (cb: (state: WindowStateInfo) => void) => () => void;
}

declare global {
  interface Window {
    neondeck: NeondeckApi;
  }
}
