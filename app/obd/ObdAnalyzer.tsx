'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';

import type { AnalyzeResponse } from '../../src/obd-analyze';

const SAMPLES = [
  { id: 'q05', label: 'Check Engine горить, код P0300' },
  { id: 'dev-misfire', label: 'Пропуски запалювання' },
  { id: 'dev-lean', label: 'Бідна суміш' },
  { id: 'dev-egr', label: 'Клапан EGR' },
  { id: 'dev-healthy', label: 'Справний двигун' },
] as const;

const PROFILES = [
  { id: 'local', label: 'Ollama qwen3:4b (локально, ≈ 80 с)' },
  { id: 'cloud', label: 'Gemini (хмара, безкоштовний рівень, секунди)' },
] as const;

const MAX_LOG_BYTES = 200 * 1024;

const URGENCY = {
  ok: { text: 'OK — можна їхати далі', tone: 'ok' },
  soon: { text: 'СКОРО — відвідайте сервіс', tone: 'soon' },
  stop: { text: 'СТОП — не їдьте далі', tone: 'stop' },
} as const;

type Result = AnalyzeResponse | null;

export function ObdAnalyzer({ hosted = false }: { hosted?: boolean }) {
  const profiles = hosted ? PROFILES.filter((p) => p.id === 'cloud') : PROFILES;
  const [sample, setSample] = useState<string>(SAMPLES[0].id);
  const [upload, setUpload] = useState<{ name: string; text: string } | null>(null);
  const [question, setQuestion] = useState('Why is my check engine light on, and can I keep driving?');
  const [profile, setProfile] = useState<(typeof PROFILES)[number]['id']>(hosted ? 'cloud' : 'local');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<Result>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(timer);
  }, [busy]);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFormError(null);
    if (!file) return setUpload(null);
    if (file.size > MAX_LOG_BYTES) {
      setUpload(null);
      return setFormError(`Файл більший за ${MAX_LOG_BYTES / 1024} КБ`);
    }
    setUpload({ name: file.name, text: await file.text() });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setElapsed(0);
    setResult(null);
    setFormError(null);
    abort.current = new AbortController();
    try {
      const res = await fetch('/api/obd-analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: abort.current.signal,
        body: JSON.stringify({
          ...(upload ? { log: upload.text } : { sample }),
          question,
          profile,
        }),
      });
      setResult((await res.json()) as AnalyzeResponse);
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        setResult({ kind: 'error', message: 'Не вдалося зв’язатися з сервером' });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="obd-card" onSubmit={onSubmit}>
        <fieldset disabled={busy}>
          <label>
            Приклад логу
            <select value={sample} onChange={(e) => setSample(e.target.value)} disabled={upload !== null}>
              {SAMPLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            …або власний CSV (sentari-obd-log v1, до 200 КБ)
            <input type="file" accept=".csv,text/csv,text/plain" onChange={onFile} />
          </label>
          {upload && (
            <p className="obd-hint">
              Використовується файл «{upload.name}».{' '}
              <button type="button" onClick={() => setUpload(null)}>
                Скасувати
              </button>
            </p>
          )}
          <label>
            Питання водія (англійською, до 500 символів)
            <input type="text" maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} />
          </label>
          <label>
            Модель
            <select value={profile} onChange={(e) => setProfile(e.target.value as typeof profile)}>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        <div className="obd-actions">
          <button type="submit" disabled={busy}>
            {busy ? `Аналізую… ${elapsed} с` : 'Проаналізувати'}
          </button>
          {busy && (
            <button type="button" className="secondary" onClick={() => abort.current?.abort()}>
              Скасувати
            </button>
          )}
        </div>
        {formError && <p role="alert" className="obd-error">{formError}</p>}
      </form>

      <section aria-live="polite">{result && <ResultView result={result} />}</section>
    </>
  );
}

function ResultView({ result }: { result: NonNullable<Result> }) {
  if (result.kind === 'error') return <div className="obd-card obd-error" role="alert">Помилка: {result.message}</div>;
  if (result.kind === 'rejected') {
    return <div className="obd-card obd-error" role="alert">Лог відхилено ({result.reason}): {result.message}</div>;
  }
  if (result.kind === 'stopped') {
    return (
      <div className="obd-card obd-error" role="alert">
        Звіту немає: {result.message}
        {result.quota && ' Вичерпано квоту безкоштовного рівня — зачекайте хвилину або оберіть Ollama.'}
        <Stats stats={result.stats} />
      </div>
    );
  }
  const { report, stats } = result;
  const urgency = report.status === 'refused' || report.urgency === null ? null : URGENCY[report.urgency];
  return (
    <div className="obd-card">
      <p className={`obd-badge ${urgency?.tone ?? 'refused'}`}>{urgency?.text ?? 'ДІАГНОЗУ НЕМАЄ — даних недостатньо'}</p>
      {report.faults.length > 0 && (
        <p>
          Несправності: {report.faults.map((f) => (<code key={f} className="obd-fault">{f}</code>))}
        </p>
      )}
      <p className="obd-explanation">{report.explanation}</p>
      {report.citations.length > 0 && (
        <>
          <h2>Джерела</h2>
          <ul>
            {report.citations.map((c) => (
              <li key={c.id}>
                {c.url ? <a href={c.url} target="_blank" rel="noreferrer">{c.title}</a> : c.title} <code>{c.id}</code>
              </li>
            ))}
          </ul>
        </>
      )}
      <Stats stats={stats} />
    </div>
  );
}

function Stats({ stats }: { stats: Extract<AnalyzeResponse, { kind: 'report' }>['stats'] }) {
  return (
    <details className="obd-stats">
      <summary>
        {stats.model} · {stats.seconds} с · {stats.steps} кроків
      </summary>
      <p>
        Токени: {stats.inputTokens} на вході, {stats.outputTokens} на виході.
      </p>
      <ol>
        {stats.tools.map((t, i) => (
          <li key={i}>
            {t.name} — {t.outcome === 'ok' ? 'ok' : 'помилка'}, {t.ms} мс
          </li>
        ))}
      </ol>
    </details>
  );
}
