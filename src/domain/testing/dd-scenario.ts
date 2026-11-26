/**
 * Small D&D scenario shared by the dd_* KPI tests (test-only). Today = 2026-11-30, free time 7 + 7,
 * tariff US$ 100/day unless stated. Hand-computed expectations are next to each container.
 */
import type { ContainerRow } from '../types';
import { container } from './builders';

export const TODAY = '2026-11-30T12:00:00-03:00';
export const OPTS = { from: '2026-11-01', to: '2026-11-30', today: TODAY } as const;

export const SCENARIO: ContainerRow[] = [
  // A: closed. Demurrage 01→10 = 10 used, 3 excess (US$ 300); detention 10→20 = 11 used, 4 excess (US$ 400).
  container({
    type: '40HC',
    discharged_at: '2026-11-01T08:00:00-03:00',
    gate_out_at: '2026-11-10T08:00:00-03:00',
    empty_returned_at: '2026-11-20T08:00:00-03:00',
  }),
  // B: closed, inside free time both ways. 20DC.
  container({
    type: '20DC',
    discharged_at: '2026-11-05T08:00:00-03:00',
    gate_out_at: '2026-11-07T08:00:00-03:00',
    empty_returned_at: '2026-11-09T08:00:00-03:00',
  }),
  // C: still in the terminal since 20/11 → 11 used until today, 4 excess provisional (US$ 400), remaining −4.
  container({ type: '40HC', discharged_at: '2026-11-20T08:00:00-03:00' }),
  // D: EUR contract, closed in October (outside November).
  container({
    type: '20DC',
    currency: 'EUR',
    discharged_at: '2026-10-01T08:00:00-03:00',
    gate_out_at: '2026-10-20T08:00:00-03:00',
    empty_returned_at: '2026-10-22T08:00:00-03:00',
  }),
  // E: not discharged yet.
  container({ type: '20DC' }),
];
