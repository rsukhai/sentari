/**
 * Реєстр моделей за ролями. Код звертається до `MODELS.local`, а не до рядка-ідентифікатора.
 *
 * Ціни й дати зняття звірено 2026-11-29 зі сторінками вендора:
 *   https://aistudio.google.com/docs/pricing
 *   https://aistudio.google.com/docs/deprecations   (gemini-3.5-flash-lite: дату зняття не оголошено)
 *   https://ollama.com/library
 */
export interface ModelSpec {
  readonly id: string;
  readonly provider: 'ollama' | 'google';
  /** USD за 1 000 000 токенів за прайсом; на безкоштовному рівні фактично $0. */
  readonly inputPerMTok: number;
  readonly outputPerMTok: number;
}

export const MODELS = {
  local: { id: process.env.OLLAMA_MODEL || 'qwen3:4b', provider: 'ollama', inputPerMTok: 0, outputPerMTok: 0 },
  cloud: { id: 'gemini-3.5-flash-lite', provider: 'google', inputPerMTok: 0.3, outputPerMTok: 2.5 },
  embed: { id: 'embeddinggemma-2:270m', provider: 'ollama', inputPerMTok: 0, outputPerMTok: 0 },
  /** Для хостингу без Ollama. Звірено 2026-12-02 зі сторінками вендора: безкоштовний рівень є, $0,20/1M токенів за прайсом, дату зняття не оголошено. */
  embedCloud: { id: 'gemini-embedding-2', provider: 'google', inputPerMTok: 0.2, outputPerMTok: 0 },
} as const satisfies Record<string, ModelSpec>;

export const ollamaBaseUrl = (): string => process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
