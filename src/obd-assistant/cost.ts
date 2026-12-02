/** Облік токенів і вартості за прайсом src/models.ts. */
import type { ModelSpec } from './models';

export interface Usage {
  /** Повний вхід, включно з прочитаним із кешу. */
  readonly inputTokens: number;
  /** `null` — провайдер не повідомив. Це не те саме, що 0. */
  readonly cachedTokens: number | null;
  readonly outputTokens: number;
}

export const ZERO_USAGE: Usage = { inputTokens: 0, cachedTokens: null, outputTokens: 0 };

export function addUsage(a: Usage, b: Usage): Usage {
  const cached = a.cachedTokens === null && b.cachedTokens === null ? null : (a.cachedTokens ?? 0) + (b.cachedTokens ?? 0);
  return { inputTokens: a.inputTokens + b.inputTokens, cachedTokens: cached, outputTokens: a.outputTokens + b.outputTokens };
}

/** Оцінка згори: знижку за кеш не враховано. */
export function priceUsd(spec: ModelSpec, usage: Usage): number {
  return (usage.inputTokens / 1e6) * spec.inputPerMTok + (usage.outputTokens / 1e6) * spec.outputPerMTok;
}
