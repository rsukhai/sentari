/**
 * Власний агентний цикл (docs/specs/03-agent-loop.md):
 * модель → виклики інструментів → результати → повтор.
 *
 * Причини зупинки названі: done, max-steps, token-budget, provider-error.
 * Форму API цикл не знає — її ховає адаптер (adapters.ts).
 */
import { addUsage, ZERO_USAGE, type Usage } from '../cost';
import type { Trace } from '../trace';

export interface ToolOutcome {
  readonly outcome: 'ok' | 'error';
  readonly content: string;
}

export interface AgentTool {
  readonly name: string;
  readonly description: string;
  readonly jsonSchema: Record<string, unknown>;
  run(input: unknown): Promise<ToolOutcome>;
}

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly input: unknown;
  /** Виклик у форматі провайдера: адаптер повертає його в історії без змін. */
  readonly raw?: unknown;
}

export type Message =
  | { readonly role: 'user'; readonly text: string }
  | { readonly role: 'assistant'; readonly text: string; readonly calls: readonly ToolCall[] }
  | { readonly role: 'tool'; readonly call: ToolCall; readonly result: ToolOutcome };

export interface ModelTurn {
  readonly text: string;
  readonly calls: readonly ToolCall[];
  readonly usage: Usage;
}

export type Model = (system: string, messages: readonly Message[], tools: readonly AgentTool[]) => Promise<ModelTurn>;

/** Помилка провайдера. `quota` — HTTP 429: ліміт безкоштовного рівня. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly quota = false,
  ) {
    super(message);
  }
}

export type Validation<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

export interface LoopOptions<T> {
  readonly model: Model;
  readonly tools: readonly AgentTool[];
  readonly system: string;
  readonly task: string;
  /** Перевірка фінальної відповіді. Не пройшла — текст помилки повертається моделі. */
  readonly validate: (text: string) => Validation<T>;
  readonly maxSteps: number;
  readonly tokenBudget: number;
  readonly trace: Trace;
}

interface Totals {
  readonly steps: number;
  readonly usage: Usage;
  /** Скільки разів фінальна відповідь не пройшла перевірку. */
  readonly invalidOutputs: number;
}

export type LoopResult<T> =
  | (Totals & { readonly stop: 'done'; readonly output: T })
  | (Totals & { readonly stop: 'max-steps' | 'token-budget' })
  | (Totals & { readonly stop: 'provider-error'; readonly message: string; readonly quota: boolean });

async function runTool(tools: readonly AgentTool[], call: ToolCall): Promise<ToolOutcome> {
  const tool = tools.find((t) => t.name === call.name);
  if (!tool) return { outcome: 'error', content: `Unknown tool: ${call.name}` };
  try {
    return await tool.run(call.input);
  } catch (error) {
    // збій інструмента — це результат для моделі, а не падіння циклу
    return { outcome: 'error', content: error instanceof Error ? error.message : String(error) };
  }
}

export async function runAgentLoop<T>(o: LoopOptions<T>): Promise<LoopResult<T>> {
  const messages: Message[] = [{ role: 'user', text: o.task }];
  let usage = ZERO_USAGE;
  let invalidOutputs = 0;
  const end = (stop: string, steps: number, message?: string): void =>
    o.trace.add({ type: 'end', stop, steps, ...(message === undefined ? {} : { message }) });

  for (let step = 1; step <= o.maxSteps; step++) {
    if (usage.inputTokens + usage.outputTokens >= o.tokenBudget) {
      end('token-budget', step - 1);
      return { stop: 'token-budget', steps: step - 1, usage, invalidOutputs };
    }

    const started = Date.now();
    let turn: ModelTurn;
    try {
      turn = await o.model(o.system, messages, o.tools);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const quota = error instanceof ProviderError && error.quota;
      end('provider-error', step - 1, message);
      return { stop: 'provider-error', steps: step - 1, usage, invalidOutputs, message, quota };
    }
    usage = addUsage(usage, turn.usage);
    o.trace.add({ type: 'model', step, ms: Date.now() - started, ...turn.usage, toolCalls: turn.calls.map((c) => c.name) });
    messages.push({ role: 'assistant', text: turn.text, calls: turn.calls });

    if (turn.calls.length === 0) {
      const checked = o.validate(turn.text);
      if (checked.ok) {
        end('done', step);
        return { stop: 'done', output: checked.value, steps: step, usage, invalidOutputs };
      }
      invalidOutputs += 1;
      o.trace.add({ type: 'invalid-output', step, message: checked.message });
      // не вимагаємо «лише JSON»: щоб виправитись, моделі може знадобитись інструмент
      messages.push({ role: 'user', text: `Your answer was rejected:\n${checked.message}` });
      continue;
    }

    for (const call of turn.calls) {
      const at = Date.now();
      const result = await runTool(o.tools, call);
      o.trace.add({ type: 'tool', step, ms: Date.now() - at, name: call.name, input: call.input, outcome: result.outcome });
      messages.push({ role: 'tool', call, result });
    }
  }
  end('max-steps', o.maxSteps);
  return { stop: 'max-steps', steps: o.maxSteps, usage, invalidOutputs };
}
