import React, { useEffect, useRef, useState } from 'react';
import { formatDuration } from '../Library/TrackList';

interface WaveformSeekbarProps {
  peaks: number[] | null;
  loading: boolean;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  compact?: boolean;
}

const FALLBACK_PEAKS = Array.from({ length: 120 }, (_, i) =>
  0.22 + 0.48 * Math.abs(Math.sin(i * 0.24) * Math.cos(i * 0.09))
);

export const WaveformSeekbar: React.FC<WaveformSeekbarProps> = ({
  peaks,
  loading,
  currentTime,
  duration,
  onSeek,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const [hoverInfo, setHoverInfo] = useState<{ x: number; time: number } | null>(null);

  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const bars = peaks && peaks.length > 0 ? peaks : FALLBACK_PEAKS;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const count = bars.length;
    const step = w / count;
    const barW = Math.max(1.5, step * 0.66);
    const midY = h * 0.5;
    const maxBarH = h * (compact ? 0.85 : 0.88);

    const playedGrad = ctx.createLinearGradient(0, 0, w, 0);
    playedGrad.addColorStop(0, '#00f0ff');
    playedGrad.addColorStop(0.55, '#9d4edd');
    playedGrad.addColorStop(1, '#ff2a85');

    for (let i = 0; i < count; i++) {
      const normX = (i + 0.5) / count;
      const amp = bars[i];
      const barH = Math.max(2, amp * maxBarH);
      const x = i * step + (step - barW) * 0.5;
      const y = midY - barH * 0.5;

      if (normX <= progress) {
        ctx.fillStyle = playedGrad;
      } else if (hoverInfo && x <= hoverInfo.x) {
        ctx.fillStyle = 'rgba(0, 240, 255, 0.42)';
      } else {
        ctx.fillStyle = loading ? 'rgba(157, 78, 221, 0.25)' : 'rgba(157, 78, 221, 0.36)';
      }

      ctx.fillRect(x, y, barW, barH);
    }

    // Playhead cursor
    if (duration > 0) {
      const px = progress * w;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.max(0, Math.min(w - 2, px - 1)), 0, 2, h);
    }
  }, [bars, loading, progress, duration, hoverInfo, compact]);

  const computeSeekTime = (clientX: number): { x: number; time: number } => {
    const canvas = canvasRef.current;
    if (!canvas || duration <= 0) return { x: 0, time: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const ratio = rect.width > 0 ? x / rect.width : 0;
    return { x, time: ratio * duration };
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: compact ? 11 : 30 }}>
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          if (duration <= 0) return;
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          onSeek(computeSeekTime(e.clientX).time);
        }}
        onPointerMove={(e) => {
          const info = computeSeekTime(e.clientX);
          setHoverInfo(info);
          if (draggingRef.current && duration > 0) {
            onSeek(info.time);
          }
        }}
        onPointerLeave={() => setHoverInfo(null)}
        onPointerUp={(e) => {
          draggingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: duration > 0 ? 'pointer' : 'default',
        }}
      />

      {!compact && hoverInfo && duration > 0 && (
        <div
          className="tabular-nums"
          style={{
            position: 'absolute',
            bottom: '100%',
            left: Math.max(18, hoverInfo.x),
            transform: 'translateX(-50%)',
            marginBottom: 4,
            padding: '2px 6px',
            borderRadius: 4,
            background: '#160d2d',
            border: '1px solid rgba(0,240,255,0.45)',
            color: 'var(--neon-cyan)',
            fontSize: 10.5,
            pointerEvents: 'none',
          }}
        >
          {formatDuration(hoverInfo.time)}
        </div>
      )}
    </div>
  );
};
