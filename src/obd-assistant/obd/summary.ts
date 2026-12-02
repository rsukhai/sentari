/**
 * Ознаки з логу й порівняння з нормою. Рахує код, а не модель (docs/decisions.md, D5).
 *
 * Межі норм — навчальні орієнтири для бензинового атмосферного двигуна ~2,0 л,
 * НЕ дані виробника (docs/limits.md).
 */
import type { Column, ObdLog, Row } from './parse';

export type Status = 'ok' | 'high' | 'low' | 'no-data';

export interface Metric {
  readonly name: string;
  readonly meaning: string;
  readonly value: number | null;
  readonly normal: string;
  readonly status: Status;
}

export interface Summary {
  readonly dtcs: readonly string[];
  readonly rows: number;
  readonly idleRows: number;
  readonly metrics: readonly Metric[];
}

const mean = (v: readonly number[]): number => v.reduce((s, x) => s + x, 0) / v.length;

const stdev = (v: readonly number[]): number => {
  const m = mean(v);
  return Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
};

/** Розмах між 95-м і 5-м перцентилями: одиничний викид його не змінює. */
const swing = (v: readonly number[]): number => {
  const sorted = [...v].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.round(p * (sorted.length - 1))] ?? 0;
  return at(0.95) - at(0.05);
};

interface Rule {
  readonly name: string;
  readonly meaning: string;
  readonly column: Column;
  readonly idleOnly?: boolean;
  readonly compute: (v: readonly number[]) => number;
  readonly min?: number;
  readonly max?: number;
}

export const RULES: readonly Rule[] = [
  { name: 'stft_mean_pct', meaning: 'short term fuel trim, average', column: 'stft_pct', compute: mean, min: -10, max: 10 },
  { name: 'ltft_mean_pct', meaning: 'long term fuel trim, average (positive = ECU adds fuel)', column: 'ltft_pct', compute: mean, min: -10, max: 10 },
  { name: 'o2_upstream_mean_v', meaning: 'upstream oxygen sensor voltage, average (low = lean)', column: 'o2_up_v', compute: mean, min: 0.3, max: 0.6 },
  { name: 'o2_upstream_swing_v', meaning: 'upstream oxygen sensor switching range', column: 'o2_up_v', compute: swing, min: 0.3 },
  { name: 'o2_downstream_swing_v', meaning: 'downstream oxygen sensor switching range (should be steady)', column: 'o2_down_v', compute: swing, max: 0.25 },
  { name: 'maf_idle_mean_gs', meaning: 'mass air flow at idle', column: 'maf_gs', idleOnly: true, compute: mean, min: 2, max: 7 },
  { name: 'rpm_idle_stdev', meaning: 'engine speed unevenness at idle', column: 'rpm', idleOnly: true, compute: stdev, max: 40 },
  { name: 'misfires_new', meaning: 'misfire events counted during the log', column: 'misfire_count', compute: (v) => Math.max(...v) - Math.min(...v), max: 5 },
  { name: 'egr_error_abs_mean_pct', meaning: 'EGR commanded vs actual flow error, average magnitude', column: 'egr_error_pct', compute: (v) => mean(v.map(Math.abs)), max: 15 },
];

const MIN_SAMPLES = 10;

const normalRange = (r: Rule): string =>
  r.min !== undefined && r.max !== undefined ? `${r.min}..${r.max}` : r.min !== undefined ? `>= ${r.min}` : `<= ${r.max}`;

export function summarize(log: ObdLog): Summary {
  const idle: readonly Row[] = log.rows.filter((r) => r.speed_kmh === 0);
  const metrics = RULES.map((rule): Metric => {
    const source = rule.idleOnly ? idle : log.rows;
    const values = source.flatMap((r) => {
      const v = r[rule.column];
      return v === undefined ? [] : [v];
    });
    const base = { name: rule.name, meaning: rule.meaning, normal: normalRange(rule) };
    if (values.length < MIN_SAMPLES) return { ...base, value: null, status: 'no-data' };
    const value = Math.round(rule.compute(values) * 100) / 100;
    const status: Status =
      rule.min !== undefined && value < rule.min ? 'low' : rule.max !== undefined && value > rule.max ? 'high' : 'ok';
    return { ...base, value, status };
  });
  return { dtcs: log.dtcs, rows: log.rows.length, idleRows: idle.length, metrics };
}
