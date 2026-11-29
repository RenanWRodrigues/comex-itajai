import { describe, expect, it } from 'vitest';
import type { DemurrageData } from '@/db/queries/demurrage';
import { containersRepo } from '@/db/repos/containers';
import { compute as ddCost } from '@/domain/kpis/dd_cost';
import { simulateFreeTime } from '@/domain/simulator';
import { addDaysLocal, todayLocal } from '@/domain/time';
import { apiRequest, seededApiDb } from '../_lib/testing';
import { GET } from './route';
import { GET as csvGET } from './alerts.csv/route';

const ctx = seededApiDb(400);
const get = async (q = '') => {
  const res = await GET(apiRequest(`/api/demurrage${q}`));
  return { status: res.status, body: (await res.json()) as DemurrageData & { error?: string } };
};

describe('/api/demurrage', () => {
  it('KPIs com os números do domínio, barras por segmento, alertas com embarque e faturas conferidas', async () => {
    const { status, body: d } = await get('?period=180');
    expect(status).toBe(200);
    const to = todayLocal();
    const from = addDaysLocal(to, -179);
    const rows = await containersRepo(ctx.db()).forPeriod({ from, to });
    expect(d.kpis.dd_cost).toBe(ddCost(rows, { from, to, today: new Date().toISOString() }).value);
    const sum = (k: 'demurrage' | 'detention' | 'total') => d.bars[k].cells.reduce((a, c) => a + c.usd_cents, 0);
    expect(sum('demurrage') + sum('detention')).toBeLessThanOrEqual(sum('total'));
    expect(d.bars.total.months).toHaveLength(6);
    expect(d.alerts.length).toBeGreaterThan(0);
    expect(d.alerts.some((a) => a.booking_ref)).toBe(true);
    expect(d.alerts.map((a) => a.remaining)).toEqual([...d.alerts.map((a) => a.remaining)].sort((x, y) => x - y));
    expect(d.invoices.length).toBeGreaterThan(0);
    for (const i of d.invoices) if (i.diff !== null) expect(i.divergent).toBe(Math.abs(i.diff) > 1);
    expect(d.invoices.some((i) => i.divergent)).toBe(true);
    // divergent first (the page lists the first 25)
    const firstOk = d.invoices.findIndex((i) => !i.divergent);
    expect(d.invoices.slice(firstOk).every((i) => !i.divergent)).toBe(true);
    expect(d.alerts.length).toBeLessThanOrEqual(20);
    expect(d.top_carrier?.share).toBeGreaterThan(0);
  });

  it('o simulador com o free time de cada contêiner reproduz o custo da página', async () => {
    const d = (await get('?period=90')).body;
    const base = simulateFreeTime(d.sim.containers, { carrier: null, freeDays: 0, from: d.period.from, to: d.period.to, today: d.now });
    expect(base.baseline_cents).toBe(Math.round((d.kpis.dd_cost ?? 0) * 100));
  });

  it('armador filtra KPIs, alertas e faturas, mas não os eixos das barras', async () => {
    const all = (await get()).body;
    const a = (await get('?carrier=A')).body;
    expect(a.alerts.every((x) => x.carrier_id === 'A')).toBe(true);
    expect(a.invoices.every((x) => x.carrier_id === 'A')).toBe(true);
    expect(a.bars.total).toEqual(all.bars.total);
  });

  it('CSV de alertas: anexo com nome do dia, cabeçalho em pt-BR, uma linha por contêiner em aberto', async () => {
    const res = await csvGET(apiRequest('/api/demurrage/alerts.csv'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename="alertas-free-time-\d{4}-\d{2}-\d{2}\.csv"$/);
    const bytes = new Uint8Array(await res.clone().arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM (text() strips it when decoding)
    const text = await res.text();
    const lines = text.trim().split(/\r\n/);
    expect(lines[0]).toBe('Contêiner;Embarque;Armador;Terminal;Segmento;Dias de free time restantes;Situação;Dias excedentes;Custo acumulado;Custo do próximo dia;Moeda');
    expect(lines.length - 1).toBe((await get()).body.alerts_total);
    expect((await csvGET(apiRequest('/api/demurrage/alerts.csv', null))).status).toBe(401);
    expect((await csvGET(apiRequest('/api/demurrage/alerts.csv?carrier=a%20b'))).status).toBe(400);
  });

  it('filtro inválido → 400', async () => {
    expect((await get('?period=7')).status).toBe(400);
    expect((await GET(apiRequest('/api/demurrage', null))).status).toBe(401);
  });
});
