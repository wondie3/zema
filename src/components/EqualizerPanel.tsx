import React from 'react';
import { Info, SlidersHorizontal, X } from 'lucide-react';
import type { EqSettings } from '../types/media';
import {
  DEFAULT_EQ,
  EQ_BANDS,
  EQ_MAX_DB,
  EQ_MIN_DB,
  EQ_PRESETS,
  dbToPercent,
  formatDb,
} from '../utils/equalizer';

interface EqualizerPanelProps {
  eq: EqSettings;
  /** True when the current source is routed through Web Audio (local files / Studio Demo). */
  supported: boolean;
  onChange: (next: EqSettings) => void;
  onClose: () => void;
}

export const EqualizerPanel: React.FC<EqualizerPanelProps> = ({ eq, supported, onChange, onClose }) => {
  const setBand = (index: number, value: number) => {
    const bands = eq.bands.map((b, i) => (i === index ? value : b));
    onChange({ ...eq, bands, preset: 'custom' });
  };

  const applyPreset = (id: string) => {
    const preset = EQ_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    onChange({ ...eq, bands: [...preset.bands], preset: preset.id });
  };

  const resetFlat = () => onChange({ ...DEFAULT_EQ, enabled: eq.enabled, bands: [...DEFAULT_EQ.bands] });

  const status = !supported
    ? 'Applies to local files & Studio Demo tracks'
    : eq.enabled
      ? '8-band graphic EQ • Active'
      : '8-band graphic EQ • Bypassed';

  return (
    <>
      <div className="eq-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="eq-panel" role="dialog" aria-modal="true" aria-labelledby="eq-panel-title">
        <header className="eq-header">
          <div className="eq-header-main">
            <span className="eq-header-icon">
              <SlidersHorizontal size={18} />
            </span>
            <div className="eq-header-text">
              <h2 id="eq-panel-title">Audio Equalizer</h2>
              <span>{status}</span>
            </div>
          </div>
          <div className="eq-header-actions">
            <button
              type="button"
              className={`eq-power ${eq.enabled ? 'on' : ''}`}
              aria-pressed={eq.enabled}
              onClick={() => onChange({ ...eq, enabled: !eq.enabled })}
            >
              <span className="eq-power-dot" />
              {eq.enabled ? 'EQ On' : 'Bypassed'}
            </button>
            <button type="button" className="icon-btn sm bordered" onClick={onClose} aria-label="Close equalizer">
              <X size={16} />
            </button>
          </div>
        </header>

        {!supported && (
          <div className="eq-note">
            <Info size={15} />
            <span>
              Browsers only allow audio processing on local files and Studio Demo tracks. Embedded YouTube, Vimeo,
              SoundCloud and cross-origin URLs play through their own players, so your settings are saved and applied
              the next time you play a supported source.
            </span>
          </div>
        )}

        <section className="eq-section">
          <div className="eq-section-head">
            <span className="eyebrow">Sound Profile Presets</span>
            <button type="button" className="link-btn" onClick={resetFlat}>
              Reset Flat
            </button>
          </div>
          <div className="eq-presets">
            {EQ_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`eq-preset ${eq.preset === p.id ? 'active' : ''}`}
                aria-pressed={eq.preset === p.id}
                onClick={() => applyPreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </section>

        <section className={`eq-bands-card ${eq.enabled ? '' : 'bypassed'}`}>
          <div className="eq-bands-grid">
            {EQ_BANDS.map((band, i) => {
              const value = eq.bands[i] ?? 0;
              return (
                <div className="eq-band" key={band.label}>
                  <span className={`eq-db ${value !== 0 ? 'on' : ''}`}>{formatDb(value)}</span>
                  <div className="eq-slot">
                    <div className="eq-bar-fill" style={{ height: `${Math.max(8, dbToPercent(value))}%` }} />
                    <input
                      type="range"
                      className="eq-slider"
                      min={EQ_MIN_DB}
                      max={EQ_MAX_DB}
                      step={0.5}
                      value={value}
                      aria-label={`${band.label} gain`}
                      onChange={(e) => setBand(i, Number(e.target.value))}
                    />
                  </div>
                  <span className="eq-freq">{band.label}</span>
                </div>
              );
            })}
          </div>

          <div className="eq-preamp">
            <span className="eq-preamp-label">Preamp</span>
            <div className="range-wrap">
              <div className="range-track">
                <div className="range-fill" style={{ width: `${dbToPercent(eq.preamp)}%` }} />
              </div>
              <input
                type="range"
                className="range-input"
                min={EQ_MIN_DB}
                max={EQ_MAX_DB}
                step={0.5}
                value={eq.preamp}
                aria-label="Preamp gain"
                onChange={(e) => onChange({ ...eq, preamp: Number(e.target.value), preset: eq.preset })}
              />
            </div>
            <span className="eq-preamp-val">{formatDb(eq.preamp)} dB</span>
          </div>
        </section>
      </aside>
    </>
  );
};
