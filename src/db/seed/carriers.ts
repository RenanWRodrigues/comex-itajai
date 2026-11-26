/**
 * Generic carriers A–F (never real names: CLAUDE.md rule 6), from the prototype table ARM:
 * reliability (share of on-schedule voyages, simulation only), free time (days) and US$/day/TEU.
 * Contract bands: days 1–5 at the base rate, from day 6 at +25%.
 */
import type { TariffTier } from '@/domain/types';

export type CarrierSeed = {
  id: string;
  name: string;
  free_days_demurrage: number;
  free_days_detention: number;
  tariff_tiers_per_teu: TariffTier[];
  /** Simulation only: probability of an on-schedule voyage. */
  reliability: number;
  /** Simulation only: share of the bookings. */
  weight: number;
};

const tiers = (usdPerDay: number): TariffTier[] => [
  { from: 1, to: 5, rate_cents: usdPerDay * 100 },
  { from: 6, to: null, rate_cents: Math.round(usdPerDay * 125) },
];

export const CARRIERS: CarrierSeed[] = [
  { id: 'A', name: 'Armador A', reliability: 0.9, free_days_demurrage: 14, free_days_detention: 7, tariff_tiers_per_teu: tiers(115), weight: 22 },
  { id: 'B', name: 'Armador B', reliability: 0.82, free_days_demurrage: 10, free_days_detention: 7, tariff_tiers_per_teu: tiers(140), weight: 18 },
  { id: 'C', name: 'Armador C', reliability: 0.75, free_days_demurrage: 7, free_days_detention: 7, tariff_tiers_per_teu: tiers(160), weight: 14 },
  { id: 'D', name: 'Armador D', reliability: 0.88, free_days_demurrage: 12, free_days_detention: 7, tariff_tiers_per_teu: tiers(120), weight: 20 },
  { id: 'E', name: 'Armador E', reliability: 0.7, free_days_demurrage: 7, free_days_detention: 7, tariff_tiers_per_teu: tiers(150), weight: 10 },
  { id: 'F', name: 'Armador F', reliability: 0.85, free_days_demurrage: 10, free_days_detention: 7, tariff_tiers_per_teu: tiers(130), weight: 16 },
];

/** Bands of one container: per-TEU bands times its TEUs. */
export function containerTiers(perTeu: readonly TariffTier[], teus: number): TariffTier[] {
  return perTeu.map((t) => ({ ...t, rate_cents: t.rate_cents * teus }));
}
