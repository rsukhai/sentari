/** Хмарний індекс (Vercel) має відповідати документам і локальному індексу: без мережі. */
import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { geminiEmbedder } from '../../src/obd-assistant/search/embed';
import { chunkDocument, normalize, RULE } from '../../src/obd-assistant/search/chunk';
import { checkIndex, sha256, type IndexFile } from '../../src/obd-assistant/search/store';

const load = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as IndexFile;
const cloud = load('data/obd-assistant/index.gemini.json');
const local = load('data/obd-assistant/index.json');

describe('index.gemini.json', () => {
  test('заголовок збігається з ембедером Gemini, вектори потрібної довжини', () => {
    expect(() => checkIndex(cloud, geminiEmbedder('k'))).not.toThrow();
    expect(cloud.chunks.every((c) => c.vector.length === 768 && c.vector.every(Number.isFinite))).toBe(true);
  });

  test('ті самі фрагменти, що в локальному індексі', () => {
    expect(cloud.chunks.map((c) => `${c.id}:${sha256(c.text)}`)).toEqual(local.chunks.map((c) => `${c.id}:${sha256(c.text)}`));
  });

  test('не застарів: хеші документів збігаються з файлами, фрагменти з поточним правилом', () => {
    for (const d of cloud.documents) {
      const text = normalize(readFileSync(d.path, 'utf8'));
      expect(sha256(text), d.id).toBe(d.sha256);
      expect(chunkDocument(d.id, text, RULE).length, d.id).toBe(cloud.chunks.filter((c) => c.id.startsWith(`${d.id}#`)).length);
    }
  });
});
