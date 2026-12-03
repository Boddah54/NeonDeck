import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { audioEngine } from './audio/AudioEngine';
import {
  DEFAULT_DSP_STATE,
  DEFAULT_EQ_BANDS,
  FACTORY_PRESETS,
  cloneBands,
} from './audio/presets';
import { decodeTrackWaveform } from './audio/waveformDecoder';
import { TrackList } from './components/Library/TrackList';
import { MiniPlayer } from './components/MiniPlayer';
import { PlayerBar } from './components/PlayerBar/PlayerBar';
import { type LibraryFilter, Sidebar } from './components/Sidebar';
import { Titlebar } from './components/Titlebar';
import { VisualizerStage } from './components/Visualizer/VisualizerStage';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';

const EqualizerRack = lazy(() =>
  import('./components/Equalizer/EqualizerRack').then((m) => ({ default: m.EqualizerRack }))
);
const DspRack = lazy(() =>
  import('./components/Equalizer/DspRack').then((m) => ({ default: m.DspRack }))
);
const StreamBrowser = lazy(() =>
  import('./components/Stream/StreamBrowser').then((m) => ({ default: m.StreamBrowser }))
);
import type {
  DspState,
  EqBand,
  EqPreset,
  PersistedAppState,
  Playlist,
  RepeatMode,
  Track,
  VisualizerMode,
} from './types/audio';

const SHORTCUTS_INFO = [
  ['Espaço', 'Reproduzir / Pausar'],
  ['← / →', 'Retroceder / Avançar 5 segundos'],
  ['↑ / ↓', 'Aumentar / Diminuir volume'],
  ['M', 'Silenciar (Mute)'],
  ['S', 'Alternar Shuffle'],
  ['R', 'Alternar Repeat (Off / Tudo / Faixa)'],
  ['E', 'Alternar Palco ↔ Equalizador & DSP'],
  ['B', 'Alternar Bypass A/B do Equalizador'],
  ['1 – 5', 'Trocar modo do Visualizador'],
  ['F / Esc', 'Modo Imersivo (Tela cheia)'],
  ['Ctrl + M', 'Alternar Mini-Player flutuante'],
  ['Ctrl + O', 'Importar arquivos MP3 / FLAC / WAV'],
  ['Teclas de Mídia', 'Funcionam globalmente no Windows'],
];

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [history, setHistory] = useState<Track[]>([]);
  const [transientTracks, setTransientTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [activeFilter, setActiveFilter] = useState<LibraryFilter>({ kind: 'all' });

  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [waveformPeaks, setWaveformPeaks] = useState<number[] | null>(null);
  const [waveformLoading, setWaveformLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'stage' | 'stream' | 'studio'>('stage');
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>('outrun');
  const [vizFullscreen, setVizFullscreen] = useState(false);
  const [crtScanlines, setCrtScanlines] = useState(false);
  const [minimizeToTrayOnClose, setMinimizeToTrayOnClose] = useState(true);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isMiniMode, setIsMiniMode] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');

  const [bands, setBands] = useState<EqBand[]>(() => cloneBands(DEFAULT_EQ_BANDS));
  const [preamp, setPreamp] = useState(0);
  const [eqBypass, setEqBypass] = useState(false);
  const [activePresetId, setActivePresetId] = useState('flat');
  const [customPresets, setCustomPresets] = useState<EqPreset[]>([]);
  const [dsp, setDsp] = useState<DspState>({ ...DEFAULT_DSP_STATE });

  const dragDepthRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const savedTrackIds = useMemo(() => tracks.map((t) => t.id), [tracks]);

  const trackMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of transientTracks) map.set(t.id, t);
    for (const t of history) map.set(t.id, t);
    for (const t of tracks) map.set(t.id, t);
    return map;
  }, [tracks, history, transientTracks]);

  const currentTrack = useMemo(
    () => (currentTrackId ? trackMap.get(currentTrackId) ?? null : null),
    [currentTrackId, trackMap]
  );

  // Hydrate persisted state from Electron main storage
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (window.neondeck?.getWindowState) {
          const wState = await window.neondeck.getWindowState();
          if (active) {
            setIsMaximized(wState.isMaximized);
            setIsMiniMode(wState.isMiniMode);
          }
        }
        const saved = await window.neondeck?.loadState();
        if (saved && active) {
          if (Array.isArray(saved.tracks)) {
            setTracks(saved.tracks);
            setQueueIds(saved.tracks.map((t) => t.id));
          }
          if (Array.isArray(saved.history)) {
            setHistory(saved.history);
          }
          if (Array.isArray(saved.playlists)) setPlaylists(saved.playlists);
          if (Array.isArray(saved.favoriteIds)) setFavoriteIds(saved.favoriteIds);
          if (Array.isArray(saved.customPresets)) setCustomPresets(saved.customPresets);
          if (typeof saved.activePresetId === 'string') setActivePresetId(saved.activePresetId);
          if (typeof saved.preamp === 'number') setPreamp(saved.preamp);
          if (typeof saved.eqBypass === 'boolean') setEqBypass(saved.eqBypass);
          if (Array.isArray(saved.bands) && saved.bands.length === 10) setBands(saved.bands);
          if (saved.dsp) setDsp({ ...DEFAULT_DSP_STATE, ...saved.dsp });
          if (saved.visualizerMode) setVisualizerMode(saved.visualizerMode);
          if (typeof saved.crtScanlines === 'boolean') setCrtScanlines(saved.crtScanlines);
          if (typeof saved.minimizeToTrayOnClose === 'boolean') {
            setMinimizeToTrayOnClose(saved.minimizeToTrayOnClose);
          }
          if (typeof saved.shuffle === 'boolean') setShuffle(saved.shuffle);
          if (saved.repeatMode) setRepeatMode(saved.repeatMode);
        }
      } catch (err) {
        console.warn('Error hydrating NeonDeck state:', err);
      } finally {
        if (active) setHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Debounced persistence
  useEffect(() => {
    if (!hydrated || !window.neondeck?.saveState) return;
    const timer = window.setTimeout(() => {
      const payload: PersistedAppState = {
        tracks,
        history,
        playlists,
        favoriteIds,
        customPresets,
        activePresetId,
        preamp,
        eqBypass,
        bands,
        dsp,
        visualizerMode,
        crtScanlines,
        minimizeToTrayOnClose,
        shuffle,
        repeatMode,
      };
      void window.neondeck.saveState(payload);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    tracks,
    history,
    playlists,
    favoriteIds,
    customPresets,
    activePresetId,
    preamp,
    eqBypass,
    bands,
    dsp,
    visualizerMode,
    crtScanlines,
    minimizeToTrayOnClose,
    shuffle,
    repeatMode,
  ]);

  // Sync EQ & DSP parameters to AudioEngine
  useEffect(() => {
    audioEngine.setEqState(bands, preamp, eqBypass);
  }, [bands, preamp, eqBypass]);

  useEffect(() => {
    audioEngine.setDspState(dsp);
  }, [dsp]);

  // Sync Tray state
  useEffect(() => {
    void window.neondeck?.updateTrayState({
      isPlaying,
      title: currentTrack?.title ?? 'NeonDeck',
      artist: currentTrack?.artist ?? 'Aguardando faixa',
    });
  }, [isPlaying, currentTrack]);

  // Decode real waveform whenever currentTrack changes
  useEffect(() => {
    if (!currentTrack) {
      setWaveformPeaks(null);
      setWaveformLoading(false);
      return;
    }

    const controller = new AbortController();
    setWaveformLoading(true);
    setWaveformPeaks(null);

    decodeTrackWaveform(currentTrack, 180, controller.signal)
      .then((peaks) => {
        if (!controller.signal.aborted) {
          setWaveformPeaks(peaks);
          setWaveformLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.warn('Waveform decode fallback:', err);
          setWaveformLoading(false);
        }
      });

    return () => controller.abort();
  }, [currentTrack]);

  const startTrack = useCallback(
    async (track: Track, useCrossfade = false) => {
      setCurrentTrackId(track.id);
      setCurrentTime(0);
      setDuration(track.duration || 0);
      setHistory((prev) => [track, ...prev.filter((h) => h.id !== track.id)].slice(0, 150));

      // Pre-resolve the next track in the queue if it's an online stream
      const list = queueIds;
      const idx = list.indexOf(track.id);
      if (idx !== -1 && idx + 1 < list.length) {
        const nextTrack = trackMap.get(list[idx + 1]);
        if (nextTrack && (nextTrack.source === 'youtube' || nextTrack.source === 'soundcloud')) {
          void window.neondeck?.prefetchStream(nextTrack.sourceUrl || nextTrack.filePath);
        }
      }

      await audioEngine.playTrack(track, useCrossfade);
    },
    [queueIds, trackMap]
  );

  const getNextTrackId = useCallback(
    (direction: 1 | -1, autoAdvance = false): string | null => {
      const list = queueIds.length > 0 ? queueIds : tracks.map((t) => t.id);
      if (list.length === 0) return null;

      if (autoAdvance && repeatMode === 'one' && currentTrackId && list.includes(currentTrackId)) {
        return currentTrackId;
      }

      if (shuffle && list.length > 1) {
        const candidates = list.filter((id) => id !== currentTrackId);
        return candidates[Math.floor(Math.random() * candidates.length)] ?? list[0];
      }

      const idx = currentTrackId ? list.indexOf(currentTrackId) : -1;
      if (idx === -1) return list[0];

      const nextIdx = idx + direction;
      if (nextIdx >= 0 && nextIdx < list.length) {
        return list[nextIdx];
      }

      if (repeatMode === 'all' || !autoAdvance) {
        return direction === 1 ? list[0] : list[list.length - 1];
      }

      return null;
    },
    [queueIds, tracks, repeatMode, shuffle, currentTrackId]
  );

  const handleNext = useCallback(
    (autoAdvance = false, useCrossfade = false) => {
      const nextId = getNextTrackId(1, autoAdvance);
      if (!nextId) {
        setIsPlaying(false);
        return;
      }
      const nextTrack = trackMap.get(nextId);
      if (nextTrack) {
        void startTrack(nextTrack, useCrossfade);
      }
    },
    [getNextTrackId, trackMap, startTrack]
  );

  const handlePrev = useCallback(() => {
    if (currentTime > 3.5) {
      audioEngine.seek(0);
      return;
    }
    const prevId = getNextTrackId(-1, false);
    if (!prevId) return;
    const prevTrack = trackMap.get(prevId);
    if (prevTrack) {
      void startTrack(prevTrack, false);
    }
  }, [currentTime, getNextTrackId, trackMap, startTrack]);

  const handleTogglePlay = useCallback(() => {
    if (!currentTrack) {
      const firstId = queueIds[0] ?? tracks[0]?.id;
      const first = firstId ? trackMap.get(firstId) : undefined;
      if (first) {
        void startTrack(first, false);
      }
      return;
    }
    void audioEngine.togglePlayPause();
  }, [currentTrack, queueIds, tracks, trackMap, startTrack]);

  // Wire AudioEngine callbacks
  useEffect(() => {
    audioEngine.setCallbacks({
      onTimeUpdate: (cur, dur) => {
        setCurrentTime(cur);
        setDuration(dur);
      },
      onPlayStateChange: (playing) => setIsPlaying(playing),
      onTrackEnded: () => handleNext(true, false),
      onCrossfadeTrigger: () => handleNext(true, true),
      onError: (msg) => showToast(msg),
    });
  }, [handleNext, showToast]);

  // Listen to Electron global media shortcuts & window state
  useEffect(() => {
    const unsubMedia = window.neondeck?.onMediaCommand((cmd) => {
      if (cmd === 'play-pause') handleTogglePlay();
      else if (cmd === 'next') handleNext(false, false);
      else if (cmd === 'prev') handlePrev();
      else if (cmd === 'stop') audioEngine.stop();
    });

    const unsubWin = window.neondeck?.onWindowStateChange((info) => {
      setIsMaximized(info.isMaximized);
      setIsMiniMode(info.isMiniMode);
    });

    return () => {
      unsubMedia?.();
      unsubWin?.();
    };
  }, [handleTogglePlay, handleNext, handlePrev]);

  const mergeImportedTracks = useCallback(
    (incoming: Track[], playlistName?: string) => {
      if (incoming.length === 0) {
        showToast('Nenhum arquivo MP3, FLAC ou WAV encontrado.');
        return;
      }

      setTracks((prev) => {
        const existing = new Map(prev.map((t) => [t.id, t]));
        for (const item of incoming) {
          existing.set(item.id, item);
        }
        return Array.from(existing.values());
      });

      setQueueIds((prev) => {
        const set = new Set(prev);
        for (const item of incoming) set.add(item.id);
        return Array.from(set);
      });

      if (playlistName && incoming.length > 1) {
        const newIds = incoming.map((t) => t.id);
        setPlaylists((prev) => [
          ...prev,
          {
            id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: playlistName,
            trackIds: newIds,
            createdAt: Date.now(),
          },
        ]);
        showToast(`Playlist "${playlistName}" salva com ${incoming.length} faixas.`);
      } else {
        showToast(
          `${incoming.length} ${incoming.length === 1 ? 'faixa salva' : 'faixas salvas'}.`
        );
      }
    },
    [showToast]
  );

  const handlePlayStreamTracks = useCallback(
    (incoming: Track[]) => {
      if (incoming.length === 0) return;
      setTransientTracks((prev) => {
        const map = new Map(prev.map((t) => [t.id, t]));
        for (const t of incoming) map.set(t.id, t);
        return Array.from(map.values());
      });
      setQueueIds(incoming.map((t) => t.id));
      showToast(`Conectando stream: "${incoming[0].title}"...`);
      void startTrack(incoming[0], false);
    },
    [showToast, startTrack]
  );

  const handleSaveSingleTrack = useCallback(
    (track: Track) => {
      mergeImportedTracks([track]);
    },
    [mergeImportedTracks]
  );

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    showToast('Histórico limpo.');
  }, [showToast]);

  const handleClearSource = useCallback(
    (source: 'youtube' | 'soundcloud') => {
      const isTarget = (t: Track) =>
        source === 'youtube'
          ? t.source === 'youtube' || t.format === 'YOUTUBE'
          : t.source === 'soundcloud' || t.format === 'SOUNDCLOUD';

      const toRemove = tracks.filter(isTarget);
      if (toRemove.length === 0) return;
      const removedIds = new Set(toRemove.map((t) => t.id));

      // Se a faixa em reprodução atual pertencer à fonte limpa, mantém em transientTracks para não quebrar a PlayerBar
      if (currentTrackId && removedIds.has(currentTrackId)) {
        const playingTrack = toRemove.find((t) => t.id === currentTrackId);
        if (playingTrack) {
          setTransientTracks((prev) =>
            prev.some((t) => t.id === playingTrack.id) ? prev : [...prev, playingTrack]
          );
        }
      }

      setTracks((prev) => prev.filter((t) => !removedIds.has(t.id)));
      setQueueIds((prev) => prev.filter((id) => !removedIds.has(id)));
      setFavoriteIds((prev) => prev.filter((id) => !removedIds.has(id)));
      setPlaylists((prev) =>
        prev.map((p) => ({
          ...p,
          trackIds: p.trackIds.filter((id) => !removedIds.has(id)),
        }))
      );

      const label = source === 'youtube' ? 'YouTube' : 'SoundCloud';
      showToast(
        `${toRemove.length} ${toRemove.length === 1 ? 'faixa removida' : 'faixas removidas'} de ${label}.`
      );
    },
    [tracks, currentTrackId, showToast]
  );

  const handleImportFiles = useCallback(async () => {
    const imported = await window.neondeck?.openFiles();
    if (imported) mergeImportedTracks(imported);
  }, [mergeImportedTracks]);

  const handleImportFolder = useCallback(async () => {
    const imported = await window.neondeck?.openFolder();
    if (imported) mergeImportedTracks(imported);
  }, [mergeImportedTracks]);

  // Global drag & drop for files/folders from Windows Explorer
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFiles(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
    };

    const onDragLeave = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDraggingFiles(false);
      }
    };

    const onDrop = async (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);

      const files = Array.from(e.dataTransfer.files);
      const paths = files
        .map((f) => window.neondeck?.getPathForFile(f))
        .filter((p): p is string => Boolean(p));

      if (paths.length > 0 && window.neondeck?.scanPaths) {
        const scanned = await window.neondeck.scanPaths(paths);
        mergeImportedTracks(scanned);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [mergeImportedTracks]);

  // Filtered tracks for current sidebar selection
  const displayedTracks = useMemo(() => {
    if (activeFilter.kind === 'all') return tracks;
    if (activeFilter.kind === 'local') {
      return tracks.filter(
        (t) =>
          t.source !== 'youtube' &&
          t.format !== 'YOUTUBE' &&
          t.source !== 'soundcloud' &&
          t.format !== 'SOUNDCLOUD'
      );
    }
    if (activeFilter.kind === 'youtube') {
      return tracks.filter((t) => t.source === 'youtube' || t.format === 'YOUTUBE');
    }
    if (activeFilter.kind === 'soundcloud') {
      return tracks.filter(
        (t) => t.source === 'soundcloud' || t.format === 'SOUNDCLOUD'
      );
    }
    if (activeFilter.kind === 'history') {
      return history;
    }
    if (activeFilter.kind === 'favorites') {
      const favSet = new Set(favoriteIds);
      return Array.from(trackMap.values()).filter((t) => favSet.has(t.id));
    }
    if (activeFilter.kind === 'queue') {
      return queueIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
    }
    const pl = playlists.find((p) => p.id === activeFilter.playlistId);
    if (!pl) return [];
    return pl.trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
  }, [activeFilter, tracks, history, favoriteIds, queueIds, playlists, trackMap]);

  const handlePlayFromList = useCallback(
    (track: Track, listContext: Track[]) => {
      if (listContext.length > 0) {
        setQueueIds(listContext.map((t) => t.id));
      }
      void startTrack(track, false);
    },
    [startTrack]
  );

  const toggleFavorite = useCallback((trackId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  }, []);

  const addToQueue = useCallback(
    (trackId: string) => {
      setQueueIds((prev) => (prev.includes(trackId) ? prev : [...prev, trackId]));
      showToast('Faixa adicionada à fila.');
    },
    [showToast]
  );

  const createPlaylist = useCallback(
    (name: string) => {
      const pl: Playlist = {
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        trackIds: [],
        createdAt: Date.now(),
      };
      setPlaylists((prev) => [...prev, pl]);
      setActiveFilter({ kind: 'playlist', playlistId: pl.id });
    },
    []
  );

  const renamePlaylist = useCallback((id: string, name: string) => {
    setPlaylists((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
  }, []);

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    setActiveFilter((prev) =>
      prev.kind === 'playlist' && prev.playlistId === id ? { kind: 'all' } : prev
    );
  }, []);

  const addToPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId && !p.trackIds.includes(trackId)
            ? { ...p, trackIds: [...p.trackIds, trackId] }
            : p
        )
      );
      showToast('Adicionada à playlist.');
    },
    [showToast]
  );

  const removeTrackFromContext = useCallback(
    (trackId: string) => {
      if (activeFilter.kind === 'playlist') {
        const targetId = activeFilter.playlistId;
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === targetId
              ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) }
              : p
          )
        );
        return;
      }

      if (activeFilter.kind === 'queue') {
        setQueueIds((prev) => prev.filter((id) => id !== trackId));
        return;
      }

      if (activeFilter.kind === 'history') {
        setHistory((prev) => prev.filter((t) => t.id !== trackId));
        return;
      }

      setTracks((prev) => prev.filter((t) => t.id !== trackId));
      setQueueIds((prev) => prev.filter((id) => id !== trackId));
      setFavoriteIds((prev) => prev.filter((id) => id !== trackId));
      setPlaylists((prev) =>
        prev.map((p) => ({ ...p, trackIds: p.trackIds.filter((id) => id !== trackId) }))
      );
    },
    [activeFilter]
  );

  const reorderTracks = useCallback(
    (fromIdx: number, toIdx: number) => {
      const moveItem = <T,>(arr: T[]): T[] => {
        const next = [...arr];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return next;
      };

      if (activeFilter.kind === 'queue') {
        setQueueIds((prev) => moveItem(prev));
      } else if (activeFilter.kind === 'playlist') {
        const pid = activeFilter.playlistId;
        setPlaylists((prev) =>
          prev.map((p) => (p.id === pid ? { ...p, trackIds: moveItem(p.trackIds) } : p))
        );
      }
    },
    [activeFilter]
  );

  // Equalizer handlers
  const updateBand = useCallback((id: number, patch: Partial<EqBand>) => {
    setBands((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    setActivePresetId('custom');
  }, []);

  const updatePreamp = useCallback((db: number) => {
    setPreamp(db);
    setActivePresetId('custom');
  }, []);

  const resetEq = useCallback(() => {
    setBands(cloneBands(DEFAULT_EQ_BANDS));
    setPreamp(0);
    setActivePresetId('flat');
  }, []);

  const selectPreset = useCallback(
    (presetId: string) => {
      const found = [...FACTORY_PRESETS, ...customPresets].find((p) => p.id === presetId);
      if (!found) return;
      setBands(cloneBands(found.bands));
      setPreamp(found.preamp);
      setActivePresetId(found.id);
    },
    [customPresets]
  );

  const saveCustomPreset = useCallback(
    (name: string) => {
      const newPreset: EqPreset = {
        id: `custom-${Date.now()}`,
        name,
        isFactory: false,
        preamp,
        bands: cloneBands(bands),
      };
      setCustomPresets((prev) => [...prev, newPreset]);
      setActivePresetId(newPreset.id);
      showToast(`Preset "${name}" salvo.`);
    },
    [preamp, bands, showToast]
  );

  const deleteCustomPreset = useCallback((presetId: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== presetId));
    setActivePresetId('custom');
  }, []);

  const updateDsp = useCallback((patch: Partial<DspState>) => {
    setDsp((prev) => ({ ...prev, ...patch }));
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const toggleMiniMode = useCallback(async () => {
    const next = !isMiniMode;
    await window.neondeck?.setMiniMode(next);
    setIsMiniMode(next);
  }, [isMiniMode]);

  useKeyboardShortcuts(
    useMemo(
      () => ({
        onTogglePlay: handleTogglePlay,
        onSeekRelative: (delta) => audioEngine.seek(currentTime + delta),
        onVolumeRelative: (delta) =>
          updateDsp({
            muted: false,
            volume: Math.max(0, Math.min(1, Number((dsp.volume + delta).toFixed(2)))),
          }),
        onToggleMute: () => updateDsp({ muted: !dsp.muted }),
        onToggleShuffle: () => setShuffle((s) => !s),
        onCycleRepeat: cycleRepeat,
        onToggleStudioTab: () =>
          setActiveTab((t) => (t === 'stage' ? 'studio' : 'stage')),
        onToggleBypass: () => setEqBypass((b) => !b),
        onSelectVisualizer: (m) => setVisualizerMode(m),
        onToggleFullscreen: () => setVizFullscreen((f) => !f),
        onEscape: () => {
          setVizFullscreen(false);
          setShowShortcuts(false);
        },
        onToggleMiniMode: () => void toggleMiniMode(),
        onOpenFiles: () => void handleImportFiles(),
        onToggleHelp: () => setShowShortcuts((s) => !s),
      }),
      [
        handleTogglePlay,
        currentTime,
        dsp.volume,
        dsp.muted,
        updateDsp,
        cycleRepeat,
        toggleMiniMode,
        handleImportFiles,
      ]
    )
  );

  if (isMiniMode) {
    return (
      <div className={`app-shell mini-shell ${crtScanlines ? 'crt-scanlines' : ''}`}>
        <MiniPlayer
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          waveformPeaks={waveformPeaks}
          volume={dsp.volume}
          muted={dsp.muted}
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrev}
          onNext={() => handleNext(false, false)}
          onSeek={(sec) => audioEngine.seek(sec)}
          onToggleMute={() => updateDsp({ muted: !dsp.muted })}
          onExitMiniMode={() => void toggleMiniMode()}
        />
      </div>
    );
  }

  return (
    <div
      className={`app-shell ${isMaximized ? 'maximized' : ''} ${crtScanlines ? 'crt-scanlines' : ''}`}
    >
      <Titlebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        crtScanlines={crtScanlines}
        onToggleCrt={() => setCrtScanlines((v) => !v)}
        onOpenShortcuts={() => setShowShortcuts(true)}
        onEnterMiniMode={() => void toggleMiniMode()}
        onHideToTray={() => void window.neondeck?.hideToTray()}
        isMaximized={isMaximized}
        minimizeToTrayOnClose={minimizeToTrayOnClose}
        onToggleMinimizeToTray={() => setMinimizeToTrayOnClose((v) => !v)}
      />

      <div className="workspace-body">
        <Sidebar
          tracks={tracks}
          historyCount={history.length}
          favoriteIds={favoriteIds}
          queueIds={queueIds}
          playlists={playlists}
          activeFilter={activeFilter}
          currentTrack={currentTrack}
          onSelectFilter={(f) => {
            setActiveFilter(f);
            setActiveTab('stage');
          }}
          onImportFiles={() => void handleImportFiles()}
          onImportFolder={() => void handleImportFolder()}
          onCreatePlaylist={createPlaylist}
          onRenamePlaylist={renamePlaylist}
          onDeletePlaylist={deletePlaylist}
        />

        <main className="main-content">
          {activeTab === 'stage' ? (
            <>
              <VisualizerStage
                mode={visualizerMode}
                onModeChange={setVisualizerMode}
                isPlaying={isPlaying}
                currentTrack={currentTrack}
                fullscreen={vizFullscreen}
                onToggleFullscreen={() => setVizFullscreen((f) => !f)}
              />

              <TrackList
                tracks={displayedTracks}
                allTracksCount={tracks.length}
                playlists={playlists}
                favoriteIds={favoriteIds}
                savedTrackIds={savedTrackIds}
                activeFilter={activeFilter}
                currentTrackId={currentTrackId}
                isPlaying={isPlaying}
                onPlayTrack={handlePlayFromList}
                onToggleFavorite={toggleFavorite}
                onSaveTrack={handleSaveSingleTrack}
                onClearHistory={handleClearHistory}
                onClearSource={handleClearSource}
                onAddToQueue={addToQueue}
                onAddToPlaylist={addToPlaylist}
                onRemoveTrack={removeTrackFromContext}
                onReorderTracks={reorderTracks}
                onImportFiles={() => void handleImportFiles()}
                onImportFolder={() => void handleImportFolder()}
              />
            </>
          ) : activeTab === 'stream' ? (
            <Suspense
              fallback={
                <div
                  className="glass-panel"
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--neon-cyan)',
                    fontSize: 13,
                  }}
                >
                  Carregando YouTube &amp; SoundCloud...
                </div>
              }
            >
              <StreamBrowser
                savedTrackIds={savedTrackIds}
                onPlayTracks={handlePlayStreamTracks}
                onSaveTracks={(incoming, playlistName) =>
                  mergeImportedTracks(incoming, playlistName)
                }
                onNotify={showToast}
              />
            </Suspense>
          ) : (
            <Suspense
              fallback={
                <div
                  className="glass-panel"
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--neon-cyan)',
                    fontSize: 13,
                  }}
                >
                  Carregando Estúdio Equalizador &amp; DSP...
                </div>
              }
            >
              <div className="studio-scroll">
                <EqualizerRack
                  bands={bands}
                  preamp={preamp}
                  bypass={eqBypass}
                  activePresetId={activePresetId}
                  customPresets={customPresets}
                  onUpdateBand={updateBand}
                  onPreampChange={updatePreamp}
                  onToggleBypass={() => setEqBypass((b) => !b)}
                  onResetEq={resetEq}
                  onSelectPreset={selectPreset}
                  onSaveCustomPreset={saveCustomPreset}
                  onDeleteCustomPreset={deleteCustomPreset}
                />

                <DspRack dsp={dsp} onChangeDsp={updateDsp} />
              </div>
            </Suspense>
          )}
        </main>
      </div>

      <PlayerBar
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        isFavorite={Boolean(currentTrack && favoriteIds.includes(currentTrack.id))}
        isSaved={Boolean(currentTrack && savedTrackIds.includes(currentTrack.id))}
        currentTime={currentTime}
        duration={duration}
        waveformPeaks={waveformPeaks}
        waveformLoading={waveformLoading}
        shuffle={shuffle}
        repeatMode={repeatMode}
        volume={dsp.volume}
        muted={dsp.muted}
        eqActive={!eqBypass}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={() => handleNext(false, false)}
        onSeek={(sec) => audioEngine.seek(sec)}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={cycleRepeat}
        onToggleFavorite={() => currentTrack && toggleFavorite(currentTrack.id)}
        onSaveCurrentTrack={() => currentTrack && handleSaveSingleTrack(currentTrack)}
        onVolumeChange={(v) => updateDsp({ volume: v, muted: false })}
        onToggleMute={() => updateDsp({ muted: !dsp.muted })}
        onOpenEqTab={() => setActiveTab((t) => (t === 'studio' ? 'stage' : 'studio'))}
      />

      {isDraggingFiles && (
        <div className="drop-overlay">
          <div className="drop-overlay-card">
            <Upload size={38} style={{ color: 'var(--neon-cyan)' }} />
            <div style={{ fontSize: 18, fontWeight: 700 }}>
              Solte aqui para importar no NeonDeck
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Suporte nativo a arquivos e pastas MP3, FLAC e WAV
            </div>
          </div>
        </div>
      )}

      {showShortcuts && (
        <div className="modal-backdrop" onClick={() => setShowShortcuts(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
              }}
            >
              <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--neon-cyan)' }}>
                ATALHOS DE TECLADO &amp; MÍDIA
              </h3>
              <button
                type="button"
                className="icon-action"
                onClick={() => setShowShortcuts(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {SHORTCUTS_INFO.map(([key, desc]) => (
                <div
                  key={key}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '5px 8px',
                    borderRadius: 6,
                    background: 'rgba(8, 5, 16, 0.55)',
                    fontSize: 12.5,
                  }}
                >
                  <span style={{ color: 'var(--text-secondary)' }}>{desc}</span>
                  <kbd
                    style={{
                      padding: '2px 8px',
                      borderRadius: 5,
                      border: '1px solid rgba(0, 240, 255, 0.35)',
                      background: 'rgba(0, 240, 255, 0.1)',
                      color: 'var(--neon-cyan)',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  >
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            bottom: 106,
            right: 20,
            zIndex: 80,
            padding: '8px 14px',
            borderRadius: 8,
            background: 'rgba(18, 11, 36, 0.94)',
            border: '1px solid rgba(0, 240, 255, 0.45)',
            boxShadow: '0 0 20px rgba(0, 240, 255, 0.25)',
            fontSize: 12.5,
            color: '#fff',
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
