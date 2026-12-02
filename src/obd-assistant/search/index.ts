/** Вхід у компонент пошуку: індекс + ембедер → функція «запит → фрагменти». */
import type { Embedder } from './embed';
import { bm25From, hybridSearch } from './search';
import type { IndexedChunk, IndexFile } from './store';

export type Searcher = (query: string) => Promise<readonly IndexedChunk[]>;

export function createSearcher(index: IndexFile, embedder: Embedder, topK = 3): Searcher {
  const words = bm25From(index);
  return async (query) => (await hybridSearch(index, words, embedder, query, topK)).hits.map((h) => h.chunk);
}
