/**
 * Дві форми API для одного циклу. Без SDK: видно, що саме передається.
 *   Ollama  — власний /api/chat (приймає num_ctx, див. docs/decisions.md, D6)
 *   Gemini  — Chat Completions-сумісний ендпоінт
 * fetch передається параметром: тести не ходять у мережу.
 */
import { ProviderError, type Message, type Model, type ToolCall } from './loop';

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export const REQUEST_TIMEOUT_MS = 180_000;

async function postJson(url: string, body: unknown, headers: Record<string, string>, send: Fetch): Promise<unknown> {
  let res: Response;
  try {
    res = await send(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new ProviderError(`${url}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!res.ok) throw new ProviderError(`${url} → HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`, res.status === 429);
  return res.json();
}

const toolList = (tools: Parameters<Model>[2]) =>
  tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.jsonSchema } }));

// ---- Ollama ------------------------------------------------------------------------------

interface OllamaResponse {
  readonly message?: {
    readonly content?: string;
    readonly tool_calls?: readonly { readonly id?: string; readonly function: { readonly name: string; readonly arguments?: unknown } }[];
  };
  readonly prompt_eval_count?: number;
  readonly eval_count?: number;
}

function toOllama(m: Message): object {
  switch (m.role) {
    case 'user':
      return { role: 'user', content: m.text };
    case 'assistant':
      return { role: 'assistant', content: m.text, ...(m.calls.length ? { tool_calls: m.calls.map((c) => c.raw) } : {}) };
    case 'tool':
      return { role: 'tool', tool_name: m.call.name, content: m.result.outcome === 'ok' ? m.result.content : `ERROR: ${m.result.content}` };
  }
}

export function ollamaModel(o: { baseUrl: string; model: string; fetch?: Fetch }): Model {
  return async (system, messages, tools) => {
    const data = (await postJson(
      `${o.baseUrl}/api/chat`,
      {
        model: o.model,
        stream: false,
        think: true, // без цього qwen3 міркує просто в тексті відповіді (docs/decisions.md, D7)
        options: { temperature: 0, seed: 1, num_ctx: 8192, num_predict: 4096 },
        messages: [{ role: 'system', content: system }, ...messages.map(toOllama)],
        tools: toolList(tools),
      },
      {},
      o.fetch ?? fetch,
    )) as OllamaResponse;
    if (!data.message) throw new ProviderError('Ollama: відповідь без поля message');
    const calls: ToolCall[] = (data.message.tool_calls ?? []).map((c, i) => ({
      id: c.id ?? `call_${i}`,
      name: c.function.name,
      input: c.function.arguments ?? {},
      raw: c,
    }));
    return {
      text: data.message.content ?? '',
      calls,
      // кешовані токени Ollama не повідомляє
      usage: { inputTokens: data.prompt_eval_count ?? 0, cachedTokens: null, outputTokens: data.eval_count ?? 0 },
    };
  };
}

// ---- Chat Completions (Gemini) ------------------------------------------------------------

interface ChatResponse {
  readonly choices?: readonly {
    readonly message: {
      readonly content?: string | null;
      readonly tool_calls?: readonly { readonly id?: string; readonly function: { readonly name: string; readonly arguments: string } }[];
    };
  }[];
  readonly usage?: {
    readonly prompt_tokens?: number;
    readonly completion_tokens?: number;
    readonly total_tokens?: number;
    readonly prompt_tokens_details?: { readonly cached_tokens?: number };
  };
}

/** Аргументи тут — JSON-рядок. Зламаний лишаємо як є: його відхилить схема інструмента. */
function parseArguments(raw: string): unknown {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return raw;
  }
}

function toChat(m: Message): object {
  switch (m.role) {
    case 'user':
      return { role: 'user', content: m.text };
    case 'assistant':
      return m.calls.length
        ? { role: 'assistant', content: m.text || null, tool_calls: m.calls.map((c) => c.raw) }
        : { role: 'assistant', content: m.text };
    case 'tool':
      return { role: 'tool', tool_call_id: m.call.id, content: m.result.outcome === 'ok' ? m.result.content : `ERROR: ${m.result.content}` };
  }
}

export const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';

export function chatCompletionsModel(o: { url: string; model: string; apiKey: string; fetch?: Fetch }): Model {
  return async (system, messages, tools) => {
    const data = (await postJson(
      o.url,
      { model: o.model, temperature: 0, messages: [{ role: 'system', content: system }, ...messages.map(toChat)], tools: toolList(tools) },
      { authorization: `Bearer ${o.apiKey}` },
      o.fetch ?? fetch,
    )) as ChatResponse;
    const message = data.choices?.[0]?.message;
    if (!message) throw new ProviderError('Відповідь без choices[0].message');
    const calls: ToolCall[] = (message.tool_calls ?? []).map((c, i) => {
      const id = c.id ?? `call_${i}`;
      return { id, name: c.function.name, input: parseArguments(c.function.arguments), raw: { ...c, id } };
    });
    const input = data.usage?.prompt_tokens ?? 0;
    // роздуми тарифікуються як вихід, але в completion_tokens можуть не входити
    const output = data.usage?.total_tokens ? data.usage.total_tokens - input : (data.usage?.completion_tokens ?? 0);
    return {
      text: message.content ?? '',
      calls,
      usage: { inputTokens: input, cachedTokens: data.usage?.prompt_tokens_details?.cached_tokens ?? null, outputTokens: output },
    };
  };
}
