/**
 * Наскрізний сценарій: файл → розбір → ознаки → агентний цикл з інструментами → звіт.
 * Межі входу перевіряються до першого виклику моделі.
 */
import { runAgentLoop, type Model } from './agent-loop/loop';
import type { Usage } from './cost';
import { LIMITS, parseLog, type ParseErrorKind } from './obd/parse';
import { summarize } from './obd/summary';
import type { Searcher } from './search';
import { SYSTEM_PROMPT } from './structured/prompt';
import { validateReport, type Report } from './structured/report';
import { createTools } from './structured/tools';
import type { Trace } from './trace';

export const BUDGET = { maxSteps: 8, tokenBudget: 30_000, maxQuestionChars: 500 } as const;

export interface RunStats {
  readonly steps: number;
  readonly usage: Usage;
  readonly invalidOutputs: number;
}

export type Analysis =
  | { readonly kind: 'report'; readonly report: Report; readonly stats: RunStats }
  | { readonly kind: 'rejected'; readonly reason: ParseErrorKind | 'question-too-long'; readonly message: string }
  | { readonly kind: 'stopped'; readonly stop: 'max-steps' | 'token-budget' | 'provider-error'; readonly message: string; readonly quota: boolean; readonly stats: RunStats };

export interface AnalyzeOptions {
  readonly logText: string;
  readonly question: string;
  readonly model: Model;
  readonly search: Searcher;
  readonly trace: Trace;
  readonly maxSteps?: number;
  readonly tokenBudget?: number;
}

const NO_STATS: RunStats = { steps: 0, usage: { inputTokens: 0, cachedTokens: null, outputTokens: 0 }, invalidOutputs: 0 };

export async function analyze(o: AnalyzeOptions): Promise<Analysis> {
  if (o.question.length > BUDGET.maxQuestionChars) {
    return { kind: 'rejected', reason: 'question-too-long', message: `питання довше за ${BUDGET.maxQuestionChars} символів` };
  }
  const parsed = parseLog(o.logText);
  if (!parsed.ok) {
    if (parsed.error.kind !== 'too-short') return { kind: 'rejected', reason: parsed.error.kind, message: parsed.error.message };
    // замало даних — відмова без виклику моделі
    return {
      kind: 'report',
      report: { status: 'refused', faults: [], urgency: null, explanation: `Not enough data in the log: at least ${LIMITS.minRows} rows are needed.`, citations: [] },
      stats: NO_STATS,
    };
  }

  const served = new Set<string>();
  const summary = summarize(parsed.log);
  const facts = {
    hasCodes: summary.dtcs.length > 0,
    misfireInData: summary.metrics.some((m) => m.name === 'misfires_new' && m.status === 'high'),
  };
  const result = await runAgentLoop<Report>({
    model: o.model,
    tools: createTools({ summary, search: o.search, served }),
    system: SYSTEM_PROMPT,
    task: `Driver's question: ${o.question}`,
    validate: (text) => validateReport(text, served, facts),
    maxSteps: o.maxSteps ?? BUDGET.maxSteps,
    tokenBudget: o.tokenBudget ?? BUDGET.tokenBudget,
    trace: o.trace,
  });
  const stats: RunStats = { steps: result.steps, usage: result.usage, invalidOutputs: result.invalidOutputs };
  if (result.stop === 'done') return { kind: 'report', report: result.output, stats };
  return {
    kind: 'stopped',
    stop: result.stop,
    message: result.stop === 'provider-error' ? result.message : `зупинено: ${result.stop}`,
    quota: result.stop === 'provider-error' && result.quota,
    stats,
  };
}
