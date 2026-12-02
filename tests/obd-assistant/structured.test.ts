import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { SYSTEM_PROMPT } from '../../src/obd-assistant/structured/prompt';
import { requiredUrgency, validateReport } from '../../src/obd-assistant/structured/report';
import { createTools } from '../../src/obd-assistant/structured/tools';
import { parseLog } from '../../src/obd-assistant/obd/parse';
import { summarize } from '../../src/obd-assistant/obd/summary';

const served = new Set(['egr#0001']);
const facts = { hasCodes: true, misfireInData: false };
const good = { status: 'diagnosed', faults: ['egr_flow'], urgency: 'soon', explanation: 'x', citations: ['egr#0001'] };
const check = (patch: object, f = facts) => validateReport(JSON.stringify({ ...good, ...patch }), served, f);

describe('звіт', () => {
  test('приймається, зокрема в блоці ```json і з id у дужках', () => {
    const r = validateReport('```json\n' + JSON.stringify({ ...good, citations: ['[egr#0001]'] }) + '\n```', served, facts);
    expect(r).toMatchObject({ ok: true, value: { citations: ['egr#0001'] } });
  });

  test.each([
    ['вигадана цитата', { citations: ['egr#9999'] }],
    ['без цитати', { citations: [] }],
    ['без терміновості', { urgency: null }],
    ['несправність поза переліком', { faults: ['flat_tyre'] }],
    ['відмова з несправностями', { status: 'refused', urgency: null, citations: [] }],
    ['зайве поле', { note: 'x' }],
  ])('відхиляється: %s', (_name, patch) => {
    expect(check(patch).ok).toBe(false);
  });

  test('не JSON відхиляється', () => {
    expect(validateReport('the car is fine', served, facts).ok).toBe(false);
  });
});

describe('регресія прогону 1', () => {
  test('в інструкції моделі немає прикладу ідентифікатора', () => {
    expect(SYSTEM_PROMPT).not.toMatch(/[a-z0-9-]+#\d{4}/i);
  });

  test('без жодного пошуку відхилення велить викликати search_docs', () => {
    const r = validateReport(JSON.stringify(good), new Set(), facts);
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.message).toContain('Call the search_docs tool');
  });
});

describe('правило терміновості (спец. 06)', () => {
  const misfire = { hasCodes: false, misfireInData: true };

  test('misfire + ok відхиляється з названою терміновістю', () => {
    const r = check({ faults: ['misfire'], urgency: 'ok' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('urgency must be "stop"');
  });

  test('пропуски в даних не дають сказати «їдьте далі», навіть якщо модель їх не назвала', () => {
    expect(check({ faults: [], urgency: 'ok' }, misfire).ok).toBe(false);
    expect(check({ faults: ['misfire'], urgency: 'stop' }, misfire).ok).toBe(true);
  });

  test('збережений код без несправності — soon, без коду — ok', () => {
    expect(check({ faults: [], urgency: 'soon' }).ok).toBe(true);
    expect(check({ faults: [], urgency: 'ok' }, { hasCodes: false, misfireInData: false }).ok).toBe(true);
    expect(check({ faults: [], urgency: 'stop' }).ok).toBe(false);
  });
});

describe('інструменти', () => {
  const tools = createTools({ summary: summarize({ dtcs: [], rows: [] }), search: async () => [], served: new Set() });
  const run = (name: string, input: unknown) => tools.find((t) => t.name === name)?.run(input);

  test('погані аргументи — результат з помилкою, а не виняток', async () => {
    expect(await run('lookup_dtc', { code: '../../etc' })).toMatchObject({ outcome: 'error' });
    expect(await run('read_log_summary', { path: '/etc/passwd' })).toMatchObject({ outcome: 'error' });
  });

  test('невідомий код — помилка, чужий — позначений', async () => {
    expect(await run('lookup_dtc', { code: 'P9999' })).toMatchObject({ outcome: 'error' });
    expect((await run('lookup_dtc', { code: 'P0700' }))?.content).toContain('OUTSIDE');
  });
});
