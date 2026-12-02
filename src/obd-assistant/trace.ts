/** Траса прогону: подія на рядок JSONL. Пише лише програма. */
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type TraceEvent =
  | { readonly type: 'model'; readonly step: number; readonly ms: number; readonly inputTokens: number; readonly cachedTokens: number | null; readonly outputTokens: number; readonly toolCalls: readonly string[] }
  | { readonly type: 'tool'; readonly step: number; readonly ms: number; readonly name: string; readonly input: unknown; readonly outcome: 'ok' | 'error' }
  | { readonly type: 'invalid-output'; readonly step: number; readonly message: string }
  | { readonly type: 'end'; readonly stop: string; readonly steps: number; readonly message?: string };

export interface Trace {
  readonly events: readonly TraceEvent[];
  add(event: TraceEvent): void;
}

/** `file === null` — лише в памʼяті (тести). `runId` потрапляє в кожен рядок. */
export function createTrace(file: string | null, runId: string): Trace {
  const events: TraceEvent[] = [];
  if (file !== null) mkdirSync(dirname(file), { recursive: true });
  return {
    events,
    add(event) {
      events.push(event);
      if (file !== null) appendFileSync(file, `${JSON.stringify({ run: runId, ts: new Date().toISOString(), ...event })}\n`);
    },
  };
}
