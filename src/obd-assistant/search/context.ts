/** Те, що бачить модель і користувач: фрагмент з id, за яким його можна знайти в документі. */
import type { IndexedChunk } from './store';

export function renderFragments(chunks: readonly Pick<IndexedChunk, 'id' | 'docId' | 'heading' | 'text'>[]): string {
  return chunks
    .map((c) => `[${c.id}] ${c.docId}${c.heading === '' ? '' : ` › ${c.heading}`}\n${c.text}`)
    .join('\n\n---\n\n');
}
