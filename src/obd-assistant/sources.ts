/** Звідки взято фрагмент: id `egr#0001` → назва й адреса джерела з шапки документа колекції. */
import { readFileSync } from 'node:fs';

export const DOCS_DIR = 'data/obd-assistant/docs';
export const SAMPLES_DIR = 'data/obd-assistant/samples';

const CHUNK_ID = /^([a-z0-9-]+)#\d{4}$/;

export interface SourceInfo {
  readonly title: string;
  readonly url: string | null;
}

export function sourceOf(chunkId: string): SourceInfo {
  const doc = CHUNK_ID.exec(chunkId)?.[1];
  if (doc === undefined) return { title: chunkId, url: null }; // не наш формат id — шлях до файлу не будуємо
  try {
    const head = readFileSync(`${DOCS_DIR}/${doc}.md`, 'utf8').slice(0, 600);
    return {
      title: /^title:\s*(.+)$/m.exec(head)?.[1]?.trim() ?? doc,
      url: /^source:\s*(\S+)/m.exec(head)?.[1] ?? null,
    };
  } catch {
    return { title: doc, url: null };
  }
}
