import type { EqSettings } from '../types/media';

export interface EqBandDef {
  freq: number;
  label: string;
}

/** 8-band graphic EQ layout (matches the design: 32Hz … 16k). */
export const EQ_BANDS: EqBandDef[] = [
  { freq: 32, label: '32Hz' },
  { freq: 64, label: '64Hz' },
  { freq: 125, label: '125' },
  { freq: 250, label: '250' },
  { freq: 1000, label: '1k' },
  { freq: 4000, label: '4k' },
  { freq: 8000, label: '8k' },
  { freq: 16000, label: '16k' },
];

export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;

export interface EqPreset {
  id: string;
  label: string;
  bands: number[];
}

export const EQ_PRESETS: EqPreset[] = [
  { id: 'flat', label: 'Studio Flat', bands: [0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'blossom', label: 'Warm Blossom', bands: [3, 4.5, 2, 0, 1.5, 3.5, 4, 2.5] },
  { id: 'cinema', label: 'Cinema Bass', bands: [6, 5.5, 3, 0.5, -0.5, 2, 3, 1.5] },
  { id: 'vocal', label: 'Vocal Clarity', bands: [-2, -1, 0.5, 2.5, 4.5, 4, 2, 0.5] },
  { id: 'acoustic', label: 'Acoustic', bands: [2, 2.5, 1.5, 1, 2, 3, 3.5, 2] },
  { id: 'night', label: 'Late Night', bands: [-3, -1.5, 0, 1.5, 2, 1.5, -1, -2.5] },
];

export const DEFAULT_EQ: EqSettings = {
  enabled: true,
  preamp: 0,
  preset: 'flat',
  bands: [...EQ_PRESETS[0].bands],
};

export function formatDb(value: number): string {
  const v = Number.isFinite(value) ? value : 0;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
}

export function dbToPercent(value: number): number {
  return ((value - EQ_MIN_DB) / (EQ_MAX_DB - EQ_MIN_DB)) * 100;
}

export function sanitizeEq(raw: unknown): EqSettings {
  const base = DEFAULT_EQ;
  if (!raw || typeof raw !== 'object') return { ...base, bands: [...base.bands] };
  const r = raw as Partial<EqSettings>;
  const bands = Array.isArray(r.bands) && r.bands.length === EQ_BANDS.length
    ? r.bands.map((b) => Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, Number(b) || 0)))
    : [...base.bands];
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : base.enabled,
    preamp: Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, Number(r.preamp) || 0)),
    preset: typeof r.preset === 'string' ? r.preset : 'custom',
    bands,
  };
}
