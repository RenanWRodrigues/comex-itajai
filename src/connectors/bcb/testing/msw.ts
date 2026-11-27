/**
 * Test double of the Banco Central APIs (MSW): Olinda answers every business day (Mon–Fri, except the listed
 * holidays) of the requested range with a deterministic rate; EUR comes with several bulletins per day, like the
 * real API. SGS answers series 1 likewise. `requests` keeps every URL for assertions.
 */
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { OLINDA_BASE_URL, SGS_BASE_URL } from '../client';

export const HOLIDAYS = new Set(['2026-11-20', '2026-11-02', '2026-01-01', '2025-12-25', '2025-01-01']);

function businessDays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    const iso = d.toISOString().slice(0, 10);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !HOLIDAYS.has(iso)) out.push(iso);
  }
  return out;
}

/** "'11-24-2026'" → "2026-11-24". */
const fromOlinda = (v: string | null) => {
  const [m, d, y] = (v ?? '').replace(/'/g, '').split('-');
  return `${y}-${m}-${d}`;
};

/** Deterministic selling rate for a day. */
export function rateFor(day: string, currency = 'USD'): number {
  const base = currency === 'EUR' ? 6.4 : 5.8;
  return Number((base + (Number(day.slice(8, 10)) % 7) / 100).toFixed(4));
}

export function mockBcb(opts: { failFirst?: number } = {}) {
  const requests: string[] = [];
  let failures = opts.failFirst ?? 0;
  const fail = () => (failures-- > 0 ? new HttpResponse('erro', { status: 500 }) : null);

  const server = setupServer(
    http.get(`${OLINDA_BASE_URL}/:fn`, ({ request }) => {
      requests.push(request.url);
      const f = fail();
      if (f) return f;
      const u = new URL(request.url);
      const currency = (u.searchParams.get('@moeda') ?? "'USD'").replace(/'/g, '');
      const days = businessDays(fromOlinda(u.searchParams.get('@dataInicial')), fromOlinda(u.searchParams.get('@dataFinalCotacao')));
      const value = days.flatMap((day) => {
        const sell = rateFor(day, currency);
        const close = { cotacaoCompra: sell - 0.0006, cotacaoVenda: sell, dataHoraCotacao: `${day} 13:06:23.798289` };
        if (currency === 'USD') return [close];
        return [
          { ...close, cotacaoVenda: sell + 0.05, dataHoraCotacao: `${day} 10:06:11.4`, tipoBoletim: 'Abertura' },
          { ...close, cotacaoVenda: sell + 0.01, dataHoraCotacao: `${day} 13:06:23.597046`, tipoBoletim: 'Intermediário' },
          { ...close, tipoBoletim: 'Fechamento' },
        ];
      });
      return HttpResponse.json({ '@odata.context': 'mock', value });
    }),
    http.get(`${SGS_BASE_URL}/:serie/dados`, ({ request }) => {
      requests.push(request.url);
      const f = fail();
      if (f) return f;
      const u = new URL(request.url);
      const iso = (v: string | null) => (v ?? '').split('/').reverse().join('-');
      const days = businessDays(iso(u.searchParams.get('dataInicial')), iso(u.searchParams.get('dataFinal')));
      return HttpResponse.json(days.map((d) => ({ data: d.split('-').reverse().join('/'), valor: String(rateFor(d)) })));
    }),
  );
  return Object.assign(server, { requests });
}
