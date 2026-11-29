/**
 * GET /api/demurrage/alerts.csv?carrier=<id> → every open import container by free days remaining, as a CSV
 * attachment "alertas-free-time-AAAA-MM-DD.csv" (pt-BR headers, `;`, decimal comma). Same session rule as the API;
 * a snapshot of today (no period).
 */
import { z } from 'zod';
import { freeTimeView } from '@/db/queries/views';
import { referenceRepo } from '@/db/repos/reference';
import { shipments } from '@/db/schema';
import { toCsv } from '@/domain/csv';
import { DEFAULT_RISK_THRESHOLD } from '@/domain/demurrage';
import { todayLocal } from '@/domain/time';
import { inArray } from 'drizzle-orm';
import { appNow } from '@/lib/clock';
import { getDb } from '@/db/app';
import { requireUser } from '../../_lib/auth';
import { ApiError, errorResponse, rateLimited } from '../../_lib/http';
import { parseParams } from '../../_lib/filters';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({ carrier: z.string().regex(/^[\w-]{1,40}$/, { error: 'Armador inválido.' }).optional() });

const SEGMENT: Record<string, string> = { demurrage: 'demurrage', detention: 'detention', combined: 'combinado' };
const situation = (r: number) => (r < 0 ? 'excedido' : r <= DEFAULT_RISK_THRESHOLD ? 'em risco' : 'no prazo');

export async function GET(req: Request): Promise<Response> {
  try {
    const user = await requireUser(req, getDb);
    if (!user) return errorResponse(401, 'Faça login para acessar os dados.');
    const limited = rateLimited(user);
    if (limited) return limited;
    const q = parseParams(schema, new URL(req.url).searchParams);
    const db = await getDb();
    const now = appNow();
    const [view, carriers] = await Promise.all([
      freeTimeView(db, q.carrier ? { carrier: q.carrier } : {}, { now, threshold: DEFAULT_RISK_THRESHOLD, limit: 100_000 }),
      referenceRepo(db).carriers(),
    ]);
    const ids = [...new Set(view.items.map((i) => i.shipment_id).filter((x): x is string => !!x))];
    const bookings = new Map(
      (ids.length ? await db.select({ id: shipments.id, booking: shipments.booking_ref }).from(shipments).where(inArray(shipments.id, ids)) : []).map((b) => [b.id, b.booking]),
    );
    const names = new Map(carriers.map((c) => [c.id, c.name]));
    const csv = toCsv(
      ['Contêiner', 'Embarque', 'Armador', 'Terminal', 'Segmento', 'Dias de free time restantes', 'Situação', 'Dias excedentes', 'Custo acumulado', 'Custo do próximo dia', 'Moeda'],
      view.items.map((i) => [
        i.container_no,
        i.shipment_id ? (bookings.get(i.shipment_id) ?? '') : '',
        i.carrier_id ? (names.get(i.carrier_id) ?? i.carrier_id) : '',
        i.terminal_id ?? '',
        SEGMENT[i.segment] ?? i.segment,
        i.remaining,
        situation(i.remaining),
        i.excess,
        i.cost_cents / 100,
        i.next_day_cents / 100,
        i.currency,
      ]),
    );
    return new Response(csv, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="alertas-free-time-${todayLocal(now)}.csv"`,
        'cache-control': 'private, no-store',
      },
    });
  } catch (e) {
    if (e instanceof ApiError) return errorResponse(e.status, e.message);
    return errorResponse(500, 'Erro interno ao gerar o CSV. Tente de novo em instantes.');
  }
}
