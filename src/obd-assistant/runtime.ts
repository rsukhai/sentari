/** Справжні залежності сценарію: модель за профілем і пошук по індексу. Тут є мережа й файли. */
import { existsSync } from 'node:fs';

import { chatCompletionsModel, GEMINI_URL, ollamaModel } from './agent-loop/adapters';
import type { Model } from './agent-loop/loop';
import { MODELS, ollamaBaseUrl, type ModelSpec } from './models';
import { createSearcher, type Searcher } from './search';
import { geminiEmbedder, ollamaEmbedder, type Embedder } from './search/embed';
import { loadIndex } from './search/store';

export type Profile = 'local' | 'cloud';

export type EmbedderKind = 'ollama' | 'gemini';

export const INDEX_PATHS: Record<EmbedderKind, string> = {
  ollama: 'data/obd-assistant/index.json',
  gemini: 'data/obd-assistant/index.gemini.json',
};

/** Хостинг (Vercel) не має Ollama: там пошук рахує Gemini. Явна змінна OBD_EMBEDDER має пріоритет. */
export function embedderKind(env: Readonly<Record<string, string | undefined>> = process.env): EmbedderKind {
  if (env.OBD_EMBEDDER === 'ollama' || env.OBD_EMBEDDER === 'gemini') return env.OBD_EMBEDDER;
  return env.VERCEL ? 'gemini' : 'ollama';
}

export function createModel(profile: Profile): { model: Model; spec: ModelSpec } {
  if (profile === 'local') {
    return { spec: MODELS.local, model: ollamaModel({ baseUrl: ollamaBaseUrl(), model: MODELS.local.id }) };
  }
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) throw new Error('Для --profile cloud задайте змінну GOOGLE_GENERATIVE_AI_API_KEY (див. README)');
  return { spec: MODELS.cloud, model: chatCompletionsModel({ url: GEMINI_URL, model: MODELS.cloud.id, apiKey }) };
}

export function createEmbedder(kind: EmbedderKind = embedderKind()): Embedder {
  if (kind === 'ollama') return ollamaEmbedder();
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) throw new Error('Для пошуку на хостингу задайте змінну GOOGLE_GENERATIVE_AI_API_KEY');
  return geminiEmbedder(apiKey);
}

let cachedSearch: { kind: EmbedderKind; search: Searcher } | undefined;

/** Індекс ≈ 3,6 МБ: у сервері читаємо один раз, а не на кожен запит. */
export function createDocsSearch(): Searcher {
  const kind = embedderKind();
  if (cachedSearch?.kind === kind) return cachedSearch.search;
  const path = INDEX_PATHS[kind];
  if (!existsSync(path)) {
    throw new Error(`Немає ${path}: індекс документів для ембедера «${kind}» не зібрано`);
  }
  const embedder = createEmbedder(kind);
  const search = createSearcher(loadIndex(path, embedder), embedder);
  cachedSearch = { kind, search };
  return search;
}
