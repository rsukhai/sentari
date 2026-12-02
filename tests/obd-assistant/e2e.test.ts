/** Наскрізний сценарій з підробною моделлю й підробним ембедером: без мережі. */
import { describe, expect, test } from 'vitest';

import { analyze, type AnalyzeOptions } from '../../src/obd-assistant/analyze';
import type { Message, Model } from '../../src/obd-assistant/agent-loop/loop';
import { generateLog } from '../../src/obd-assistant/obd/synth';
import { createSearcher } from '../../src/obd-assistant/search';
import { fakeEmbedder } from '../../src/obd-assistant/search/embed';
import { createTrace } from '../../src/obd-assistant/trace';
import { testIndex } from './helpers';

const usage = { inputTokens: 100, cachedTokens: null, outputTokens: 20 };
const call = (name: string, input: object) => ({ text: '', calls: [{ id: name, name, input }], usage });
const lastTool = (messages: readonly Message[]) => {
  const m = messages.findLast((x) => x.role === 'tool');
  return m?.role === 'tool' ? m.result.content : '';
};

/** Грає модель: читає зведення, шукає, спершу вигадує цитату, потім виправляється. */
const scripted: Model = async (_system, messages) => {
  const toolResults = messages.filter((m) => m.role === 'tool').length;
  if (toolResults === 0) return call('read_log_summary', {});
  if (toolResults === 1) return call('search_docs', { query: 'exhaust gas recirculation' });
  const rejected = messages.at(-1)?.role === 'user';
  const id = /\[([a-z0-9-]+#\d{4})]/.exec(lastTool(messages))?.[1] ?? '';
  return {
    text: JSON.stringify({ status: 'diagnosed', faults: ['egr_flow'], urgency: 'soon', explanation: 'EGR flow is off.', citations: [rejected ? id : 'egr#9999'] }),
    calls: [],
    usage,
  };
};

const options = async (patch: Partial<AnalyzeOptions> = {}): Promise<AnalyzeOptions> => ({
  logText: generateLog({ seed: 5, fault: 'egr_flow' }),
  question: 'Is my engine OK?',
  model: scripted,
  search: createSearcher(await testIndex(), fakeEmbedder()),
  trace: createTrace(null, 'e2e'),
  ...patch,
});

const never: Model = async () => {
  throw new Error('модель не мали викликати');
};

describe('наскрізний сценарій', () => {
  test('лог → інструменти → пошук → звіт із виданою цитатою', async () => {
    const r = await analyze(await options());
    expect(r).toMatchObject({ kind: 'report', report: { faults: ['egr_flow'], urgency: 'soon' }, stats: { invalidOutputs: 1 } });
    if (r.kind === 'report') expect(r.report.citations[0]).toMatch(/^egr#/);
  });

  test('бюджет токенів зупиняє сценарій', async () => {
    expect(await analyze(await options({ tokenBudget: 100 }))).toMatchObject({ kind: 'stopped', stop: 'token-budget' });
  });

  test('завеликий лог і задовге питання відхиляються до виклику моделі', async () => {
    expect(await analyze(await options({ logText: 'x'.repeat(300_000), model: never }))).toMatchObject({ kind: 'rejected', reason: 'too-large' });
    expect(await analyze(await options({ question: 'x'.repeat(501), model: never }))).toMatchObject({ kind: 'rejected', reason: 'question-too-long' });
  });

  test('короткий лог — відмова без моделі', async () => {
    const r = await analyze(await options({ logText: generateLog({ seed: 5, rows: 5 }), model: never }));
    expect(r).toMatchObject({ kind: 'report', report: { status: 'refused' } });
  });
});
