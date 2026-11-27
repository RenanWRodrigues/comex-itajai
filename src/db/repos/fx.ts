/**
 * Exchange rates (BCB PTAX). `ptaxOn(date)` returns the rate of that day or, on weekends/holidays, of the last
 * earlier day with a quote (prompt 09 builds domain/fx.ts on top of it).
 */
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import type { Currency, LocalDate } from '@/domain/types';
import type { Db } from '../client';
import { chunks } from '../filters';
import { fx_rates } from '../schema';

export type FxRate = { date: LocalDate; currency: Currency; buy: number; sell: number; source: string };

export function fxRepo(db: Db) {
  return {
    async ptaxOn(date: LocalDate, currency: Currency = 'USD'): Promise<FxRate | null> {
      const rows = await db
        .select()
        .from(fx_rates)
        .where(and(eq(fx_rates.currency, currency), lte(fx_rates.date, date)))
        .orderBy(desc(fx_rates.date))
        .limit(1);
      return rows[0] ?? null;
    },

    /** Latest date stored for a currency, or null. */
    async lastDate(currency: Currency): Promise<LocalDate | null> {
      const [r] = await db
        .select({ date: fx_rates.date })
        .from(fx_rates)
        .where(eq(fx_rates.currency, currency))
        .orderBy(desc(fx_rates.date))
        .limit(1);
      return r?.date ?? null;
    },

    /** Rates of a currency in [from, to], for domain/fx.ts (toBrl over many dates). */
    async between(currency: Currency, from: LocalDate, to: LocalDate): Promise<FxRate[]> {
      return db
        .select()
        .from(fx_rates)
        .where(and(eq(fx_rates.currency, currency), gte(fx_rates.date, from), lte(fx_rates.date, to)))
        .orderBy(fx_rates.date);
    },

    async upsert(rows: readonly FxRate[]): Promise<number> {
      let n = 0;
      for (const part of chunks(rows, 500)) {
        const out = await db
          .insert(fx_rates)
          .values([...part])
          .onConflictDoUpdate({
            target: [fx_rates.date, fx_rates.currency],
            set: { buy: sql`excluded.buy`, sell: sql`excluded.sell`, source: sql`excluded.source` },
          })
          .returning({ date: fx_rates.date });
        n += out.length;
      }
      return n;
    },
  };
}
