/** Ембедер Gemini без мережі: fetch підміняється. */
import { describe, expect, test } from 'vitest';

import { embedderKind } from '../../src/obd-assistant/runtime';
import { geminiEmbedder } from '../../src/obd-assistant/search/embed';

const vec = (n: number) => ({ values: new Array<number>(n).fill(0.1) });

function stub(respond: (body: { requests: { content: { parts: { text: string }[] }; output_dimensionality: number }[] }) => Response) {
  const calls: { url: string; key: string | null; body: Parameters<typeof respond>[0] }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Parameters<typeof respond>[0];
    calls.push({ url, key: new Headers(init.headers).get('x-goog-api-key'), body });
    return respond(body);
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const ok = (body: { requests: unknown[] }, dims = 768) => Response.json({ embeddings: body.requests.map(() => vec(dims)) });

describe('geminiEmbedder', () => {
  test('запит і документ мають різні префікси, ключ іде в заголовку, розмірність 768', async () => {
    const { calls, fetchImpl } = stub((b) => ok(b));
    const e = geminiEmbedder('k', { fetchImpl });
    expect(e.id).toBe('gemini:gemini-embedding-2');
    await e.embedQuery('why misfire');
    await e.embedDocuments(['text a']);
    expect(calls[0]).toMatchObject({ key: 'k' });
    expect(calls[0]?.url).toContain('gemini-embedding-2:batchEmbedContents');
    expect(calls[0]?.body.requests[0]).toMatchObject({ output_dimensionality: 768, content: { parts: [{ text: 'task: search result | query: why misfire' }] } });
    expect(calls[1]?.body.requests[0]?.content.parts[0]?.text).toBe('title: none | text: text a');
  });

  test('довгий список ділиться на пачки по 50', async () => {
    const { calls, fetchImpl } = stub((b) => ok(b));
    const out = await geminiEmbedder('k', { fetchImpl }).embedDocuments(Array.from({ length: 120 }, (_, i) => `t${i}`));
    expect(out).toHaveLength(120);
    expect(calls.map((c) => c.body.requests.length)).toEqual([50, 50, 20]);
  });

  test('помилка API, чужа кількість і чужа довжина векторів — виняток, а не мовчки', async () => {
    const bad = (r: () => Response) => geminiEmbedder('k', { fetchImpl: stub(r).fetchImpl }).embedQuery('q');
    await expect(bad(() => new Response('quota', { status: 429 }))).rejects.toThrow('HTTP 429');
    await expect(bad(() => Response.json({ embeddings: [] }))).rejects.toThrow('очікував 1');
    await expect(bad(() => Response.json({ embeddings: [vec(3)] }))).rejects.toThrow('768');
  });
});

describe('embedderKind', () => {
  test('на Vercel — gemini, локально — ollama, явна змінна головніша', () => {
    expect(embedderKind({})).toBe('ollama');
    expect(embedderKind({ VERCEL: '1' })).toBe('gemini');
    expect(embedderKind({ VERCEL: '1', OBD_EMBEDDER: 'ollama' })).toBe('ollama');
    expect(embedderKind({ OBD_EMBEDDER: 'gemini' })).toBe('gemini');
  });
});
