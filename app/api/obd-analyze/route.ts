import { AnalyzeRequest, type AnalyzeResponse } from '../../../src/obd-analyze';
import { isHosted } from '../../../src/obd-assistant/env';
import { createDocsSearch, createModel } from '../../../src/obd-assistant/runtime';
import { runAnalysis, SampleNotFound } from '../../../src/obd-assistant/service';

// Локальна qwen3:4b думає ≈ 80 с; хмарна Gemini — кілька секунд.
export const maxDuration = 300;

// Тіло ≤ межі логу (200 КБ) + запас на JSON-екранування й питання.
const MAX_BODY_BYTES = 400 * 1024;

const json = (body: AnalyzeResponse, status = 200): Response => Response.json(body, { status });

export async function POST(req: Request): Promise<Response> {
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json({ kind: 'error', message: 'Запит завеликий' }, 413);

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ kind: 'error', message: 'Тіло запиту — не JSON' }, 400);
  }
  const parsed = AnalyzeRequest.safeParse(raw);
  if (!parsed.success) {
    return json({ kind: 'error', message: parsed.error.issues.map((i) => i.message).join('; ') }, 400);
  }

  if (parsed.data.profile === 'local' && isHosted()) {
    return json({ kind: 'error', message: 'Локальна модель (Ollama) недоступна на хостингу: оберіть Gemini' }, 400);
  }

  try {
    const body = await runAnalysis(parsed.data, {
      createModel,
      createDocsSearch,
      hasCloudKey: () => Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY),
    });
    return json(body);
  } catch (error) {
    if (error instanceof SampleNotFound) return json({ kind: 'error', message: error.message }, 404);
    // Ключ не заданий, Ollama не запущена тощо: пояснення для користувача, а не стек.
    return json({ kind: 'error', message: error instanceof Error ? error.message : String(error) }, 502);
  }
}
