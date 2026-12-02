import type { Metadata } from 'next';

import { isHosted } from '../../src/obd-assistant/env';
import { ObdAnalyzer } from './ObdAnalyzer';

export const metadata: Metadata = {
  title: 'Sentari OBD — аналіз логу авто',
  description: 'Асистент читає OBD-II лог і пояснює водієві, що не так і чи можна їхати далі.',
};

// Залежить від середовища під час запиту, а не збірки.
export const dynamic = 'force-dynamic';

export default function ObdPage() {
  return (
    <main className="obd">
      <header>
        <p className="obd-eyebrow">Курсова робота · демо</p>
        <h1>Sentari OBD</h1>
        <p className="obd-lead">
          Оберіть приклад логу з OBD-II (або завантажте свій CSV) — агент прочитає параметри двигуна,
          знайде в документах підтвердження й скаже, наскільки це терміново.
        </p>
      </header>
      <ObdAnalyzer hosted={isHosted()} />
      <p className="obd-note">
        Лише навчальна демонстрація на синтетичних логах: не замінює діагностику на СТО і не гарантує
        безпеку руху.
      </p>
    </main>
  );
}
