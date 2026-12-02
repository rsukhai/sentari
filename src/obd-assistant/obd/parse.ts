/**
 * Розбір логу `sentari-obd-log v1` (docs/specs/01-obd-log.md).
 *
 * МЕЖА НЕДОВІРЕНОГО ВХОДУ: з файлу далі проходять лише коди формату Pxxxx і числа
 * з відомих колонок. Інші коментарі й невідомі колонки відкидаються тут, тому текст,
 * підсунутий у файл, до моделі не доходить.
 */

export const COLUMNS = [
  'time_s',
  'rpm',
  'speed_kmh',
  'load_pct',
  'throttle_pct',
  'maf_gs',
  'stft_pct',
  'ltft_pct',
  'o2_up_v',
  'o2_down_v',
  'egr_error_pct',
  'misfire_count',
] as const;

export type Column = (typeof COLUMNS)[number];

export const REQUIRED: readonly Column[] = ['time_s', 'rpm'];

export const LIMITS = { maxBytes: 200 * 1024, maxRows: 5000, minRows: 30 } as const;

export type Row = Partial<Record<Column, number>>;

export interface ObdLog {
  readonly dtcs: readonly string[];
  readonly rows: readonly Row[];
}

export type ParseErrorKind = 'too-large' | 'bad-format' | 'too-short';

export type ParseResult =
  | { readonly ok: true; readonly log: ObdLog }
  | { readonly ok: false; readonly error: { readonly kind: ParseErrorKind; readonly message: string } };

const DTC_LINE = /^#\s*dtc\s*:(.*)$/i;
/** Усі коди в рядку; приписки на кшталт «(pending)» далі не проходять. */
const DTC_CODE = /\b[PCBU][0-9A-F]{4}\b/gi;
const NUMBER = /^-?\d+(\.\d+)?$/;

const fail = (kind: ParseErrorKind, message: string): ParseResult => ({ ok: false, error: { kind, message } });

export function parseLog(text: string): ParseResult {
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > LIMITS.maxBytes) return fail('too-large', `файл ${bytes} байтів, межа ${LIMITS.maxBytes}`);

  const dtcs = new Set<string>();
  const data: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    if (line.startsWith('#')) {
      const rest = DTC_LINE.exec(line)?.[1];
      if (rest !== undefined) {
        const codes = rest.match(DTC_CODE);
        // мовчки загубити код не можна: водій вирішив би, що кодів немає
        if (!codes) return fail('bad-format', 'рядок "# dtc:" без жодного коду');
        for (const code of codes) dtcs.add(code.toUpperCase());
      }
      continue;
    }
    data.push(line);
  }

  const [header, ...body] = data;
  if (header === undefined) return fail('bad-format', 'немає рядка заголовка');
  const names = header.split(',').map((n) => n.trim());
  for (const required of REQUIRED) {
    if (!names.includes(required)) return fail('bad-format', `немає обовʼязкової колонки ${required}`);
  }
  if (body.length > LIMITS.maxRows) return fail('too-large', `рядків ${body.length}, межа ${LIMITS.maxRows}`);

  const rows: Row[] = [];
  for (const [i, line] of body.entries()) {
    const cells = line.split(',').map((c) => c.trim());
    if (cells.length !== names.length) return fail('bad-format', `рядок даних ${i + 1}: інша кількість клітинок`);
    const row: Row = {};
    for (const column of COLUMNS) {
      const at = names.indexOf(column);
      const cell = at < 0 ? '' : (cells[at] ?? '');
      if (cell === '') continue;
      if (!NUMBER.test(cell)) return fail('bad-format', `рядок даних ${i + 1}, колонка ${column}: не число`);
      row[column] = Number(cell);
    }
    rows.push(row);
  }

  if (rows.length < LIMITS.minRows) return fail('too-short', `рядків ${rows.length}, потрібно щонайменше ${LIMITS.minRows}`);
  return { ok: true, log: { dtcs: [...dtcs].sort(), rows } };
}
