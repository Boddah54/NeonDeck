import React, { useState } from 'react';
import { Power, RotateCcw, Save, Trash2 } from 'lucide-react';
import { FACTORY_PRESETS } from '../../audio/presets';
import { formatFreqLabel } from '../../audio/waveformDecoder';
import type { EqBand, EqPreset } from '../../types/audio';
import { ParametricCurve } from './ParametricCurve';

interface EqualizerRackProps {
  bands: EqBand[];
  preamp: number;
  bypass: boolean;
  activePresetId: string;
  customPresets: EqPreset[];
  onUpdateBand: (id: number, patch: Partial<EqBand>) => void;
  onPreampChange: (db: number) => void;
  onToggleBypass: () => void;
  onResetEq: () => void;
  onSelectPreset: (presetId: string) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (presetId: string) => void;
}

export const EqualizerRack: React.FC<EqualizerRackProps> = React.memo(({
  bands,
  preamp,
  bypass,
  activePresetId,
  customPresets,
  onUpdateBand,
  onPreampChange,
  onToggleBypass,
  onResetEq,
  onSelectPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
}) => {
  const [selectedBandId, setSelectedBandId] = useState(0);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState('');

  const allPresets = [...FACTORY_PRESETS, ...customPresets];
  const activeCustom = customPresets.find((p) => p.id === activePresetId);

  const commitPresetSave = () => {
    const trimmed = presetName.trim();
    if (trimmed) {
      onSaveCustomPreset(trimmed);
    }
    setPresetName('');
    setSavingPreset(false);
  };

  return (
    <section className="glass-panel eq-card">
      <div className="eq-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h2 style={{ fontSize: 14, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--neon-cyan)' }}>
            EQUALIZADOR HÍBRIDO (10 BANDAS ISO + PARAMÉTRICO)
          </h2>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <select
            className="synth-select"
            value={activePresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            aria-label="Selecionar Preset de Equalização"
          >
            <optgroup label="Presets de Fábrica">
              {FACTORY_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
            {customPresets.length > 0 && (
              <optgroup label="Meus Presets">
                {customPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
            {!allPresets.some((p) => p.id === activePresetId) && (
              <option value="custom">Personalizado (Editado)</option>
            )}
          </select>

          {savingPreset ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input
                autoFocus
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitPresetSave();
                  if (e.key === 'Escape') setSavingPreset(false);
                }}
                placeholder="Nome do preset..."
                style={{
                  background: 'rgba(8,5,16,0.9)',
                  border: '1px solid var(--neon-cyan)',
                  borderRadius: 6,
                  padding: '5px 8px',
                  color: '#fff',
                  fontSize: 12,
                  width: 145,
                  outline: 'none',
                }}
              />
              <button type="button" className="neon-btn" onClick={commitPresetSave}>
                Salvar
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="neon-btn ghost"
              onClick={() => setSavingPreset(true)}
              title="Salvar configuração atual como novo preset"
            >
              <Save size={13} />
              Salvar Preset
            </button>
          )}

          {activeCustom && (
            <button
              type="button"
              className="neon-btn magenta"
              onClick={() => onDeleteCustomPreset(activeCustom.id)}
              title="Excluir preset customizado selecionado"
            >
              <Trash2 size={13} />
            </button>
          )}

          <button
            type="button"
            className={`neon-btn ${!bypass ? 'active' : 'ghost'}`}
            onClick={onToggleBypass}
            title="Alternar Bypass A/B do Equalizador (Tecla B)"
          >
            <Power size={13} />
            {bypass ? 'Bypass (OFF)' : 'EQ Ativo (A/B)'}
          </button>

          <button
            type="button"
            className="neon-btn ghost"
            onClick={onResetEq}
            title="Resetar todas as bandas para 0 dB"
          >
            <RotateCcw size={13} />
            Reset
          </button>
        </div>
      </div>

      <ParametricCurve
        bands={bands}
        preamp={preamp}
        bypass={bypass}
        selectedBandId={selectedBandId}
        onSelectBand={setSelectedBandId}
        onUpdateBand={onUpdateBand}
      />

      <div className="eq-sliders-grid">
        {/* Preamp column */}
        <div className="eq-fader-col preamp">
          <span style={{ fontSize: 10.5, fontWeight: 700, color: '#ff7ab5', letterSpacing: '0.08em' }}>
            PREAMP
          </span>
          <div className="vertical-slider-wrap">
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={preamp}
              onChange={(e) => onPreampChange(Number.parseFloat(e.target.value))}
              onDoubleClick={() => onPreampChange(0)}
              className="vertical-range magenta"
              title="Preamp (-12 a +12 dB)"
            />
          </div>
          <span className="tabular-nums" style={{ fontSize: 11, color: '#fff' }}>
            {preamp > 0 ? '+' : ''}
            {preamp.toFixed(1)} dB
          </span>
          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>Ganho</span>
        </div>

        {/* 10 ISO / Parametric Bands */}
        {bands.map((band) => (
          <div
            key={band.id}
            className={`eq-fader-col ${selectedBandId === band.id ? 'selected' : ''}`}
            onClick={() => setSelectedBandId(band.id)}
          >
            <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
              {formatFreqLabel(band.frequency)}
            </span>
            <div className="vertical-slider-wrap">
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={band.gain}
                onChange={(e) =>
                  onUpdateBand(band.id, { gain: Number.parseFloat(e.target.value) })
                }
                onDoubleClick={() => onUpdateBand(band.id, { gain: 0 })}
                className="vertical-range"
                title={`${formatFreqLabel(band.frequency)} (Duplo-clique zera)`}
              />
            </div>
            <span
              className="tabular-nums"
              style={{
                fontSize: 11,
                color: band.gain === 0 ? 'var(--text-muted)' : 'var(--neon-cyan)',
              }}
            >
              {band.gain > 0 ? '+' : ''}
              {band.gain.toFixed(1)} dB
            </span>
            <span style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
              Q {band.q.toFixed(1)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
});
