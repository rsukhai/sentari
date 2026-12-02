import { z } from 'zod';

import { FAULTS } from './obd-assistant/obd/dtc';
import { LIMITS } from './obd-assistant/obd/parse';
import { BUDGET } from './obd-assistant/analyze';

/** Контракт POST /api/obd-analyze: аналіз OBD-логу курсовою (Sentari OBD). Пишеться ДО обробника. */

export const AnalyzeRequest = z
  .object({
    /** Ім'я прикладу з data/obd-assistant/samples (без розширення). */
    sample: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
    /** Власний CSV-лог у форматі sentari-obd-log v1. */
    log: z.string().min(1).max(LIMITS.maxBytes).optional(),
    question: z.string().max(BUDGET.maxQuestionChars).optional(),
    /** `local` — Ollama, `cloud` — безкоштовний рівень Gemini. Не задано — cloud, якщо є ключ, інакше local. */
    profile: z.enum(['local', 'cloud']).optional(),
  })
  .refine((r) => (r.sample === undefined) !== (r.log === undefined), {
    message: 'Потрібне рівно одне з полів: sample або log',
  });

export type AnalyzeRequest = z.infer<typeof AnalyzeRequest>;

const Stats = z.object({
  model: z.string(),
  profile: z.enum(['local', 'cloud']),
  steps: z.number().int().nonnegative(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  seconds: z.number().nonnegative(),
  /** Що робив агент: виклики інструментів у порядку виконання. */
  tools: z.array(z.object({ name: z.string(), outcome: z.enum(['ok', 'error']), ms: z.number() })),
});

export const AnalyzeResponse = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('report'),
    report: z.object({
      status: z.enum(['diagnosed', 'refused']),
      faults: z.array(z.enum(FAULTS)),
      urgency: z.enum(['ok', 'soon', 'stop']).nullable(),
      explanation: z.string(),
      citations: z.array(z.object({ id: z.string(), title: z.string(), url: z.string().nullable() })),
    }),
    stats: Stats,
  }),
  /** Вхід не пройшов межі: модель не викликалась. */
  z.object({ kind: z.literal('rejected'), reason: z.string(), message: z.string() }),
  /** Цикл зупинено межею кроків/токенів або помилкою провайдера: звіту немає. */
  z.object({ kind: z.literal('stopped'), stop: z.string(), message: z.string(), quota: z.boolean(), stats: Stats }),
  /** Помилка запиту або середовища (немає ключа, не запущена Ollama). */
  z.object({ kind: z.literal('error'), message: z.string() }),
]);

export type AnalyzeResponse = z.infer<typeof AnalyzeResponse>;
