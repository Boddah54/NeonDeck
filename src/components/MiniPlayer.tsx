import React, { useEffect, useRef } from 'react';
import {
  Disc3,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';
import type { Track } from '../types/audio';
import { formatDuration } from './Library/TrackList';
import { WaveformSeekbar } from './PlayerBar/WaveformSeekbar';

interface MiniPlayerProps {
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  waveformPeaks: number[] | null;
  volume: number;
  muted: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onToggleMute: () => void;
  onExitMiniMode: () => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  currentTrack,
  isPlaying,
  currentTime,
  duration,
  waveformPeaks,
  volume,
  muted,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleMute,
  onExitMiniMode,
}) => {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ width: 400, height: 118 });

  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      sizeRef.current = { width: w, height: h };
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    let rafId = 0;
    const render = () => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const { width: w, height: h } = sizeRef.current;

      ctx.clearRect(0, 0, w, h);
      const freq = audioEngine.getFrequencyData();
      const bars = 36;
      const step = w / bars;

      for (let i = 0; i < bars; i++) {
        const bin = Math.floor((i / bars) * (freq.length * 0.45));
        const val = freq[bin] / 255;
        const barH = val * h * 0.6;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0, 240, 255, 0.16)' : 'rgba(255, 42, 133, 0.16)';
        ctx.fillRect(i * step + 1, h - barH, Math.max(2, step - 3), barH);
      }

      rafId = requestAnimationFrame(render);
    };

    const onVisibility = () => {
      if (document.hidden && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!document.hidden && rafId === 0) {
        rafId = requestAnimationFrame(render);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(render);
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId !== 0) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="mini-player">
      <canvas
        ref={bgCanvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      <div className="mini-drag-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              background: '#1c0f38',
              border: '1px solid rgba(0,240,255,0.45)',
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
              <Disc3 size={16} />
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="truncate" style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.2 }}>
              {currentTrack ? currentTrack.title : 'NEONDECK'}
            </div>
            <div className="truncate" style={{ fontSize: 10, color: 'var(--text-secondary)', lineHeight: 1.2 }}>
              {currentTrack ? currentTrack.artist : 'Mini-Player'}
            </div>
          </div>
        </div>

        <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button
            type="button"
            className="transport-btn"
            style={{ width: 24, height: 24 }}
            onClick={onPrev}
            title="Anterior"
          >
            <SkipBack size={12} />
          </button>
          <button
            type="button"
            className="play-btn"
            style={{ width: 26, height: 26 }}
            onClick={onTogglePlay}
            title={isPlaying ? 'Pausar' : 'Reproduzir'}
          >
            {isPlaying ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" style={{ marginLeft: 1 }} />}
          </button>
          <button
            type="button"
            className="transport-btn"
            style={{ width: 24, height: 24 }}
            onClick={onNext}
            title="Próxima"
          >
            <SkipForward size={12} />
          </button>
          <button
            type="button"
            className="icon-action"
            style={{ width: 24, height: 24, padding: 2 }}
            onClick={onToggleMute}
            title="Mudo"
          >
            {muted || volume === 0 ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>
          <button
            type="button"
            className="icon-action"
            style={{ width: 24, height: 24, padding: 2, color: 'var(--neon-cyan)' }}
            onClick={onExitMiniMode}
            title="Expandir janela completa (Ctrl+M)"
          >
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, zIndex: 2 }}>
        <span className="tabular-nums" style={{ fontSize: 9.5, color: 'var(--text-secondary)' }}>
          {formatDuration(currentTime)}
        </span>
        <div style={{ flex: 1 }}>
          <WaveformSeekbar
            peaks={waveformPeaks}
            loading={false}
            currentTime={currentTime}
            duration={duration}
            onSeek={onSeek}
            compact
          />
        </div>
        <span className="tabular-nums" style={{ fontSize: 9.5, color: 'var(--text-secondary)' }}>
          {formatDuration(duration)}
        </span>
      </div>
    </div>
  );
};
