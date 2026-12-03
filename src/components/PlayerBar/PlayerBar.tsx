import React, { useEffect, useRef } from 'react';
import {
  BookmarkPlus,
  Disc3,
  Heart,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { audioEngine } from '../../audio/AudioEngine';
import type { RepeatMode, Track } from '../../types/audio';
import { formatDuration } from '../Library/TrackList';
import { WaveformSeekbar } from './WaveformSeekbar';

interface PlayerBarProps {
  currentTrack: Track | null;
  isPlaying: boolean;
  isFavorite: boolean;
  isSaved: boolean;
  currentTime: number;
  duration: number;
  waveformPeaks: number[] | null;
  waveformLoading: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  volume: number;
  muted: boolean;
  eqActive: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: () => void;
  onSaveCurrentTrack: () => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onOpenEqTab: () => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = React.memo(({
  currentTrack,
  isPlaying,
  isFavorite,
  isSaved,
  currentTime,
  duration,
  waveformPeaks,
  waveformLoading,
  shuffle,
  repeatMode,
  volume,
  muted,
  eqActive,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onSaveCurrentTrack,
  onVolumeChange,
  onToggleMute,
  onOpenEqTab,
}) => {
  const vuLRef = useRef<HTMLDivElement | null>(null);
  const vuRRef = useRef<HTMLDivElement | null>(null);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      if (!document.hidden) {
        const snap = audioEngine.getMeterSnapshot();
        if (vuLRef.current) {
          vuLRef.current.style.transform = `scaleY(${Math.min(1, snap.leftRms).toFixed(3)})`;
        }
        if (vuRRef.current) {
          vuRRef.current.style.transform = `scaleY(${Math.min(1, snap.rightRms).toFixed(3)})`;
        }
        if (!isPlayingRef.current && snap.leftRms < 0.005 && snap.rightRms < 0.005) {
          rafId = 0;
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId === 0 && !document.hidden) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const onVisibility = () => {
      if (document.hidden && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!document.hidden && isPlayingRef.current) {
        startLoop();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    startLoop();

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  return (
    <footer className="player-bar">
      {/* Left: Active track info */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 9,
            background: 'linear-gradient(135deg, #27104e, #120824)',
            border: '1px solid rgba(0, 240, 255, 0.35)',
            boxShadow: isPlaying ? '0 0 16px rgba(0, 240, 255, 0.28)' : 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            flexShrink: 0,
            color: 'var(--neon-cyan)',
          }}
        >
          {currentTrack?.coverDataUrl ? (
            <img
              src={currentTrack.coverDataUrl}
              alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <Disc3 size={24} />
          )}
        </div>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            className="truncate"
            style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}
          >
            {currentTrack ? currentTrack.title : 'Nenhuma faixa carregada'}
          </div>
          <div className="truncate" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            {currentTrack
              ? `${currentTrack.artist} · ${currentTrack.format}`
              : 'Importe MP3, FLAC ou WAV para começar'}
          </div>
        </div>

        {currentTrack && !isSaved && (
          <button
            type="button"
            className="neon-btn"
            style={{ padding: '4px 8px', fontSize: 11, flexShrink: 0 }}
            onClick={onSaveCurrentTrack}
            title="Salvar na biblioteca (YouTube / SoundCloud)"
          >
            <BookmarkPlus size={13} />
            Salvar
          </button>
        )}

        {currentTrack && (
          <button
            type="button"
            className={`icon-action ${isFavorite ? 'fav' : ''}`}
            onClick={onToggleFavorite}
            title="Favoritar faixa atual"
          >
            <Heart size={15} fill={isFavorite ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>

      {/* Center: Transport + Waveform Seekbar */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <button
            type="button"
            className={`transport-btn ${shuffle ? 'active' : ''}`}
            onClick={onToggleShuffle}
            title="Ordem Aleatória / Shuffle (S)"
          >
            <Shuffle size={15} />
          </button>

          <button
            type="button"
            className="transport-btn"
            onClick={onPrev}
            title="Faixa Anterior"
          >
            <SkipBack size={17} />
          </button>

          <button
            type="button"
            className="play-btn"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pausar (Espaço)' : 'Reproduzir (Espaço)'}
          >
            {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />}
          </button>

          <button
            type="button"
            className="transport-btn"
            onClick={onNext}
            title="Próxima Faixa"
          >
            <SkipForward size={17} />
          </button>

          <button
            type="button"
            className={`transport-btn ${repeatMode !== 'off' ? 'active' : ''}`}
            onClick={onCycleRepeat}
            title={`Repetir: ${repeatMode === 'off' ? 'Desligado' : repeatMode === 'all' ? 'Tudo' : 'Faixa Atual'} (R)`}
          >
            {repeatMode === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            className="tabular-nums"
            style={{ fontSize: 11, color: 'var(--text-secondary)', minWidth: 36, textAlign: 'right' }}
          >
            {formatDuration(currentTime)}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <WaveformSeekbar
              peaks={waveformPeaks}
              loading={waveformLoading}
              currentTime={currentTime}
              duration={duration}
              onSeek={onSeek}
            />
          </div>
          <span
            className="tabular-nums"
            style={{ fontSize: 11, color: 'var(--text-secondary)', minWidth: 36 }}
          >
            {formatDuration(duration)}
          </span>
        </div>
      </div>

      {/* Right: Mini VU + EQ shortcut + Volume */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12 }}>
        {/* Compact Stereo VU */}
        <div
          style={{ display: 'flex', gap: 3, height: 26, alignItems: 'flex-end' }}
          title="Nível Estéreo L/R"
        >
          {[vuLRef, vuRRef].map((refObj, idx) => (
            <div
              key={idx}
              style={{
                width: 5,
                height: '100%',
                borderRadius: 99,
                background: 'rgba(157, 78, 221, 0.2)',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'flex-end',
              }}
            >
              <div
                ref={refObj}
                style={{
                  width: '100%',
                  height: '100%',
                  transform: 'scaleY(0)',
                  transformOrigin: 'bottom',
                  willChange: 'transform',
                  background: 'linear-gradient(to top, var(--neon-cyan), var(--neon-magenta))',
                }}
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          className={`neon-btn ${eqActive ? '' : 'ghost'}`}
          onClick={onOpenEqTab}
          style={{ padding: '5px 9px', fontSize: 11 }}
          title="Abrir Equalizador & DSP (E)"
        >
          <SlidersHorizontal size={13} />
          EQ
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="icon-action"
            onClick={onToggleMute}
            title={muted ? 'Ativar som (M)' : 'Silenciar (M)'}
          >
            {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number.parseFloat(e.target.value))}
            className="neon-range"
            style={{ width: 88 }}
            title={`Volume: ${Math.round((muted ? 0 : volume) * 100)}%`}
          />
        </div>
      </div>
    </footer>
  );
});
