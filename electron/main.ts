import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  MediaCommand,
  PersistedAppState,
  StreamProvider,
  TrayPlaybackState,
  WindowStateInfo,
} from '../src/types/audio';
import { createAppIconPng } from './icon';
import { scanAudioPaths } from './library';
import { registerMediaProtocolHandler, registerMediaSchemePrivileges } from './protocol';
import {
  getStreamEngineStatus,
  importStreamUrl,
  prefetchStream,
  resolveAudioStream,
  searchStream,
  warmSoundCloudClientId,
  warmYouTubeVisitorData,
} from './streaming';
import {
  getCachedWaveform,
  loadAppState,
  saveAppState,
  saveCachedWaveform,
} from './storage';

const IS_SMOKE_TEST = process.argv.includes('--smoke-test');
const MINI_WIDTH = 332;
const MINI_HEIGHT = 76;

if (!IS_SMOKE_TEST) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  }
}

registerMediaSchemePrivileges();

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let isMiniMode = false;
let isCustomMaximized = false;
let preMaximizeBounds: Electron.Rectangle | null = null;
let savedNormalBounds: Electron.Rectangle | null = null;
let savedMiniPosition: { x: number; y: number } | null = null;
let currentTrayState: TrayPlaybackState = {
  isPlaying: false,
  title: 'NeonDeck',
  artist: 'Aguardando faixa',
};

function sendMediaCommand(cmd: MediaCommand): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('media:command', cmd);
  }
}

function broadcastWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const payload: WindowStateInfo = {
    isMaximized: isCustomMaximized || mainWindow.isMaximized(),
    isMiniMode,
  };
  mainWindow.webContents.send('window:stateChanged', payload);
}

function toggleCustomMaximize(): boolean {
  if (!mainWindow || mainWindow.isDestroyed() || isMiniMode) return false;
  if (isCustomMaximized) {
    isCustomMaximized = false;
    if (preMaximizeBounds) {
      mainWindow.setBounds(preMaximizeBounds, false);
    } else {
      mainWindow.setSize(1320, 840);
      mainWindow.center();
    }
  } else {
    preMaximizeBounds = mainWindow.getBounds();
    isCustomMaximized = true;
    const display = screen.getDisplayMatching(preMaximizeBounds);
    mainWindow.setBounds(display.workArea, false);
  }
  broadcastWindowState();
  return isCustomMaximized;
}

function toggleWindowVisibility(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible()) {
    mainWindow.hide();
  } else {
    mainWindow.show();
    mainWindow.focus();
  }
}

function setMiniPlayerMode(enabled: boolean): boolean {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (enabled === isMiniMode) return isMiniMode;

  if (enabled) {
    if (isCustomMaximized) {
      savedNormalBounds = preMaximizeBounds ?? { x: 100, y: 100, width: 1320, height: 840 };
      isCustomMaximized = false;
    } else {
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      }
      savedNormalBounds = mainWindow.getBounds();
    }

    isMiniMode = true;
    // IMPORTANT on Windows: allow resize & relax min/max BEFORE calling setBounds
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(MINI_WIDTH, MINI_HEIGHT);
    mainWindow.setMaximumSize(MINI_WIDTH, MINI_HEIGHT);

    const display = screen.getDisplayMatching(savedNormalBounds);
    const area = display.workArea;
    const x = savedMiniPosition
      ? Math.max(area.x, Math.min(area.x + area.width - MINI_WIDTH, savedMiniPosition.x))
      : area.x + area.width - MINI_WIDTH - 24;
    const y = savedMiniPosition
      ? Math.max(area.y, Math.min(area.y + area.height - MINI_HEIGHT, savedMiniPosition.y))
      : area.y + area.height - MINI_HEIGHT - 24;

    mainWindow.setBounds({ x, y, width: MINI_WIDTH, height: MINI_HEIGHT }, false);
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setResizable(false);
  } else {
    const miniBounds = mainWindow.getBounds();
    savedMiniPosition = { x: miniBounds.x, y: miniBounds.y };

    isMiniMode = false;
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setResizable(true);
    mainWindow.setMaximumSize(0, 0);
    mainWindow.setMinimumSize(1020, 680);

    if (savedNormalBounds) {
      mainWindow.setBounds(savedNormalBounds, false);
    } else {
      mainWindow.setSize(1320, 840);
      mainWindow.center();
    }
  }

  broadcastWindowState();
  rebuildTrayMenu();
  return isMiniMode;
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const trackLabel = currentTrayState.title
    ? `${currentTrayState.title} — ${currentTrayState.artist || 'NeonDeck'}`
    : 'NeonDeck — Pronto';

  const menu = Menu.buildFromTemplate([
    { label: trackLabel.slice(0, 64), enabled: false },
    { type: 'separator' },
    {
      label: mainWindow?.isVisible() ? 'Ocultar NeonDeck' : 'Mostrar NeonDeck',
      click: () => toggleWindowVisibility(),
    },
    {
      label: isMiniMode ? 'Sair do Mini-Player' : 'Modo Mini-Player',
      click: () => {
        if (mainWindow && !mainWindow.isVisible()) {
          mainWindow.show();
        }
        setMiniPlayerMode(!isMiniMode);
      },
    },
    { type: 'separator' },
    {
      label: currentTrayState.isPlaying ? 'Pausar' : 'Reproduzir',
      click: () => sendMediaCommand('play-pause'),
    },
    {
      label: 'Próxima Faixa',
      click: () => sendMediaCommand('next'),
    },
    {
      label: 'Faixa Anterior',
      click: () => sendMediaCommand('prev'),
    },
    { type: 'separator' },
    {
      label: 'Sair do NeonDeck',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.setToolTip(`NeonDeck — ${trackLabel.slice(0, 64)}`);
}

function createTray(icon: Electron.NativeImage): void {
  if (IS_SMOKE_TEST) return;
  tray = new Tray(icon);
  tray.on('double-click', () => {
    if (!mainWindow) return;
    mainWindow.show();
    mainWindow.focus();
  });
  rebuildTrayMenu();
}

function registerGlobalMediaShortcuts(): void {
  if (IS_SMOKE_TEST) return;
  const bindings: Array<[string, MediaCommand]> = [
    ['MediaPlayPause', 'play-pause'],
    ['MediaNextTrack', 'next'],
    ['MediaPreviousTrack', 'prev'],
    ['MediaStop', 'stop'],
  ];

  for (const [accelerator, cmd] of bindings) {
    try {
      globalShortcut.register(accelerator, () => sendMediaCommand(cmd));
    } catch (err) {
      console.warn(`Unable to register global shortcut ${accelerator}:`, err);
    }
  }
}

function createMainWindow(icon: Electron.NativeImage): BrowserWindow {
  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 1020,
    minHeight: 680,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    show: false,
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.once('ready-to-show', () => {
    if (!IS_SMOKE_TEST) {
      win.show();
    }
  });

  win.on('maximize', () => broadcastWindowState());
  win.on('unmaximize', () => broadcastWindowState());
  win.on('show', () => rebuildTrayMenu());
  win.on('hide', () => rebuildTrayMenu());

  win.on('close', (e) => {
    if (!isQuitting && !IS_SMOKE_TEST) {
      // Allow renderer IPC window:close to explicitly quit or hide;
      // Alt+F4 defaults to clean quit unless tray hide was chosen.
      return;
    }
    void e;
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  return win;
}

function setupIpcHandlers(): void {
  ipcMain.handle('dialog:openFiles', async () => {
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar arquivos de áudio',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Áudio Suportado (MP3, FLAC, WAV)', extensions: ['mp3', 'flac', 'wav'] },
        { name: 'Todos os arquivos', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return [];
    return scanAudioPaths(result.filePaths);
  });

  ipcMain.handle('dialog:openFolder', async () => {
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Importar pasta de músicas',
      properties: ['openDirectory', 'multiSelections'],
    });
    if (result.canceled || result.filePaths.length === 0) return [];
    return scanAudioPaths(result.filePaths);
  });

  ipcMain.handle('library:scanPaths', async (_event, paths: string[]) => {
    if (!Array.isArray(paths) || paths.length === 0) return [];
    return scanAudioPaths(paths);
  });

  ipcMain.handle('storage:loadState', async () => loadAppState());
  ipcMain.handle('storage:saveState', async (_event, state: PersistedAppState) =>
    saveAppState(state)
  );
  ipcMain.handle('storage:getWaveform', async (_event, key: string) =>
    getCachedWaveform(key)
  );
  ipcMain.handle('storage:saveWaveform', async (_event, key: string, peaks: number[]) =>
    saveCachedWaveform(key, peaks)
  );

  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:maximizeToggle', () => toggleCustomMaximize());

  ipcMain.handle('window:hideToTray', () => {
    mainWindow?.hide();
  });

  ipcMain.handle('window:close', (_event, minimizeToTray: boolean) => {
    if (!mainWindow) return;
    if (minimizeToTray && tray) {
      mainWindow.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });

  ipcMain.handle('window:setMiniMode', (_event, enabled: boolean) =>
    setMiniPlayerMode(Boolean(enabled))
  );

  ipcMain.handle('window:getState', (): WindowStateInfo => ({
    isMaximized: isCustomMaximized || (mainWindow?.isMaximized() ?? false),
    isMiniMode,
  }));

  ipcMain.handle('playback:updateTrayState', (_event, info: TrayPlaybackState) => {
    currentTrayState = info;
    rebuildTrayMenu();
  });

  ipcMain.handle('stream:status', async () => getStreamEngineStatus());
  ipcMain.handle(
    'stream:search',
    async (_event, provider: StreamProvider, query: string) =>
      searchStream(provider, query)
  );
  ipcMain.handle('stream:importUrl', async (_event, url: string) =>
    importStreamUrl(url)
  );
  ipcMain.handle('stream:resolveInfo', async (_event, url: string) => {
    const resolved = await resolveAudioStream(url);
    return {
      isHls: resolved.isHls,
      duration: resolved.duration,
    };
  });
  ipcMain.handle('stream:prefetch', async (_event, url: string) => {
    await prefetchStream(url);
  });
}

async function runSmokeTest(win: BrowserWindow): Promise<void> {
  const consoleErrors: string[] = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3) {
      consoleErrors.push(message);
    }
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    consoleErrors.push(`render-process-gone: ${details.reason}`);
  });

  await new Promise<void>((resolve) => {
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', () => resolve());
    } else {
      resolve();
    }
  });

  // Give React a moment to hydrate & load initial state
  await new Promise((r) => setTimeout(r, 900));

  const check = await win.webContents.executeJavaScript(`(() => {
    const root = document.getElementById('root');
    return {
      hasApi: typeof window.neondeck === 'object' && window.neondeck !== null,
      hasGetPathForFile: typeof window.neondeck?.getPathForFile === 'function',
      hasStreamApi:
        typeof window.neondeck?.searchStream === 'function' &&
        typeof window.neondeck?.importStreamUrl === 'function',
      rootChildren: root ? root.childElementCount : 0,
      titleText: document.title,
    };
  })()`);

  setMiniPlayerMode(true);
  const miniBounds = win.getBounds();
  setMiniPlayerMode(false);
  const restoredBounds = win.getBounds();

  const miniOk = miniBounds.width === MINI_WIDTH && miniBounds.height === MINI_HEIGHT;
  const restoredOk = restoredBounds.width >= 1020 && restoredBounds.height >= 680;

  let soundcloudCheck: Record<string, unknown> | undefined;
  if (process.argv.includes('--test-soundcloud')) {
    soundcloudCheck = await win.webContents.executeJavaScript(`(async () => {
      const engine = window.__neondeckEngine;
      if (!engine) return { ok: false, error: 'Missing __neondeckEngine' };
      const tracks = await window.neondeck.importStreamUrl('https://soundcloud.com/encassator/kill-eva-encassator-psycho-dreams');
      if (!tracks.length) return { ok: false, error: 'No tracks imported' };
      const track = tracks[0];
      await engine.playTrack(track, false);
      const deckAudio = engine.getDebugDeckAudio();
      if (!deckAudio) return { ok: false, error: 'No active audio element' };
      await new Promise((resolve) => {
        const start = Date.now();
        const poll = () => {
          if (Number.isFinite(deckAudio.duration) && deckAudio.duration > 60) {
            resolve();
            return;
          }
          if (Date.now() - start > 15000) {
            resolve();
            return;
          }
          setTimeout(poll, 200);
        };
        poll();
      });
      const initialDuration = deckAudio.duration;
      engine.seek(45);
      await new Promise((r) => setTimeout(r, 1200));
      const afterSeekTime = deckAudio.currentTime;
      engine.stop();
      return {
        ok: Number.isFinite(initialDuration) && initialDuration > 100 && afterSeekTime >= 45,
        initialDuration,
        afterSeekTime,
      };
    })()`);
  }

  let youtubeCheck: Record<string, unknown> | undefined;
  if (process.argv.includes('--test-youtube')) {
    youtubeCheck = await win.webContents.executeJavaScript(`(async () => {
      const engine = window.__neondeckEngine;
      if (!engine) return { ok: false, error: 'Missing __neondeckEngine' };
      const tracks = await window.neondeck.importStreamUrl('https://www.youtube.com/watch?v=4NRXx6U8ABQ');
      if (!tracks.length) return { ok: false, error: 'No YouTube tracks imported' };
      const track = tracks[0];
      await engine.playTrack(track, false);
      const deckAudio = engine.getDebugDeckAudio();
      if (!deckAudio) return { ok: false, error: 'No active audio element' };
      await new Promise((resolve) => {
        const start = Date.now();
        const poll = () => {
          if (Number.isFinite(deckAudio.duration) && deckAudio.duration > 180) {
            resolve();
            return;
          }
          if (Date.now() - start > 15000) {
            resolve();
            return;
          }
          setTimeout(poll, 200);
        };
        poll();
      });
      const initialDuration = deckAudio.duration;
      engine.seek(60);
      await new Promise((r) => setTimeout(r, 1200));
      const afterSeekTime = deckAudio.currentTime;
      engine.stop();
      return {
        ok: Number.isFinite(initialDuration) && initialDuration > 180 && afterSeekTime >= 60,
        initialDuration,
        afterSeekTime,
      };
    })()`);
  }

  let ytPlaylistCheck: Record<string, unknown> | undefined;
  if (process.argv.includes('--test-yt-playlist')) {
    ytPlaylistCheck = await win.webContents.executeJavaScript(`(async () => {
      const engine = window.__neondeckEngine;
      if (!engine) return { ok: false, error: 'Missing __neondeckEngine' };
      const t0 = Date.now();
      const plTracks = await window.neondeck.importStreamUrl('https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI');
      const plMs = Date.now() - t0;
      const rdTracks = await window.neondeck.importStreamUrl('https://www.youtube.com/playlist?list=RDdQw4w9WgXcQ');
      const ytmTracks = await window.neondeck.importStreamUrl('https://music.youtube.com/playlist?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs');
      const noProtoTracks = await window.neondeck.importStreamUrl('youtube.com/playlist?list=PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i');

      let playedDuration = 0;
      if (plTracks.length > 0) {
        await engine.playTrack(plTracks[0], false);
        const deckAudio = engine.getDebugDeckAudio();
        if (deckAudio) {
          await new Promise((resolve) => {
            const start = Date.now();
            const poll = () => {
              if (Number.isFinite(deckAudio.duration) && deckAudio.duration > 30) {
                resolve();
                return;
              }
              if (Date.now() - start > 15000) {
                resolve();
                return;
              }
              setTimeout(poll, 200);
            };
            poll();
          });
          playedDuration = deckAudio.duration;
          engine.stop();
        }
      }

      return {
        ok:
          plTracks.length > 50 &&
          rdTracks.length >= 10 &&
          ytmTracks.length >= 20 &&
          noProtoTracks.length >= 20 &&
          Number.isFinite(playedDuration) &&
          playedDuration > 30,
        plCount: plTracks.length,
        plMs,
        plAlbum: plTracks[0]?.album,
        rdCount: rdTracks.length,
        ytmCount: ytmTracks.length,
        noProtoCount: noProtoTracks.length,
        playedDuration,
      };
    })()`);
  }

  let mandalaCheck: Record<string, unknown> | undefined;
  if (process.argv.includes('--test-mandala')) {
    if (!win.isVisible()) {
      win.showInactive();
      await new Promise((r) => setTimeout(r, 250));
    }
    const outDir =
      process.env.NEONDECK_PREVIEW_DIR ||
      path.join(app.getPath('temp'), 'neondeck-mandala-previews');
    await fs.mkdir(outDir, { recursive: true });

    const vizRect = await win.webContents.executeJavaScript(`(async () => {
      const btn = Array.from(document.querySelectorAll('button.viz-pill')).find((b) =>
        (b.textContent || '').includes('Mandala Tunnel')
      );
      if (!btn) return { ok: false, error: 'Mandala button not found' };
      btn.click();
      await new Promise((r) => setTimeout(r, 450));
      const canvas = document.querySelector('[data-testid="mandala-gl-canvas"]');
      const container = document.querySelector('.visualizer-container');
      const rect = container?.getBoundingClientRect();
      return {
        ok: Boolean(canvas && rect && canvas.width > 200 && canvas.height > 100),
        canvasW: canvas?.width || 0,
        canvasH: canvas?.height || 0,
        display: canvas ? getComputedStyle(canvas).display : 'none',
        rect: rect
          ? {
              x: Math.max(0, Math.floor(rect.x)),
              y: Math.max(0, Math.floor(rect.y)),
              width: Math.max(1, Math.floor(rect.width)),
              height: Math.max(1, Math.floor(rect.height)),
            }
          : null,
      };
    })()`);

    const previews: string[] = [];
    if (vizRect?.ok && vizRect.rect) {
      const styles = [
        'lotus',
        'thermal',
        'nebula',
        'biocrystal',
        'solar',
        'sunburst',
        'eye',
        'julia',
        'baroque',
      ];
      for (const styleName of styles) {
        await win.webContents.executeJavaScript(`(async () => {
          const sel = document.querySelector('select[aria-label="Estilo da Mandala"]');
          if (sel) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
            setter?.call(sel, ${JSON.stringify(styleName)});
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
          await new Promise((r) => setTimeout(r, 420));
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        })()`);
        const img = await win.webContents.capturePage(vizRect.rect);
        const filePath = path.join(outDir, `mandala-preview-${styleName}.png`);
        await fs.writeFile(filePath, img.toPNG());
        previews.push(filePath);
      }
    }

    mandalaCheck = {
      ok: Boolean(vizRect?.ok && previews.length === 9),
      canvasW: vizRect?.canvasW ?? 0,
      canvasH: vizRect?.canvasH ?? 0,
      display: vizRect?.display,
      previews,
    };
  }

  const report = {
    ok:
      check.hasApi &&
      check.hasGetPathForFile &&
      check.hasStreamApi &&
      check.rootChildren > 0 &&
      miniOk &&
      restoredOk &&
      (soundcloudCheck ? Boolean(soundcloudCheck.ok) : true) &&
      (youtubeCheck ? Boolean(youtubeCheck.ok) : true) &&
      (ytPlaylistCheck ? Boolean(ytPlaylistCheck.ok) : true) &&
      (mandalaCheck ? Boolean(mandalaCheck.ok) : true) &&
      consoleErrors.length === 0,
    check,
    miniBounds,
    restoredBounds,
    soundcloudCheck,
    youtubeCheck,
    ytPlaylistCheck,
    mandalaCheck,
    consoleErrors,
  };
  console.log('SMOKE_TEST_REPORT=' + JSON.stringify(report));
  app.exit(report.ok ? 0 : 1);
}

app.on('second-instance', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) mainWindow.show();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

app.whenReady().then(() => {
  registerMediaProtocolHandler();
  setupIpcHandlers();

  const iconPng = createAppIconPng(64);
  const icon = nativeImage.createFromBuffer(iconPng);

  mainWindow = createMainWindow(icon);
  createTray(icon);
  registerGlobalMediaShortcuts();

  if (IS_SMOKE_TEST) {
    void runSmokeTest(mainWindow);
  } else {
    void warmSoundCloudClientId();
    void warmYouTubeVisitorData();
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
