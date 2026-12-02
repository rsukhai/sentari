import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { buildBm25, searchBm25 } from '../../src/obd-assistant/search/bm25';
import { chunkDocument, normalize } from '../../src/obd-assistant/search/chunk';
import { fakeEmbedder } from '../../src/obd-assistant/search/embed';
import { createSearcher } from '../../src/obd-assistant/search';
import { rrf } from '../../src/obd-assistant/search/rrf';
import { checkIndex, type IndexFile } from '../../src/obd-assistant/search/store';
import { testIndex } from './helpers';

describe('фрагментація', () => {
  test('text дорівнює зрізу нормалізованого документа для всієї колекції', () => {
    for (const file of readdirSync('data/obd-assistant/docs')) {
      const text = normalize(readFileSync(`data/obd-assistant/docs/${file}`, 'utf8'));
      for (const c of chunkDocument(file, text)) expect(text.slice(c.start, c.end)).toBe(c.text);
    }
  });
});

describe('пошук', () => {
  test('BM25 не повертає документів без жодного слова запиту', () => {
    const index = buildBm25([{ id: 'a', text: 'oxygen sensor' }, { id: 'b', text: 'spark plug' }]);
    expect(searchBm25(index, 'oxygen').map((r) => r.id)).toEqual(['a']);
  });

  test('RRF ставить вище те, що знайшли обидві гілки', () => {
    expect(rrf([['a', 'b'], ['b', 'c']])[0]?.id).toBe('b');
  });

  test('гібридний пошук без мережі повертає не більше трьох фрагментів', async () => {
    const search = createSearcher(await testIndex(), fakeEmbedder());
    const hits = await search('exhaust gas recirculation valve');
    expect(hits).toHaveLength(3);
    expect(hits[0]?.docId).toBe('egr');
  });

  test('індекс чужого ембедера не приймається', async () => {
    const index: IndexFile = await testIndex();
    expect(() => checkIndex({ ...index, embedder: 'other' }, fakeEmbedder())).toThrow(/ембедером/);
  });
});
