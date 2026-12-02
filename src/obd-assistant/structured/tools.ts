/**
 * Інструменти моделі. Усі лише читають. Жоден не приймає шляху: лог задає користувач,
 * тому модель не може попросити інший файл. Помилки повертаються результатом.
 */
import { z } from 'zod';

import type { AgentTool } from '../agent-loop/loop';
import { DTCS } from '../obd/dtc';
import type { Summary } from '../obd/summary';
import type { Searcher } from '../search';
import { renderFragments } from '../search/context';

export function defineTool<S extends z.ZodType>(
  name: string,
  description: string,
  schema: S,
  execute: (args: z.output<S>) => Promise<string>,
): AgentTool {
  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete jsonSchema.$schema;
  return {
    name,
    description,
    jsonSchema,
    async run(input) {
      const parsed = schema.safeParse(input);
      if (!parsed.success) return { outcome: 'error', content: `Invalid arguments:\n${z.prettifyError(parsed.error)}` };
      try {
        return { outcome: 'ok', content: await execute(parsed.data) };
      } catch (error) {
        return { outcome: 'error', content: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}

export interface ToolContext {
  readonly summary: Summary;
  readonly search: Searcher;
  /** Сюди пошук записує видані id — за ним перевіряються цитати. */
  readonly served: Set<string>;
}

export function createTools(ctx: ToolContext): readonly AgentTool[] {
  return [
    defineTool(
      'read_log_summary',
      'Read the car log: stored trouble codes and computed metrics, each with its normal range and status.',
      z.object({}).strict(),
      async () => JSON.stringify(ctx.summary),
    ),
    defineTool(
      'lookup_dtc',
      'Look up the meaning of one stored trouble code, for example P0171.',
      z.object({ code: z.string().regex(/^[PCBU][0-9A-F]{4}$/i, 'code looks like P0171') }).strict(),
      async ({ code }) => {
        const info = DTCS.get(code.toUpperCase());
        if (!info) throw new Error(`Code ${code} is not in the dictionary; it is outside the scope of this system.`);
        return JSON.stringify({
          code: info.code,
          description: info.description,
          scope: info.fault === null ? 'OUTSIDE the scope of this system' : info.fault,
        });
      },
    ),
    defineTool(
      'search_docs',
      'Search the reference documents. Use a short English query. Returns fragments with ids to cite.',
      z.object({ query: z.string().min(3).max(200) }).strict(),
      async ({ query }) => {
        const chunks = await ctx.search(query);
        for (const c of chunks) ctx.served.add(c.id);
        return renderFragments(chunks);
      },
    ),
  ];
}
