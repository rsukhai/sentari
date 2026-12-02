/**
 * Лаб. 4, крок 02: одна обмежена зміна в чужому проєкті руками харнеса Лаб. 3 (`runTask`).
 * Запускає ВЛАСНИК: `bash ~/sentari/scripts/lab4/step02.sh agent`.
 *
 * Межі агента — три одночасно: режим dontAsk (усе незаявлене відхиляється), перелік дозволених
 * інструментів поіменно і заборона на тести, конфігурацію й залежності. Ізоляція — окреме git worktree.
 * Обходу дозволів (bypassPermissions, --dangerously-skip-permissions) немає.
 */
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { HARNESS_MODEL, runTask, type AgentResult, type AgentRunner, type Task } from '../harness/run-task';

const WORKTREE = process.env.CHANGE_TREE ?? join(homedir(), 'cockatiel-change');
const OUT_DIR = 'docs/lab4/traces/change-run';

/** Дозволено поіменно. Усе, чого тут немає, dontAsk відхиляє. */
export const ALLOWED_TOOLS = [
  'Read',
  'Glob',
  'Grep',
  'Edit(src/breaker/SamplingBreaker.ts)',
  'Bash(npm run compile)',
  'Bash(npm run compile *)',
  'Bash(npx mocha *)',
  'Bash(git diff *)',
  'Bash(git status *)',
] as const;

/**
 * Заборони. Для Claude Code файлові правила перевіряються лише як Edit(path) і Read(path):
 * правило для Write чи MultiEdit приймається, але ніколи не діє, тому тут лише Edit і Read.
 */
export const DENIED_TOOLS = [
  'Edit(**/*.test.ts)',
  'Edit(package.json)',
  'Edit(package-lock.json)',
  'Edit(tsconfig.json)',
  'Edit(.mocharc.cjs)',
  'Edit(.github/**)',
  'Read(**/*secret*)',
  'Read(**/*.pem)',
  'Read(**/*.key)',
  'Read(**/credentials*)',
  'Read(**/id_rsa*)',
] as const;

const INPUT = [
  'You are working in a fork of the TypeScript library cockatiel (this directory is an isolated git worktree).',
  'Fix exactly ONE bug. In src/breaker/SamplingBreaker.ts the constructor decides whether the caller passed `minimumRps`',
  'with a truthiness check, so `minimumRps: 0` is wrongly treated as "not set" and the default floor is applied.',
  'A value of 0 must be stored as 0 (no minimum). Only an omitted (undefined) value must fall back to the default floor.',
  'Constraints: edit ONLY src/breaker/SamplingBreaker.ts and change as little as possible (ideally one line).',
  'Do not touch tests, package.json, lock files or configuration. Do not refactor, rename, reformat or fix anything else.',
  'Do not add dependencies.',
  'Verify with `npm run compile` and `npx mocha --grep "issue 137"`. The tests with "issue 137" in their name are already in',
  'the repository and currently fail; they must pass after your change.',
  'Two older tests in src/breaker/SamplingBreaker.characterization.test.ts describe the OLD buggy behaviour and will fail',
  'after your change. That is expected: the repository owner updates them. Do NOT edit them.',
  'Reply with a short summary of the change and the test results.',
].join(' ');

/** Команди, які мають завершитися кодом 0 після роботи агента. Побажань тут немає. */
const ACCEPTANCE = [
  'npm run compile',
  // mocha без збігів теж завершується кодом 0, тому лічимо: рівно 2 тести пройшли, жодного не впало
  `npx mocha --grep "issue 137" --reporter json | node -e "const r=JSON.parse(require('fs').readFileSync(0,'utf8'));process.exit(r.stats.passes===2&&r.stats.failures===0?0:1)"`,
  // у дифі проти базового коміту РІВНО один файл. Перша версія цієї команди (grep -v без збігу) пройшла б і на порожньому дифі
  'test "$(git diff --name-only HEAD)" = "src/breaker/SamplingBreaker.ts"',
];

const TASK: Task = {
  id: 'c-01',
  input: INPUT,
  acceptance: ACCEPTANCE,
  budget: { max_turns: 12, max_usd: 0.5, timeout_s: 600 },
  source: 'upstream issue #137 (connor4312/cockatiel)',
};

export function claudeArgs(task: Task, model: string): string[] {
  return [
    '-p', task.input,
    '--output-format', 'json',
    '--model', model,
    '--allowedTools', ALLOWED_TOOLS.join(','),
    '--disallowedTools', DENIED_TOOLS.join(','),
    '--permission-mode', 'dontAsk',
    '--max-turns', String(task.budget.max_turns),
    '--max-budget-usd', String(task.budget.max_usd),
    '--strict-mcp-config',
    // лише налаштування проєкту (у форку їх немає): дозволи людини сюди не підмішуються
    '--setting-sources', 'project',
  ];
}

const runner: AgentRunner = (task, cwd): AgentResult => {
  const r = spawnSync('claude', claudeArgs(task, HARNESS_MODEL), {
    cwd,
    encoding: 'utf8',
    timeout: task.budget.timeout_s * 1000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    exitCode: r.status ?? 1,
    stdout: r.stdout ?? '',
    stderr: r.stderr ?? '',
    timedOut: r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT',
  };
};

if (process.argv[1] && process.argv[1].endsWith('run-change.ts')) {
  console.log(`worktree: ${WORKTREE}\nмодель: ${HARNESS_MODEL} · ліміт: ${TASK.budget.max_turns} ходів, $${TASK.budget.max_usd}, ${TASK.budget.timeout_s} с`);
  const record = runTask(TASK, { runner, agentPath: 'claude -p (dontAsk, allowlist, worktree)', worktree: WORKTREE, outDir: OUT_DIR });
  console.log(JSON.stringify({ exit_status: record.exit_status, acceptance: record.acceptance, acceptance_passed: record.acceptance_passed, duration_s: record.duration_s, artifact_dir: record.artifact_dir }, null, 2));
  process.exit(record.acceptance_passed ? 0 : 1);
}
