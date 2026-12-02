/**
 * Індекс колекції data/obd-assistant/docs/ ембедером Gemini — для хостингу без Ollama.
 * Запуск (ключ задаєте ви, агент файли зі секретами не читає):
 *   npx tsx --env-file=<ваш файл оточення> scripts/build-obd-index.ts
 * Результат: data/obd-assistant/index.gemini.json — його треба закомітити.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createEmbedder, INDEX_PATHS } from '../src/obd-assistant/runtime';
import { chunkDocument, normalize, RULE } from '../src/obd-assistant/search/chunk';
import { round6, saveIndex, sha256, type IndexedChunk, type IndexFile } from '../src/obd-assistant/search/store';

const CORPUS = 'data/obd-assistant/docs';
const embedder = createEmbedder('gemini');
const documents: IndexFile['documents'] = [];
const chunks: IndexedChunk[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Безкоштовний рівень рахує кожен текст пачки як запит (≈100/хв): іду групами по 20 і роблю паузу. */
const GROUP = 20;
const PAUSE_MS = 15_000;

/** На 429 чекаю й повторюю. */
async function embedGroup(texts: readonly string[]): Promise<number[][]> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await embedder.embedDocuments(texts);
    } catch (error) {
      const quota = error instanceof Error && error.message.includes('HTTP 429');
      if (!quota || attempt === 8) throw error;
      console.log(`квота, чекаю 30 с (спроба ${attempt})`);
      await sleep(30_000);
    }
  }
}

async function embedWithRetry(texts: readonly string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += GROUP) {
    out.push(...(await embedGroup(texts.slice(i, i + GROUP))));
    await sleep(PAUSE_MS);
  }
  return out;
}

const started = Date.now();
for (const file of readdirSync(CORPUS).filter((f) => f.endsWith('.md')).sort()) {
  const docId = file.replace(/\.md$/, '');
  const text = normalize(readFileSync(join(CORPUS, file), 'utf8'));
  const parts = chunkDocument(docId, text, RULE);
  const vectors = await embedWithRetry(parts.map((p) => p.text));
  parts.forEach((part, i) => chunks.push({ ...part, vector: (vectors[i] ?? []).map(round6) }));
  documents.push({ id: docId, path: join(CORPUS, file), chars: text.length, sha256: sha256(text) });
  console.log(`${docId}: ${parts.length} фрагментів`);
}

saveIndex(INDEX_PATHS.gemini, {
  version: 1,
  builtAt: new Date().toISOString(),
  embedder: embedder.id,
  dimensions: embedder.dimensions,
  rule: RULE,
  normalization: 'BOM прибрано, CRLF→LF, пробіли в кінці рядків прибрано',
  documents,
  chunks,
});
console.log(`документів ${documents.length}, фрагментів ${chunks.length}, ${((Date.now() - started) / 1000).toFixed(1)} с → ${INDEX_PATHS.gemini}`);
