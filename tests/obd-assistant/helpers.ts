/** Малий індекс із справжніх документів і підробного ембедера: без мережі. */
import { readFileSync } from 'node:fs';

import { chunkDocument, normalize, RULE } from '../../src/obd-assistant/search/chunk';
import { fakeEmbedder } from '../../src/obd-assistant/search/embed';
import type { IndexedChunk, IndexFile } from '../../src/obd-assistant/search/store';

export async function testIndex(docs: readonly string[] = ['egr', 'o2-sensor', 'spark-plug']): Promise<IndexFile> {
  const embedder = fakeEmbedder();
  const chunks: IndexedChunk[] = [];
  for (const id of docs) {
    const parts = chunkDocument(id, normalize(readFileSync(`data/obd-assistant/docs/${id}.md`, 'utf8')), RULE);
    const vectors = await embedder.embedDocuments(parts.map((p) => p.text));
    parts.forEach((p, i) => chunks.push({ ...p, vector: vectors[i] ?? [] }));
  }
  return { version: 1, builtAt: '', embedder: embedder.id, dimensions: embedder.dimensions, rule: RULE, normalization: '', documents: [], chunks };
}
