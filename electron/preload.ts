import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  MediaCommand,
  NeondeckApi,
  PersistedAppState,
  StreamProvider,
  TrayPlaybackState,
  WindowStateInfo,
} from '../src/types/audio';

const api: NeondeckApi = {
  openFiles: () => ipcRenderer.invoke('dialog:openFiles'),
  openFolder: () => ipcRenderer.invoke('dialog:openFolder'),
  scanPaths: (paths: string[]) => ipcRenderer.invoke('library:scanPaths', paths),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  loadState: () => ipcRenderer.invoke('storage:loadState'),
  saveState: (state: PersistedAppState) => ipcRenderer.invoke('storage:saveState', state),
  getWaveform: (key: string) => ipcRenderer.invoke('storage:getWaveform', key),
  saveWaveform: (key: string, peaks: number[]) =>
    ipcRenderer.invoke('storage:saveWaveform', key, peaks),

  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeToggleWindow: () => ipcRenderer.invoke('window:maximizeToggle'),
  hideToTray: () => ipcRenderer.invoke('window:hideToTray'),
  closeWindow: (minimizeToTray: boolean) => ipcRenderer.invoke('window:close', minimizeToTray),
  setMiniMode: (enabled: boolean) => ipcRenderer.invoke('window:setMiniMode', enabled),
  getWindowState: () => ipcRenderer.invoke('window:getState'),

  updateTrayState: (info: TrayPlaybackState) =>
    ipcRenderer.invoke('playback:updateTrayState', info),

  searchStream: (provider: StreamProvider, query: string) =>
    ipcRenderer.invoke('stream:search', provider, query),
  importStreamUrl: (url: string) => ipcRenderer.invoke('stream:importUrl', url),
  getStreamEngineStatus: () => ipcRenderer.invoke('stream:status'),
  resolveStreamInfo: (url: string) => ipcRenderer.invoke('stream:resolveInfo', url),
  prefetchStream: (url: string) => ipcRenderer.invoke('stream:prefetch', url),

  onMediaCommand: (cb: (cmd: MediaCommand) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, cmd: MediaCommand) => cb(cmd);
    ipcRenderer.on('media:command', handler);
    return () => ipcRenderer.removeListener('media:command', handler);
  },

  onWindowStateChange: (cb: (state: WindowStateInfo) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: WindowStateInfo) => cb(state);
    ipcRenderer.on('window:stateChanged', handler);
    return () => ipcRenderer.removeListener('window:stateChanged', handler);
  },
};

contextBridge.exposeInMainWorld('neondeck', api);
