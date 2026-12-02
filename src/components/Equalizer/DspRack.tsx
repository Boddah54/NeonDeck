import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck, Sparkles, Speaker, Waves } from 'lucide-react';
import { audioEngine } from '../../audio/AudioEngine';
import type { DspState } from '../../types/audio';

interface DspRackProps {
  dsp: DspState;
  onChangeDsp: (patch: Partial<DspState>) => void;
}

interface OutputDeviceOption {
  deviceId: string;
  label: string;
}

export const DspRack: React.FC<DspRackProps> = React.memo(({ dsp, onChangeDsp }) => {
  const [devices, setDevices] = useState<OutputDeviceOption[]>([]);

  const grTextRef = useRef<HTMLSpanElement | null>(null);
  const grBarRef = useRef<HTMLDivElement | null>(null);
  const clipBadgeRef = useRef<HTMLSpanElement | null>(null);
  const vuLRmsRef = useRef<HTMLDivElement | null>(null);
  const vuLPeakRef = useRef<HTMLDivElement | null>(null);
  const vuRRmsRef = useRef<HTMLDivElement | null>(null);
  const vuRPeakRef = useRef<HTMLDivElement | null>(null);

  const peakHoldRef = useRef({ left: 0, right: 0, leftTs: 0, rightTs: 0, clipTs: 0 });

  const loadAudioDevices = async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const outputs = list
        .filter((d) => d.kind === 'audiooutput')
        .map((d, idx) => ({
          deviceId: d.deviceId || 'default',
          label: d.label || `Dispositivo de Saída ${idx + 1}`,
        }));
      setDevices(outputs);
    } catch {
      setDevices([{ deviceId: 'default', label: 'Saída Padrão do Sistema' }]);
    }
  };

  useEffect(() => {
    void loadAudioDevices();
  }, []);

  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      if (!document.hidden) {
        const snap = audioEngine.getMeterSnapshot();
        const now = performance.now();
        const hold = peakHoldRef.current;

        if (snap.leftPeak >= hold.left || now - hold.leftTs > 950) {
          hold.left = snap.leftPeak;
          hold.leftTs = now;
        } else {
          hold.left = Math.max(snap.leftPeak, hold.left - 0.012);
        }

        if (snap.rightPeak >= hold.right || now - hold.rightTs > 950) {
          hold.right = snap.rightPeak;
          hold.rightTs = now;
        } else {
          hold.right = Math.max(snap.rightPeak, hold.right - 0.012);
        }

        if (snap.leftClip || snap.rightClip) {
          hold.clipTs = now;
        }

        const isClip =
          now - hold.clipTs < 1200 &&
          (snap.leftClip || snap.rightClip || hold.left >= 0.98 || hold.right >= 0.98);

        if (grTextRef.current) {
          grTextRef.current.textContent = `${snap.limiterReductionDb.toFixed(1)} dB`;
        }
        if (grBarRef.current) {
          const grRatio = Math.min(1, (Math.abs(snap.limiterReductionDb) * 8) / 100);
          grBarRef.current.style.transform = `scaleX(${grRatio.toFixed(3)})`;
        }
        if (clipBadgeRef.current) {
          clipBadgeRef.current.style.opacity = isClip ? '1' : '0';
        }
        if (vuLRmsRef.current) {
          vuLRmsRef.current.style.transform = `scaleX(${Math.min(1, snap.leftRms).toFixed(3)})`;
        }
        if (vuLPeakRef.current) {
          vuLPeakRef.current.style.left = `${Math.min(98, hold.left * 100).toFixed(1)}%`;
        }
        if (vuRRmsRef.current) {
          vuRRmsRef.current.style.transform = `scaleX(${Math.min(1, snap.rightRms).toFixed(3)})`;
        }
        if (vuRPeakRef.current) {
          vuRPeakRef.current.style.left = `${Math.min(98, hold.right * 100).toFixed(1)}%`;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!document.hidden && rafId === 0) {
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
  }, []);

  const isSlowedReverb = dsp.playbackRate <= 0.88 && dsp.reverbWet >= 0.25 && !dsp.preservesPitch;

  const toggleSlowedReverb = () => {
    if (isSlowedReverb) {
      onChangeDsp({
        playbackRate: 1.0,
        preservesPitch: true,
        reverbWet: 0,
      });
    } else {
      onChangeDsp({
        playbackRate: 0.84,
        preservesPitch: false,
        reverbWet: 0.36,
        reverbDecay: 3.4,
      });
    }
  };

  return (
    <section className="dsp-grid">
      {/* Module 1: Limiter / Compressor */}
      <div className="glass-panel dsp-module">
        <div className="dsp-module-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={14} />
            Limiter Anti-Clipping
          </span>
          <button
            type="button"
            className={`viz-pill ${dsp.limiterEnabled ? 'active' : ''}`}
            onClick={() => onChangeDsp({ limiterEnabled: !dsp.limiterEnabled })}
            style={{ border: '1px solid rgba(0,240,255,0.3)' }}
          >
            {dsp.limiterEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="dsp-row">
          <div className="dsp-row-head tabular-nums">
            <span>Threshold</span>
            <span>{dsp.limiterThreshold.toFixed(1)} dB</span>
          </div>
          <input
            type="range"
            min={-18}
            max={0}
            step={0.5}
            value={dsp.limiterThreshold}
            onChange={(e) => onChangeDsp({ limiterThreshold: Number.parseFloat(e.target.value) })}
            className="neon-range"
          />
        </div>

        <div className="dsp-row">
          <div className="dsp-row-head tabular-nums">
            <span>Ratio</span>
            <span>{dsp.limiterRatio.toFixed(0)}:1</span>
          </div>
          <input
            type="range"
            min={2}
            max={20}
            step={1}
            value={dsp.limiterRatio}
            onChange={(e) => onChangeDsp({ limiterRatio: Number.parseFloat(e.target.value) })}
            className="neon-range"
          />
        </div>

        <div className="dsp-row">
          <div className="dsp-row-head tabular-nums">
            <span>Redução de Ganho (GR)</span>
            <span ref={grTextRef} style={{ color: 'var(--neon-amber)' }}>
              0.0 dB
            </span>
          </div>
          <div
            style={{
              height: 6,
              borderRadius: 99,
              background: 'rgba(8, 5, 16, 0.9)',
              border: '1px solid rgba(157, 78, 221, 0.25)',
              overflow: 'hidden',
            }}
          >
            <div
              ref={grBarRef}
              style={{
                width: '100%',
                height: '100%',
                transform: 'scaleX(0)',
                transformOrigin: 'left',
                willChange: 'transform',
                background: 'linear-gradient(90deg, var(--neon-amber), var(--neon-magenta))',
              }}
            />
          </div>
        </div>
      </div>

      {/* Module 2: Stereo Image & VU Meters */}
      <div className="glass-panel dsp-module">
        <div className="dsp-module-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Waves size={14} />
            Imagem Estéreo &amp; VU
          </span>
          <span
            ref={clipBadgeRef}
            style={{
              fontSize: 10,
              padding: '1px 6px',
              borderRadius: 4,
              background: 'var(--neon-magenta)',
              color: '#fff',
              opacity: 0,
              transition: 'opacity 120ms linear',
            }}
          >
            CLIP
          </span>
        </div>

        <div className="dsp-row">
          <div className="dsp-row-head tabular-nums">
            <span>Balanço (Pan)</span>
            <span>
              {Math.abs(dsp.pan) < 0.03
                ? 'Centro'
                : dsp.pan < 0
                  ? `L ${Math.round(Math.abs(dsp.pan) * 100)}%`
                  : `R ${Math.round(dsp.pan * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.02}
            value={dsp.pan}
            onChange={(e) => onChangeDsp({ pan: Number.parseFloat(e.target.value) })}
            onDoubleClick={() => onChangeDsp({ pan: 0 })}
            className="neon-range"
          />
        </div>

        <div className="dsp-row">
          <div className="dsp-row-head tabular-nums">
            <span>Stereo Width (Mid/Side)</span>
            <span>{Math.round(dsp.stereoWidth * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={dsp.stereoWidth}
            onChange={(e) => onChangeDsp({ stereoWidth: Number.parseFloat(e.target.value) })}
            onDoubleClick={() => onChangeDsp({ stereoWidth: 1 })}
            className="neon-range magenta"
          />
        </div>

        {/* Live L/R VU Meters */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 2 }}>
          {[
            { label: 'L', rmsRef: vuLRmsRef, peakRef: vuLPeakRef },
            { label: 'R', rmsRef: vuRRmsRef, peakRef: vuRPeakRef },
          ].map((ch) => (
            <div key={ch.label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 10, fontWeight: 700, width: 10, color: 'var(--text-muted)' }}>
                {ch.label}
              </span>
              <div
                style={{
                  position: 'relative',
                  flex: 1,
                  height: 8,
                  borderRadius: 99,
                  background: 'rgba(8, 5, 16, 0.9)',
                  overflow: 'hidden',
                  border: '1px solid rgba(157, 78, 221, 0.22)',
                }}
              >
                <div
                  ref={ch.rmsRef}
                  style={{
                    width: '100%',
                    height: '100%',
                    transform: 'scaleX(0)',
                    transformOrigin: 'left',
                    willChange: 'transform',
                    background: 'linear-gradient(90deg, var(--neon-green), var(--neon-cyan), var(--neon-magenta))',
                  }}
                />
                <div
                  ref={ch.peakRef}
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: '0%',
                    width: 2,
                    background: '#fff',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Module 3: Synthwave Reverb & Speed */}
      <div className="glass-panel dsp-module">
        <div className="dsp-module-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={14} />
            Reverb &amp; Velocidade
          </span>
          <button
            type="button"
            className={`viz-pill ${isSlowedReverb ? 'active' : ''}`}
            onClick={toggleSlowedReverb}
            style={{ border: '1px solid rgba(255, 42, 133, 0.4)' }}
            title="Ativar preset instantâneo Slowed + Reverb"
          >
            Slowed+Rev
          </button>
        </div>

        <div className="dsp-row">
          <div className="dsp-row-head tabular-nums">
            <span>Reverb Wet</span>
            <span>{Math.round(dsp.reverbWet * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={dsp.reverbWet}
            onChange={(e) => onChangeDsp({ reverbWet: Number.parseFloat(e.target.value) })}
            className="neon-range magenta"
          />
        </div>

        <div className="dsp-row">
          <div className="dsp-row-head tabular-nums">
            <span>Reverb Decay</span>
            <span>{dsp.reverbDecay.toFixed(1)} s</span>
          </div>
          <input
            type="range"
            min={0.8}
            max={6.0}
            step={0.2}
            value={dsp.reverbDecay}
            onChange={(e) => onChangeDsp({ reverbDecay: Number.parseFloat(e.target.value) })}
            className="neon-range"
          />
        </div>

        <div className="dsp-row">
          <div className="dsp-row-head tabular-nums">
            <span>Velocidade</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={dsp.preservesPitch}
                  onChange={(e) => onChangeDsp({ preservesPitch: e.target.checked })}
                />
                Pitch Fixo
              </label>
              <span style={{ color: 'var(--neon-cyan)' }}>{dsp.playbackRate.toFixed(2)}x</span>
            </div>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.02}
            value={dsp.playbackRate}
            onChange={(e) => onChangeDsp({ playbackRate: Number.parseFloat(e.target.value) })}
            onDoubleClick={() => onChangeDsp({ playbackRate: 1.0 })}
            className="neon-range"
          />
        </div>
      </div>

      {/* Module 4: Crossfade & Output Device */}
      <div className="glass-panel dsp-module">
        <div className="dsp-module-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Speaker size={14} />
            Crossfade &amp; Saída
          </span>
          <button
            type="button"
            className="icon-action"
            onClick={() => void loadAudioDevices()}
            title="Atualizar lista de dispositivos de áudio"
          >
            <RefreshCw size={13} />
          </button>
        </div>

        <div className="dsp-row">
          <div className="dsp-row-head tabular-nums">
            <span>Crossfade (Dual-Deck)</span>
            <span>
              {dsp.crossfadeSeconds === 0 ? 'Desligado' : `${dsp.crossfadeSeconds.toFixed(1)} s`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={10}
            step={0.5}
            value={dsp.crossfadeSeconds}
            onChange={(e) => onChangeDsp({ crossfadeSeconds: Number.parseFloat(e.target.value) })}
            className="neon-range"
          />
        </div>

        <div className="dsp-row" style={{ marginTop: 4 }}>
          <div className="dsp-row-head">
            <span>Dispositivo de Saída</span>
          </div>
          <select
            className="synth-select"
            value={dsp.outputDeviceId}
            onChange={(e) => onChangeDsp({ outputDeviceId: e.target.value })}
            style={{ width: '100%' }}
          >
            {devices.length === 0 ? (
              <option value="default">Saída Padrão do Sistema</option>
            ) : (
              devices.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label}
                </option>
              ))
            )}
          </select>
        </div>

        <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.35, marginTop: 'auto' }}>
          Cadeia DSP em 32-bit float: Dual-Deck → Preamp → EQ Híbrido → Mid/Side → Pan → Reverb → Limiter.
        </div>
      </div>
    </section>
  );
});
