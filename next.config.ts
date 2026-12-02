import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Порожня конфігурація за замовчуванням — навмисно.
  // Студенти додають сюди налаштування в міру потреби.

  // Демо курсової читає документи, приклади логів та індекс через fs за обчислюваним шляхом:
  // трасувальник Next їх не бачить, тож без цього на Vercel маршрут не знайде файлів.
  outputFileTracingIncludes: {
    '/api/obd-analyze': ['./data/obd-assistant/**/*'],
  },
};

export default nextConfig;
