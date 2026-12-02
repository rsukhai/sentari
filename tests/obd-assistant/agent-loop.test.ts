import { describe, expect, test } from 'vitest';

import { chatCompletionsModel, ollamaModel } from '../../src/obd-assistant/agent-loop/adapters';
import { runAgentLoop, type AgentTool, type LoopOptions, type Model } from '../../src/obd-assistant/agent-loop/loop';
import { addUsage, ZERO_USAGE } from '../../src/obd-assistant/cost';
import { createTrace } from '../../src/obd-assistant/trace';

const usage = { inputTokens: 100, cachedTokens: null, outputTokens: 10 };
const callForever: Model = async () => ({ text: '', calls: [{ id: '1', name: 'echo', input: {} }], usage });
const echo: AgentTool = { name: 'echo', description: '', jsonSchema: {}, run: async () => ({ outcome: 'ok', content: 'ok' }) };

const options = (patch: Partial<LoopOptions<string>>): LoopOptions<string> => ({
  model: callForever,
  tools: [echo],
  system: 's',
  task: 't',
  validate: (text) => (text === 'good' ? { ok: true, value: text } : { ok: false, message: 'not good' }),
  maxSteps: 4,
  tokenBudget: 10_000,
  trace: createTrace(null, 'test'),
  ...patch,
});

describe('зупинки', () => {
  test('модель, що вічно кличе інструмент, зупиняється на maxSteps', async () => {
    const r = await runAgentLoop(options({}));
    expect(r).toMatchObject({ stop: 'max-steps', steps: 4 });
  });

  test('бюджет токенів зупиняє до наступного виклику', async () => {
    let calls = 0;
    const model: Model = async (...a) => {
      calls += 1;
      return callForever(...a);
    };
    const trace = createTrace(null, 'test');
    const r = await runAgentLoop(options({ model, tokenBudget: 150, trace }));
    expect(r.stop).toBe('token-budget');
    expect(calls).toBe(2);
    expect(trace.events.at(-1)).toMatchObject({ type: 'end', stop: 'token-budget' });
  });

  test('HTTP 429 дає provider-error з позначкою квоти, а не виняток', async () => {
    const model = chatCompletionsModel({
      url: 'http://x',
      model: 'm',
      apiKey: 'k',
      fetch: async () => new Response('quota', { status: 429 }),
    });
    const r = await runAgentLoop(options({ model }));
    expect(r).toMatchObject({ stop: 'provider-error', quota: true });
  });

  test('виняток інструмента стає результатом, цикл триває', async () => {
    const broken: AgentTool = { ...echo, run: async () => { throw new Error('boom'); } };
    const trace = createTrace(null, 'test');
    const r = await runAgentLoop(options({ tools: [broken], maxSteps: 2, trace }));
    expect(r.stop).toBe('max-steps');
    expect(trace.events.filter((e) => e.type === 'tool')).toHaveLength(2);
    expect(trace.events.find((e) => e.type === 'tool')).toMatchObject({ outcome: 'error' });
  });

  test('відхилена відповідь повертається моделі, виправлена приймається', async () => {
    const model: Model = async (_s, messages) => ({
      text: messages.length > 1 ? 'good' : 'bad',
      calls: [],
      usage,
    });
    const r = await runAgentLoop(options({ model }));
    expect(r).toMatchObject({ stop: 'done', output: 'good', invalidOutputs: 1 });
  });
});

describe('облік токенів', () => {
  test('неповідомлений кеш лишається null, а не 0', async () => {
    const model = ollamaModel({
      baseUrl: 'http://x',
      model: 'm',
      fetch: async () => Response.json({ message: { content: 'good' }, prompt_eval_count: 5, eval_count: 2 }),
    });
    const r = await runAgentLoop(options({ model }));
    expect(r.usage).toEqual({ inputTokens: 5, cachedTokens: null, outputTokens: 2 });
    expect(addUsage(ZERO_USAGE, ZERO_USAGE).cachedTokens).toBeNull();
  });
});
