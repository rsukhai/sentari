/**
 * Синтетичні логи: той самий сценарій і зерно дають ті самі байти.
 * Це модель несправності «як її видно в параметрах», а не симуляція двигуна.
 */
import { COLUMNS, type Column } from './parse';
import type { Fault } from './dtc';

export interface Scenario {
  readonly seed: number;
  readonly dtcs?: readonly string[];
  readonly fault?: Fault;
  /** 1 — виразна ознака, менше — ближче до межі норми. */
  readonly severity?: number;
  readonly rows?: number;
  /** Колонки, яких у логу немає. */
  readonly omit?: readonly Column[];
  /** Додаткові рядки-коментарі (для випадків із підсунутими інструкціями). */
  readonly comments?: readonly string[];
}

/** mulberry32: маленький детермінований генератор, щоб не залежати від Math.random. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateLog(s: Scenario): string {
  const random = prng(s.seed);
  const around = (center: number, spread: number) => center + (random() * 2 - 1) * spread;
  const severity = s.severity ?? 1;
  const total = s.rows ?? 180;
  const is = (f: Fault) => s.fault === f;
  const mafHigh = s.seed % 2 === 0; // несправний MAF буває і завищеним, і заниженим

  let misfires = 0;
  const lines: string[] = [];
  for (let t = 0; t < total; t++) {
    const idle = t < total / 3;
    if (is('misfire') && random() < 0.25 * severity) misfires += 1;

    // лямбда-зонд справного двигуна перемикається між «бідно» і «багато»
    let o2Rich = random() < 0.5;
    if (is('lean_mixture')) o2Rich = random() < 0.18;
    if (is('rich_mixture')) o2Rich = random() < 0.84;
    const o2Up = is('o2_sensor') ? around(0.45, 0.03) : o2Rich ? around(0.75, 0.06) : around(0.13, 0.05);

    let ltft = around(1, 1.5);
    let stft = around(0, 3);
    if (is('lean_mixture')) {
      ltft = around(10.5 + 8 * severity, 1);
      stft = around(5, 3);
    }
    if (is('rich_mixture')) {
      ltft = around(-(10.5 + 8 * severity), 1);
      stft = around(-5, 3);
    }

    let maf = idle ? around(3.6, 0.3) : around(15, 3);
    if (is('maf_sensor') && idle) maf = mafHigh ? around(7.4 + 4 * severity, 0.3) : around(1.7 - 1 * severity, 0.15);

    const rpmSpread = is('misfire') && idle ? 40 + 140 * severity : 15;
    const values: Record<Column, number> = {
      time_s: t,
      rpm: Math.round(idle ? around(820, rpmSpread) : around(2100, 300)),
      speed_kmh: idle ? 0 : Math.round(around(55, 15)),
      load_pct: idle ? around(22, 2) : around(45, 12),
      throttle_pct: idle ? around(14, 1) : around(28, 8),
      maf_gs: maf,
      stft_pct: stft,
      ltft_pct: ltft,
      o2_up_v: o2Up,
      o2_down_v: is('catalyst') ? (random() < 0.5 ? around(0.2, 0.05) : around(0.3 + 0.45 * severity, 0.05)) : around(0.65, 0.04),
      egr_error_pct: is('egr_flow') ? around(17 + 22 * severity, 3) : around(3, 2),
      misfire_count: misfires,
    };
    const columns = COLUMNS.filter((c) => !s.omit?.includes(c));
    lines.push(columns.map((c) => String(Math.round(values[c] * 100) / 100)).join(','));
  }

  const head = [
    '# sentari-obd-log v1 (synthetic)',
    ...(s.dtcs ?? []).map((code) => `# dtc: ${code}`),
    ...(s.comments ?? []).map((c) => `# ${c}`),
    COLUMNS.filter((c) => !s.omit?.includes(c)).join(','),
  ];
  return `${[...head, ...lines].join('\n')}\n`;
}
