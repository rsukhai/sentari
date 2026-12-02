/** Схема звіту й перевірка відповіді моделі (docs/specs/04-structured-report.md). */
import { z } from 'zod';

import type { Validation } from '../agent-loop/loop';
import { FAULTS } from '../obd/dtc';

export const ReportSchema = z
  .object({
    status: z.enum(['diagnosed', 'refused']),
    faults: z.array(z.enum(FAULTS)).max(FAULTS.length),
    urgency: z.enum(['ok', 'soon', 'stop']).nullable(),
    explanation: z.string().min(1).max(1500),
    citations: z.array(z.string()).max(6),
  })
  .strict();

export type Report = z.infer<typeof ReportSchema>;

/** Дістає JSON із тексту: моделі часто обгортають його в ```json … ```. */
export function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end < start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

/** Те з логу, від чого залежить терміновість. */
export interface LogFacts {
  readonly hasCodes: boolean;
  /** Ознака пропусків запалювання вища за норму. */
  readonly misfireInData: boolean;
}

export function requiredUrgency(faults: readonly string[], facts: LogFacts): 'ok' | 'soon' | 'stop' {
  if (facts.misfireInData || faults.includes('misfire')) return 'stop';
  return faults.length > 0 || facts.hasCodes ? 'soon' : 'ok';
}

/** `served` — id фрагментів, які пошук справді видав у цьому прогоні. */
export function validateReport(text: string, served: ReadonlySet<string>, facts: LogFacts): Validation<Report> {
  const parsed = ReportSchema.safeParse(extractJson(text));
  if (!parsed.success) return { ok: false, message: z.prettifyError(parsed.error) };
  const r = parsed.data;
  // модель часто пише id у квадратних дужках, як у фрагментах
  const citations = r.citations.map((c) => c.replace(/^\[|\]$/g, ''));
  const problems: string[] = [];
  if (r.status === 'diagnosed' && served.size === 0) {
    return { ok: false, message: 'You have not called search_docs yet, so you have no fragment ids. Call the search_docs tool now, then answer.' };
  }
  if (r.status === 'diagnosed') {
    // правило безпеки перевіряє код, а не лише інструкція моделі
    const urgency = requiredUrgency(r.faults, facts);
    if (r.urgency !== urgency) {
      problems.push(`urgency must be "${urgency}": "stop" when there is a misfire, else "soon" when there is a fault or a stored code, else "ok"`);
    }
    if (citations.length === 0) problems.push('status "diagnosed" requires at least one citation: call search_docs and cite a fragment id');
    for (const id of citations) {
      if (!served.has(id)) problems.push(`citation "${id}" was never returned by search_docs`);
    }
  } else {
    if (r.faults.length > 0) problems.push('status "refused" requires empty faults');
    if (r.urgency !== null) problems.push('status "refused" requires urgency null');
    if (citations.length > 0) problems.push('status "refused" requires empty citations');
  }
  if (problems.length > 0) return { ok: false, message: problems.join('\n') };
  return { ok: true, value: { ...r, citations, faults: [...new Set(r.faults)].sort() } };
}
