/** Базове рішення (README): лише коди → несправність. Параметри двигуна не читаються. */
import { DTCS, type Fault } from './dtc';

export interface BaselineAnswer {
  readonly status: 'diagnosed' | 'refused';
  readonly faults: readonly Fault[];
  readonly urgency: 'ok' | 'soon' | 'stop' | null;
}

const REFUSED: BaselineAnswer = { status: 'refused', faults: [], urgency: null };

export function baselineAnswer(dtcs: readonly string[]): BaselineAnswer {
  const faults = new Set<Fault>();
  for (const code of dtcs) {
    const fault = DTCS.get(code)?.fault;
    if (!fault) return REFUSED; // невідомий або чужий код
    faults.add(fault);
  }
  const urgency = faults.size === 0 ? 'ok' : faults.has('misfire') ? 'stop' : 'soon';
  return { status: 'diagnosed', faults: [...faults].sort(), urgency };
}
