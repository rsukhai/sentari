import { beforeEach, describe, expect, test, vi } from 'vitest';

import { POST } from '../app/api/obd-analyze/route';
import { AnalyzeRequest, AnalyzeResponse } from '../src/obd-analyze';
import type { Message, Model } from '../src/obd-assistant/agent-loop/loop';
import { generateLog } from '../src/obd-assistant/obd/synth';
import { createSearcher } from '../src/obd-assistant/search';
import { fakeEmbedder } from '../src/obd-assistant/search/embed';
import { testIndex } from './obd-assistant/helpers';

const mocks = vi.hoisted(() => ({ model: undefined as unknown, search: undefined as unknown, searchError: '' }));

// Мережі немає: модель і пошук підміняються.
vi.mock('../src/obd-assistant/runtime', () => ({
  createModel: () => ({ model: mocks.model, spec: { id: 'fake-model', provider: 'ollama', inputPerMTok: 0, outputPerMTok: 0 } }),
  createDocsSearch: () => {
    if (mocks.searchError) throw new Error(mocks.searchError);
    return mocks.search;
  },
}));

const usage = { inputTokens: 100, cachedTokens: null, outputTokens: 20 };
const call = (name: string, input: object) => ({ text: '', calls: [{ id: name, name, input }], usage });
const lastTool = (messages: readonly Message[]) => {
  const m = messages.findLast((x) => x.role === 'tool');
  return m?.role === 'tool' ? m.result.content : '';
};

const scripted: Model = async (_system, messages) => {
  const results = messages.filter((m) => m.role === 'tool').length;
  if (results === 0) return call('read_log_summary', {});
  if (results === 1) return call('search_docs', { query: 'exhaust gas recirculation' });
  const id = /\[([a-z0-9-]+#\d{4})]/.exec(lastTool(messages))?.[1] ?? '';
  return {
    text: JSON.stringify({ status: 'diagnosed', faults: ['egr_flow'], urgency: 'soon', explanation: 'EGR flow is off.', citations: [id] }),
    calls: [],
    usage,
  };
};

const post = (body: unknown) =>
  POST(new Request('http://localhost/api/obd-analyze', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }));

beforeEach(async () => {
  mocks.model = scripted;
  mocks.searchError = '';
  mocks.search = createSearcher(await testIndex(), fakeEmbedder());
});

describe('POST /api/obd-analyze', () => {
  test('приклад із каталогу → звіт за схемою, з назвою й адресою джерела', async () => {
    const res = await post({ sample: 'dev-egr', profile: 'local' });
    expect(res.status).toBe(200);
    const body = AnalyzeResponse.parse(await res.json());
    expect(body.kind).toBe('report');
    if (body.kind !== 'report') return;
    expect(body.report).toMatchObject({ status: 'diagnosed', faults: ['egr_flow'], urgency: 'soon' });
    expect(body.report.citations[0]?.url).toMatch(/^https:\/\//);
    expect(body.stats.tools.map((t) => t.name)).toEqual(['read_log_summary', 'search_docs']);
  });

  test('власний лог теж іде в аналіз', async () => {
    const res = await post({ log: generateLog({ seed: 5, fault: 'egr_flow' }), question: 'Can I drive?' });
    expect(AnalyzeResponse.parse(await res.json()).kind).toBe('report');
  });

  test('замалий лог — відмова без виклику моделі', async () => {
    mocks.model = async () => {
      throw new Error('модель не мали викликати');
    };
    const res = await post({ log: 'time_s,rpm\n1,800\n2,800\n' });
    const body = AnalyzeResponse.parse(await res.json());
    expect(body.kind === 'report' ? body.report.status : body.kind).toBe('refused');
  });

  test('зламаний JSON, обидва джерела, жодного, задовге питання — 400', async () => {
    for (const body of ['{', { sample: 'dev-egr', log: 'x' }, {}, { sample: 'dev-egr', question: 'x'.repeat(501) }]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(AnalyzeResponse.parse(await res.json()).kind).toBe('error');
    }
  });

  test("ім'я прикладу не може вести за межі теки", async () => {
    for (const sample of ['../../package', '..%2Fpackage', 'DEV-EGR']) {
      expect((await post({ sample })).status).toBe(400);
    }
    expect((await post({ sample: 'no-such-sample' })).status).toBe(404);
  });

  test('провайдер упав — 502 з поясненням, а не необроблена помилка', async () => {
    mocks.searchError = 'Немає індексу документів: Ollama не відповідає';
    const res = await post({ sample: 'dev-egr' });
    expect(res.status).toBe(502);
    expect(AnalyzeResponse.parse(await res.json())).toMatchObject({ kind: 'error', message: expect.stringContaining('Ollama') });
  });
});

describe('на хостингу', () => {
  test('локальна модель недоступна — 400 із підказкою, а хмарна проходить', async () => {
    vi.stubEnv('VERCEL', '1');
    try {
      const local = await post({ sample: 'dev-egr', profile: 'local' });
      expect(local.status).toBe(400);
      expect(AnalyzeResponse.parse(await local.json())).toMatchObject({ kind: 'error', message: expect.stringContaining('Gemini') });
      expect((await post({ sample: 'dev-egr', profile: 'cloud' })).status).toBe(200);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('схема запиту', () => {
  test('рівно одне з sample/log', () => {
    expect(AnalyzeRequest.safeParse({ sample: 'a' }).success).toBe(true);
    expect(AnalyzeRequest.safeParse({ sample: 'a', log: 'b' }).success).toBe(false);
    expect(AnalyzeRequest.safeParse({}).success).toBe(false);
  });
});
