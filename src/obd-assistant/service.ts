/**
 * Запуск аналізу для сайту: запит → лог → analyze → відповідь за контрактом.
 * Залежності з мережею (модель, пошук) передаються ззовні: тест підміняє їх.
 */
import { existsSync, readFileSync } from 'node:fs';

import type { AnalyzeRequest, AnalyzeResponse } from '../obd-analyze';
import { analyze, BUDGET, type RunStats } from './analyze';
import type { Model } from './agent-loop/loop';
import type { Searcher } from './search';
import { SAMPLES_DIR, sourceOf } from './sources';
import { createTrace } from './trace';
import type { ModelSpec } from './models';

export type Profile = 'local' | 'cloud';

export interface Deps {
  createModel(profile: Profile): { model: Model; spec: ModelSpec };
  createDocsSearch(): Searcher;
  hasCloudKey(): boolean;
}

export const DEFAULT_QUESTION = 'Is my engine OK, and can I keep driving?';

export function pickProfile(request: AnalyzeRequest, deps: Pick<Deps, 'hasCloudKey'>): Profile {
  return request.profile ?? (deps.hasCloudKey() ? 'cloud' : 'local');
}

export class SampleNotFound extends Error {}

export function readSample(name: string): string {
  const path = `${SAMPLES_DIR}/${name}.csv`; // name уже перевірено схемою: [a-z0-9-]
  if (!existsSync(path)) throw new SampleNotFound(`Немає прикладу «${name}»`);
  return readFileSync(path, 'utf8');
}

export async function runAnalysis(request: AnalyzeRequest, deps: Deps): Promise<AnalyzeResponse> {
  const logText = request.sample !== undefined ? readSample(request.sample) : (request.log ?? '');
  const profile = pickProfile(request, deps);
  const { model, spec } = deps.createModel(profile);
  const trace = createTrace(null, 'web');
  const started = Date.now();

  const result = await analyze({
    logText,
    question: request.question?.trim() || DEFAULT_QUESTION,
    model,
    search: deps.createDocsSearch(),
    trace,
    maxSteps: BUDGET.maxSteps,
    tokenBudget: BUDGET.tokenBudget,
  });

  if (result.kind === 'rejected') return { kind: 'rejected', reason: result.reason, message: result.message };

  const stats = (s: RunStats) => ({
    model: spec.id,
    profile,
    steps: s.steps,
    inputTokens: s.usage.inputTokens,
    outputTokens: s.usage.outputTokens,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    tools: trace.events.flatMap((e) => (e.type === 'tool' ? [{ name: e.name, outcome: e.outcome, ms: e.ms }] : [])),
  });

  if (result.kind === 'stopped') {
    return { kind: 'stopped', stop: result.stop, message: result.message, quota: result.quota, stats: stats(result.stats) };
  }
  const { report } = result;
  return {
    kind: 'report',
    report: { ...report, citations: report.citations.map((id) => ({ id, ...sourceOf(id) })) },
    stats: stats(result.stats),
  };
}
