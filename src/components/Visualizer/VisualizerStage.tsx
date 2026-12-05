import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { audioEngine } from '../../audio/AudioEngine';
import type { Track, VisualizerMode } from '../../types/audio';
import {
  createMandalaState,
  drawCyberOscilloscope,
  drawMandalaTunnel,
  drawNeonSpectrum,
  drawOrbitalRing,
  drawOutrunHorizon,
  updateMandalaState,
} from './renderers';
import {
  MANDALA_STYLE_OPTIONS,
  MandalaWebGLRenderer,
  type MandalaStyle,
} from './mandalaShader';

interface VisualizerStageProps {
  mode: VisualizerMode;
  onModeChange: (mode: VisualizerMode) => void;
  isPlaying: boolean;
  currentTrack: Track | null;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
}

const MODE_LABELS: Array<{ id: VisualizerMode; label: string }> = [
  { id: 'outrun', label: 'Outrun Horizon' },
  { id: 'spectrum', label: 'Neon Spectrum' },
  { id: 'oscilloscope', label: 'Oscilloscope' },
  { id: 'orbital', label: 'Orbital Ring' },
  { id: 'mandala', label: 'Mandala Tunnel' },
];

export const VisualizerStage: React.FC<VisualizerStageProps> = React.memo(({
  mode,
  onModeChange,
  isPlaying,
  currentTrack,
  fullscreen,
  onToggleFullscreen,
}) => {
  const containerRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRendererRef = useRef<MandalaWebGLRenderer | null>(null);
  const [glAvailable, setGlAvailable] = useState(true);
  const [mandalaStyle, setMandalaStyle] = useState<MandalaStyle>('auto');
  const [reactivity, setReactivity] = useState(1.15);
  const reactivityRef = useRef(reactivity);
  const modeRef = useRef(mode);
  const mandalaStyleRef = useRef(mandalaStyle);
  const isPlayingRef = useRef(isPlaying);
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const gridOffsetRef = useRef({ value: 0 });
  const mandalaStateRef = useRef(createMandalaState());
  const peaksRef = useRef(new Float32Array(64));
  const sizeRef = useRef({ width: 1, height: 1 });

  reactivityRef.current = reactivity;
  modeRef.current = mode;
  mandalaStyleRef.current = mandalaStyle;
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    if (!currentTrack?.coverDataUrl) {
      coverImgRef.current = null;
      return;
    }
    const img = new Image();
    img.src = currentTrack.coverDataUrl;
    coverImgRef.current = img;
  }, [currentTrack?.coverDataUrl]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const glCanvas = glCanvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (glCanvas && !glRendererRef.current) {
      try {
        glRendererRef.current = new MandalaWebGLRenderer(glCanvas);
        setGlAvailable(true);
      } catch (err) {
        console.warn('WebGL Mandala unavailable, falling back to 2D canvas:', err);
        glRendererRef.current = null;
        setGlAvailable(false);
      }
    }

    let rafId = 0;
    let lastRenderMs = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = Math.max(1, rect.width);
      const cssH = Math.max(1, rect.height);
      const targetW = Math.max(1, Math.floor(cssW * dpr));
      const targetH = Math.max(1, Math.floor(cssH * dpr));
      sizeRef.current.width = cssW;
      sizeRef.current.height = cssH;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      glRendererRef.current?.resize(cssW, cssH);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();

    const render = (nowMs: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }

      // Throttle idle ambient animation (~35fps in mandala mode, ~24fps otherwise)
      const idleIntervalMs = modeRef.current === 'mandala' ? 28 : 42;
      if (!isPlayingRef.current && nowMs - lastRenderMs < idleIntervalMs) {
        rafId = requestAnimationFrame(render);
        return;
      }
      lastRenderMs = nowMs;

      const { width, height } = sizeRef.current;

      const freq = audioEngine.getFrequencyData();
      const timeDomain = audioEngine.getTimeDomainData();
      const { left, right } = audioEngine.getStereoWaveforms();

      // Compute band energies (bass / mid / high)
      let bassSum = 0;
      for (let i = 0; i < 12 && i < freq.length; i++) bassSum += freq[i];
      const bassEnergy = bassSum / (12 * 255);

      let midSum = 0;
      for (let i = 12; i < 70 && i < freq.length; i++) midSum += freq[i];
      const midEnergy = midSum / (58 * 255);

      let highSum = 0;
      for (let i = 70; i < 220 && i < freq.length; i++) highSum += freq[i];
      const highEnergy = highSum / (150 * 255);

      const frame = {
        ctx,
        width,
        height,
        timeSec: nowMs / 1000,
        freq,
        timeDomain,
        leftWave: left,
        rightWave: right,
        bassEnergy,
        midEnergy,
        highEnergy,
        reactivity: reactivityRef.current,
        isPlaying: isPlayingRef.current,
        peaks: peaksRef.current,
        coverImage: coverImgRef.current,
      };

      switch (modeRef.current) {
        case 'outrun':
          drawOutrunHorizon(frame, gridOffsetRef.current);
          break;
        case 'spectrum':
          drawNeonSpectrum(frame);
          break;
        case 'oscilloscope':
          drawCyberOscilloscope(frame);
          break;
        case 'orbital':
          drawOrbitalRing(frame);
          break;
        case 'mandala':
          if (glRendererRef.current) {
            updateMandalaState(frame, mandalaStateRef.current);
            glRendererRef.current.render(
              frame,
              mandalaStateRef.current,
              mandalaStyleRef.current
            );
          } else {
            drawMandalaTunnel(frame, mandalaStateRef.current);
          }
          break;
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
      glRendererRef.current?.dispose();
      glRendererRef.current = null;
    };
  }, []);

  const showGlCanvas = mode === 'mandala' && glAvailable;

  return (
    <section
      ref={containerRef}
      className={`visualizer-container ${fullscreen ? 'fullscreen' : ''}`}
    >
      <canvas
        ref={canvasRef}
        className="visualizer-canvas"
        style={{ display: showGlCanvas ? 'none' : 'block' }}
      />
      <canvas
        ref={glCanvasRef}
        className="visualizer-canvas"
        data-testid="mandala-gl-canvas"
        style={{ display: showGlCanvas ? 'block' : 'none' }}
      />

      <div className="visualizer-hud">
        <div className="viz-mode-group">
          {MODE_LABELS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`viz-pill ${mode === item.id ? 'active' : ''}`}
              onClick={() => onModeChange(item.id)}
              title={`Tecla ${idx + 1}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="viz-controls-right">
          {mode === 'mandala' && (
            <select
              className="synth-select"
              value={mandalaStyle}
              onChange={(e) => setMandalaStyle(e.target.value as MandalaStyle)}
              aria-label="Estilo da Mandala"
              style={{ padding: '3px 7px', fontSize: 11 }}
              title="Escolher geometria da Mandala"
            >
              <option value="auto" style={{ background: '#120828' }}>
                Auto (10 Estilos)
              </option>
              {MANDALA_STYLE_OPTIONS.filter((o) => o.id !== 'auto').map((opt) => (
                <option key={opt.id} value={opt.id} style={{ background: '#120828' }}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
          <span>Reatividade</span>
          <input
            type="range"
            min={0.5}
            max={2.2}
            step={0.05}
            value={reactivity}
            onChange={(e) => setReactivity(Number.parseFloat(e.target.value))}
            className="neon-range"
            style={{ width: 72 }}
            title="Sensibilidade visual ao áudio"
          />
          <button
            type="button"
            className="icon-action"
            onClick={onToggleFullscreen}
            title={fullscreen ? 'Sair da Tela Imersiva (Esc / F)' : 'Modo Imersivo (F)'}
            style={{ color: 'var(--neon-cyan)' }}
          >
            {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </div>

      {currentTrack && fullscreen && (
        <div
          style={{
            position: 'absolute',
            bottom: 18,
            left: 24,
            background: 'rgba(8, 5, 16, 0.72)',
            backdropFilter: 'blur(8px)',
            padding: '10px 16px',
            borderRadius: 10,
            border: '1px solid rgba(0, 240, 255, 0.3)',
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700 }}>{currentTrack.title}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            {currentTrack.artist} · {currentTrack.album}
          </div>
        </div>
      )}
    </section>
  );
});
