/**
 * Довідник кодів. Описи — власні короткі формулювання, не копія стандарту SAE J2012.
 * `fault: null` — код відомий, але поза предметною областю системи.
 */
export const FAULTS = [
  'lean_mixture',
  'rich_mixture',
  'misfire',
  'o2_sensor',
  'maf_sensor',
  'catalyst',
  'egr_flow',
] as const;

export type Fault = (typeof FAULTS)[number];

export interface DtcInfo {
  readonly code: string;
  readonly description: string;
  readonly fault: Fault | null;
}

const entry = (code: string, description: string, fault: Fault | null): [string, DtcInfo] => [code, { code, description, fault }];

export const DTCS: ReadonlyMap<string, DtcInfo> = new Map([
  entry('P0101', 'Mass air flow sensor signal out of expected range', 'maf_sensor'),
  entry('P0102', 'Mass air flow sensor signal too low', 'maf_sensor'),
  entry('P0133', 'Upstream oxygen sensor responds too slowly', 'o2_sensor'),
  entry('P0134', 'Upstream oxygen sensor shows no activity', 'o2_sensor'),
  entry('P0171', 'Fuel mixture too lean', 'lean_mixture'),
  entry('P0172', 'Fuel mixture too rich', 'rich_mixture'),
  entry('P0300', 'Random or multiple cylinder misfire', 'misfire'),
  entry('P0301', 'Cylinder 1 misfire', 'misfire'),
  entry('P0302', 'Cylinder 2 misfire', 'misfire'),
  entry('P0303', 'Cylinder 3 misfire', 'misfire'),
  entry('P0304', 'Cylinder 4 misfire', 'misfire'),
  entry('P0401', 'Exhaust gas recirculation flow insufficient', 'egr_flow'),
  entry('P0402', 'Exhaust gas recirculation flow excessive', 'egr_flow'),
  entry('P0420', 'Catalytic converter efficiency below threshold', 'catalyst'),
  entry('P0700', 'Transmission control system fault', null),
]);
