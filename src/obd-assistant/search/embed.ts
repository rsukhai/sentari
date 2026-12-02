/**
 * ЕМБЕДІНГИ: локальна Ollama і підробка для тестів.
 * Індексатор не знає, хто рахує вектори, — він знає лише цей інтерфейс.
 */

export interface Embedder {
  /** Те, що піде в заголовок індексу: 'ollama:embeddinggemma-2:270m'. */
  readonly id: string;
  readonly dimensions: number;
  embedDocuments(texts: readonly string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}

// ---------- Локальна Ollama ----------

import { MODELS, ollamaBaseUrl } from '../models';

export function ollamaEmbedder(model: string = MODELS.embed.id, dimensions = 768): Embedder {
  const base = ollamaBaseUrl();
  const call = async (input: readonly string[]): Promise<number[][]> => {
    const res = await fetch(`${base}/api/embed`, {
      method: 'POST',
      signal: AbortSignal.timeout(120_000),
      headers: { 'content-type': 'application/json' },
      // truncate типово true — задовгий вхід обрізався б МОВЧКИ. Нам потрібне падіння.
      body: JSON.stringify({ model, input, dimensions, truncate: false }),
    });
    if (!res.ok) throw new Error(`/api/embed ${res.status}: ${await res.text()}`);
    const data: unknown = await res.json();
    const vectors = (data as { embeddings?: unknown }).embeddings;
    if (!Array.isArray(vectors) || vectors.length !== input.length) {
      throw new Error(`/api/embed: очікував ${input.length} векторів, прийшло інше`);
    }
    for (const v of vectors as number[][]) {
      if (v.length !== dimensions) throw new Error(`/api/embed: розмірність ${v.length}, очікував ${dimensions}`);
    }
    return vectors as number[][];
  };
  return {
    id: `ollama:${model}`,
    dimensions,
    embedDocuments: call,
    embedQuery: async (text) => {
      const [v] = await call([text]);
      if (!v) throw new Error('/api/embed: порожня відповідь');
      return v;
    },
  };
}

// ---------- Хмарний Gemini (для хостингу без Ollama) ----------

const GEMINI_EMBED_URL = 'https://generativelanguage.googleapis.com/v1beta';
/** Не більше запитів у одному batchEmbedContents: з запасом під межу API. */
const GEMINI_BATCH = 50;

/**
 * gemini-embedding-2 не приймає task_type: призначення задається префіксом у тексті
 * (https://aistudio.google.com/docs/embeddings). Розмірність 768 нормалізується на боці API.
 */
export function geminiEmbedder(
  apiKey: string,
  opts: { model?: string; dimensions?: number; fetchImpl?: typeof fetch } = {},
): Embedder {
  const model = opts.model ?? MODELS.embedCloud.id;
  const dimensions = opts.dimensions ?? 768;
  const doFetch = opts.fetchImpl ?? fetch;
  const call = async (texts: readonly string[]): Promise<number[][]> => {
    const res = await doFetch(`${GEMINI_EMBED_URL}/models/${model}:batchEmbedContents`, {
      method: 'POST',
      signal: AbortSignal.timeout(60_000),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: `models/${model}`,
          content: { parts: [{ text }] },
          output_dimensionality: dimensions,
        })),
      }),
    });
    if (!res.ok) throw new Error(`Gemini embeddings HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data: unknown = await res.json();
    const vectors = (data as { embeddings?: { values?: unknown }[] }).embeddings;
    if (!Array.isArray(vectors) || vectors.length !== texts.length) {
      throw new Error(`Gemini embeddings: очікував ${texts.length} векторів, прийшло інше`);
    }
    return vectors.map((v) => {
      const values = v.values;
      if (!Array.isArray(values) || values.length !== dimensions || values.some((x) => typeof x !== 'number')) {
        throw new Error(`Gemini embeddings: вектор не довжини ${dimensions}`);
      }
      return values as number[];
    });
  };
  return {
    id: `gemini:${model}`,
    dimensions,
    embedDocuments: async (texts) => {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += GEMINI_BATCH) {
        out.push(...(await call(texts.slice(i, i + GEMINI_BATCH).map((t) => `title: none | text: ${t}`))));
      }
      return out;
    },
    embedQuery: async (text) => {
      const [v] = await call([`task: search result | query: ${text}`]);
      if (!v) throw new Error('Gemini embeddings: порожня відповідь');
      return v;
    },
  };
}

// ---------- Підробка для тестів: детерміновано, без мережі ----------

/**
 * Схожість тут — збіг слів, а не сенсу. Це НЕ модель: це спосіб перевірити
 * механіку індексу й пошуку в CI, де немає ні ключів, ні Ollama.
 */
export function fakeEmbedder(dimensions = 64): Embedder {
  const vector = (text: string): number[] => {
    const v = new Array<number>(dimensions).fill(0);
    for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
      let h = 2166136261; // FNV-1a: детермінований і однаковий на будь-якій машині
      for (let i = 0; i < word.length; i += 1) {
        h ^= word.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const slot = Math.abs(h) % dimensions;
      v[slot] = (v[slot] ?? 0) + 1;
    }
    const norm = Math.hypot(...v) || 1;
    return v.map((x) => x / norm);
  };
  return {
    id: `fake:fnv@${dimensions}`,
    dimensions,
    embedDocuments: async (texts) => texts.map(vector),
    embedQuery: async (text) => vector(text),
  };
}
