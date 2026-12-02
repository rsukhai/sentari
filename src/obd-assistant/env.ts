/** Де працює сервер: на хостингу немає Ollama, тож локальна модель недоступна. */
export const isHosted = (env: Readonly<Record<string, string | undefined>> = process.env): boolean => Boolean(env.VERCEL);
