import React, { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../../audio/AudioEngine';
import { formatFreqLabel } from '../../audio/waveformDecoder';
import type { EqBand, EqFilterType } from '../../types/audio';

interface ParametricCurveProps {
  bands: EqBand[];
  preamp: number;
  bypass: boolean;
  selectedBandId: number;
  onSelectBand: (id: number) => void;
  onUpdateBand: (id: number, patch: Partial<EqBand>) => void;
}

const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const MIN_DB = -18;
const MAX_DB = 18;
const PAD_X = 36;
const PAD_Y = 18;

function freqToX(freq: number, width: number): number {
  const logMin = Math.log10(MIN_FREQ);
  const logMax = Math.log10(MAX_FREQ);
  const norm = (Math.log10(Math.max(MIN_FREQ, Math.min(MAX_FREQ, freq))) - logMin) / (logMax - logMin);
  return PAD_X + norm * (width - PAD_X * 2);
}

function xToFreq(x: number, width: number): number {
  const norm = Math.max(0, Math.min(1, (x - PAD_X) / Math.max(1, width - PAD_X * 2)));
  const logMin = Math.log10(MIN_FREQ);
  const logMax = Math.log10(MAX_FREQ);
  return Math.pow(10, logMin + norm * (logMax - logMin));
}

function dbToY(db: number, height: number): number {
  const norm = (MAX_DB - Math.max(MIN_DB, Math.min(MAX_DB, db))) / (MAX_DB - MIN_DB);
  return PAD_Y + norm * (height - PAD_Y * 2);
}

function yToDb(y: number, height: number): number {
  const norm = Math.max(0, Math.min(1, (y - PAD_Y) / Math.max(1, height - PAD_Y * 2)));
  return MAX_DB - norm * (MAX_DB - MIN_DB);
}

export const ParametricCurve: React.FC<ParametricCurveProps> = ({
  bands,
  preamp,
  bypass,
  selectedBandId,
  onSelectBand,
  onUpdateBand,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingIdRef = useRef<number | null>(null);
  const [hoverId, setHoverId] = useState<number | null>(null);

  const bandsRef = useRef(bands);
  const preampRef = useRef(preamp);
  const bypassRef = useRef(bypass);
  const selectedRef = useRef(selectedBandId);
  const hoverRef = useRef(hoverId);
  const sizeRef = useRef({ width: 1, height: 1 });
  const freqsBufRef = useRef(new Float32Array(180));
  const cachedCurveRef = useRef<{ key: string; dbs: Float32Array } | null>(null);

  bandsRef.current = bands;
  preampRef.current = preamp;
  bypassRef.current = bypass;
  selectedRef.current = selectedBandId;
  hoverRef.current = hoverId;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      sizeRef.current.width = Math.max(1, rect.width);
      sizeRef.current.height = Math.max(1, rect.height);
      cachedCurveRef.current = null;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const draw = () => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const w = sizeRef.current.width;
      const h = sizeRef.current.height;

      ctx.clearRect(0, 0, w, h);

      // Grid frequencies
      const gridFreqs = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
      ctx.font = '10px Segoe UI, sans-serif';
      ctx.textAlign = 'center';

      for (const f of gridFreqs) {
        const x = freqToX(f, w);
        ctx.strokeStyle = 'rgba(157, 78, 221, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, PAD_Y);
        ctx.lineTo(x, h - PAD_Y);
        ctx.stroke();

        ctx.fillStyle = 'rgba(177, 163, 216, 0.55)';
        const text = f >= 1000 ? `${f / 1000}k` : `${f}`;
        ctx.fillText(text, x, h - 4);
      }

      // Grid dB lines
      const gridDbs = [-12, -6, 0, 6, 12];
      ctx.textAlign = 'right';
      for (const db of gridDbs) {
        const y = dbToY(db, h);
        ctx.strokeStyle = db === 0 ? 'rgba(0, 240, 255, 0.25)' : 'rgba(157, 78, 221, 0.14)';
        ctx.lineWidth = db === 0 ? 1.2 : 1;
        ctx.beginPath();
        ctx.moveTo(PAD_X, y);
        ctx.lineTo(w - PAD_X, y);
        ctx.stroke();

        ctx.fillStyle = db === 0 ? 'rgba(0, 240, 255, 0.75)' : 'rgba(177, 163, 216, 0.5)';
        ctx.fillText(`${db > 0 ? '+' : ''}${db}`, PAD_X - 6, y + 3);
      }

      // Live subtle post-EQ spectrum overlay
      const freqData = audioEngine.getFrequencyData();
      const sampleRate = audioEngine.getSampleRate();
      const nyquist = sampleRate / 2;
      const specSamples = 120;

      ctx.beginPath();
      ctx.moveTo(PAD_X, h - PAD_Y);
      for (let i = 0; i <= specSamples; i++) {
        const x = PAD_X + (i / specSamples) * (w - PAD_X * 2);
        const f = xToFreq(x, w);
        const bin = Math.min(freqData.length - 1, Math.max(0, Math.round((f / nyquist) * freqData.length)));
        const amp = freqData[bin] / 255;
        const y = h - PAD_Y - amp * (h - PAD_Y * 2) * 0.88;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w - PAD_X, h - PAD_Y);
      ctx.closePath();
      const specGrad = ctx.createLinearGradient(0, PAD_Y, 0, h - PAD_Y);
      specGrad.addColorStop(0, 'rgba(255, 42, 133, 0.22)');
      specGrad.addColorStop(1, 'rgba(0, 240, 255, 0.03)');
      ctx.fillStyle = specGrad;
      ctx.fill();

      // Composite EQ frequency response curve (cached unless EQ params or width change)
      const curvePts = 180;
      const freqs = freqsBufRef.current;
      const cacheKey = `${w}|${preampRef.current}|${bandsRef.current.map((b) => `${b.frequency}:${b.gain}:${b.q}:${b.type}`).join(',')}`;
      let dbs: Float32Array;
      if (cachedCurveRef.current && cachedCurveRef.current.key === cacheKey) {
        dbs = cachedCurveRef.current.dbs;
      } else {
        for (let i = 0; i < curvePts; i++) {
          const x = PAD_X + (i / (curvePts - 1)) * (w - PAD_X * 2);
          freqs[i] = xToFreq(x, w);
        }
        dbs = audioEngine.getCompositeFrequencyResponse(freqs);
        cachedCurveRef.current = { key: cacheKey, dbs };
      }

      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < curvePts; i++) {
        const x = PAD_X + (i / (curvePts - 1)) * (w - PAD_X * 2);
        const y = dbToY(dbs[i], h);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      if (bypassRef.current) {
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = 'rgba(177, 163, 216, 0.45)';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Active flat bypass reference line
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(255, 183, 3, 0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(PAD_X, dbToY(0, h));
        ctx.lineTo(w - PAD_X, dbToY(0, h));
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = 2.6;
        ctx.shadowColor = '#00f0ff';
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Fill under curve to 0dB line
        const zeroY = dbToY(0, h);
        ctx.lineTo(w - PAD_X, zeroY);
        ctx.lineTo(PAD_X, zeroY);
        ctx.closePath();
        const fillGrad = ctx.createLinearGradient(0, PAD_Y, 0, h - PAD_Y);
        fillGrad.addColorStop(0, 'rgba(0, 240, 255, 0.2)');
        fillGrad.addColorStop(0.5, 'rgba(157, 78, 221, 0.08)');
        fillGrad.addColorStop(1, 'rgba(255, 42, 133, 0.2)');
        ctx.fillStyle = fillGrad;
        ctx.fill();
      }
      ctx.restore();

      // Draw draggable band nodes
      for (const band of bandsRef.current) {
        const nx = freqToX(band.frequency, w);
        const ny = dbToY(band.gain + preampRef.current, h);
        const isSelected = band.id === selectedRef.current;
        const isHovered = band.id === hoverRef.current;

        ctx.beginPath();
        ctx.arc(nx, ny, isSelected ? 7.5 : isHovered ? 6.5 : 5, 0, Math.PI * 2);
        ctx.fillStyle = bypassRef.current
          ? '#76689e'
          : isSelected
            ? '#ff2a85'
            : '#00f0ff';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#080510';
        ctx.stroke();

        if (isSelected || isHovered) {
          ctx.beginPath();
          ctx.arc(nx, ny, 12, 0, Math.PI * 2);
          ctx.strokeStyle = isSelected ? 'rgba(255, 42, 133, 0.6)' : 'rgba(0, 240, 255, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      if (document.hidden && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!document.hidden && rafId === 0) {
        rafId = requestAnimationFrame(draw);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(draw);
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId !== 0) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const getRelativeCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, w: 1, h: 1 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
      w: rect.width,
      h: rect.height,
    };
  };

  const findNearestBand = (x: number, y: number, w: number, h: number): EqBand | null => {
    let best: EqBand | null = null;
    let bestDist = 20;
    for (const band of bands) {
      const bx = freqToX(band.frequency, w);
      const by = dbToY(band.gain + preamp, h);
      const d = Math.hypot(x - bx, y - by);
      if (d < bestDist) {
        bestDist = d;
        best = band;
      }
    }
    return best;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y, w, h } = getRelativeCoords(e.clientX, e.clientY);
    const hit = findNearestBand(x, y, w, h);
    if (!hit) return;

    draggingIdRef.current = hit.id;
    onSelectBand(hit.id);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y, w, h } = getRelativeCoords(e.clientX, e.clientY);
    if (draggingIdRef.current !== null) {
      const nextFreq = Math.round(xToFreq(x, w));
      const nextGain = Number((yToDb(y, h) - preamp).toFixed(1));
      const clampedGain = Math.max(-12, Math.min(12, nextGain));
      onUpdateBand(draggingIdRef.current, {
        frequency: nextFreq,
        gain: clampedGain,
        label: formatFreqLabel(nextFreq),
      });
      return;
    }

    const nearest = findNearestBand(x, y, w, h);
    setHoverId(nearest ? nearest.id : null);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingIdRef.current !== null) {
      draggingIdRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const { x, y, w, h } = getRelativeCoords(e.clientX, e.clientY);
    const target = findNearestBand(x, y, w, h) ?? bands.find((b) => b.id === selectedBandId);
    if (!target) return;
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    const nextQ = Number(Math.max(0.3, Math.min(10, target.q + delta)).toFixed(2));
    onSelectBand(target.id);
    onUpdateBand(target.id, { q: nextQ });
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y, w, h } = getRelativeCoords(e.clientX, e.clientY);
    const hit = findNearestBand(x, y, w, h);
    if (hit) {
      onUpdateBand(hit.id, { gain: 0 });
    }
  };

  const selectedBand = bands.find((b) => b.id === selectedBandId) ?? bands[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="eq-curve-box">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          onDoubleClick={handleDoubleClick}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            cursor: draggingIdRef.current !== null ? 'grabbing' : hoverId !== null ? 'grab' : 'crosshair',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: 8,
            right: 12,
            fontSize: 10.5,
            color: 'var(--text-muted)',
            pointerEvents: 'none',
          }}
        >
          Arraste os nós (Freq / Ganho) · Scroll ajusta fator Q · Duplo-clique zera banda
        </div>
      </div>

      {selectedBand && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 14,
            padding: '7px 12px',
            borderRadius: 8,
            background: 'rgba(10, 6, 22, 0.65)',
            border: '1px solid rgba(0, 240, 255, 0.22)',
            fontSize: 12,
          }}
        >
          <span style={{ color: 'var(--neon-cyan)', fontWeight: 700 }}>
            Banda #{selectedBand.id + 1}
          </span>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
            Filtro:
            <select
              className="synth-select"
              value={selectedBand.type}
              onChange={(e) =>
                onUpdateBand(selectedBand.id, { type: e.target.value as EqFilterType })
              }
            >
              <option value="lowshelf">Low Shelf</option>
              <option value="peaking">Peaking (Bell)</option>
              <option value="highshelf">High Shelf</option>
            </select>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
            Freq:
            <span className="tabular-nums" style={{ color: '#fff', minWidth: 56 }}>
              {formatFreqLabel(selectedBand.frequency)}
            </span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
            Ganho:
            <span className="tabular-nums" style={{ color: '#fff', minWidth: 54 }}>
              {selectedBand.gain > 0 ? '+' : ''}
              {selectedBand.gain.toFixed(1)} dB
            </span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)' }}>
            Q:
            <input
              type="range"
              min={0.3}
              max={10}
              step={0.1}
              value={selectedBand.q}
              onChange={(e) =>
                onUpdateBand(selectedBand.id, { q: Number.parseFloat(e.target.value) })
              }
              className="neon-range"
              style={{ width: 90 }}
            />
            <span className="tabular-nums" style={{ color: '#fff', minWidth: 32 }}>
              {selectedBand.q.toFixed(1)}
            </span>
          </label>
        </div>
      )}
    </div>
  );
};
