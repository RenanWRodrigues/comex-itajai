'use client';

import { useMemo } from 'react';
import { BarList } from '@/components/charts/BarList';
import { DonutLite } from '@/components/charts/DonutLite';
import { LineChart } from '@/components/charts/LineChart';
import { COUNTRY_CENTROIDS, ITAJAI, SANTOS } from '@/components/charts3d/countryCentroids';
import { Globe } from '@/components/charts3d/Globe';
import { Surface3D } from '@/components/charts3d/Surface3D';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Kpi } from '@/components/ui/Kpi';
import { Legend } from '@/components/ui/Legend';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { Table, type Column } from '@/components/ui/Table';
import tableStyles from '@/components/ui/Table.module.css';
import { color, type Tone } from '@/components/ui/tokens';
import { EmptyState } from '@/components/ui/states';
import type { BrasilData } from '@/db/queries/brasil';
import { fmtDate, fmtDec, fmtInt, fmtPct, fmtUsd } from '@/domain/format';
import { tradeHeadline, ytdText } from '@/domain/headline';
import { brasilQuery, RECORTES, type BrasilFilters, type Recorte } from '@/domain/pageFilters';
import type { Trend } from '@/domain/tradeViews';
import type { GlobeBar, GlobeRoute } from '@/lib/lite3d';
import { PageStatusBanner } from '../_lib/PageStatus';
import { usePageData } from '../_lib/usePageData';
import tower from '../tower.module.css';
import styles from './brasil.module.css';

const FLOWS = [
  { value: 'import', label: 'Importação' },
  { value: 'export', label: 'Exportação' },
] as const;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const FILTER_KEYS = ['flow', 'recorte', 'ano', 'mes', 'sh2'] as const;

const trendTone: Record<Trend, Tone> = { up: 'good', flat: 'warn', down: 'bad', new: 'ref' };
const trendColor: Record<Trend, string> = { up: color.cy, flat: color.vi, down: color.mg, new: color.au };
const signedPct = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : ''}${fmtPct(v)}`);
const mi = (usd: number) => fmtDec(usd / 1e6, 1);
/** HHI bands (US DOJ/FTC guidelines): below 1.500 low, up to 2.500 moderate, above that high concentration. */
const hhiBand = (v: number | null) => (v === null ? '—' : v < 1500 ? 'pouco concentrado' : v <= 2500 ? 'concentração moderada' : 'muito concentrado');

export function BrasilView({ initial }: { initial: BrasilData }) {
  const { data, filters, status, change, retry } = usePageData<BrasilData, BrasilFilters>(initial, initial.filters, '/api/brasil', brasilQuery, FILTER_KEYS);
  const rec = RECORTES.find((r) => r.value === data.filters.recorte)!;
  const name = (iso: string) => data.names[iso] ?? iso;
  const k = data.kpis;
  const periodText = ytdText(data.year, data.month);
  const prevText = ytdText(data.year - 1, data.month);
  const noun = data.filters.flow === 'import' ? 'importações' : 'exportações';
  const leader = data.partners[0] ? name(data.partners[0].iso3) : null;
  const h = tradeHeadline({ recorte: data.filters.recorte, flow: data.filters.flow, fob: k.fob, shareItajai: k.share_itajai, leader, periodText });
  const empty = data.latest === null;
  const lede = empty
    ? 'Ainda não há dados do Comex Stat neste banco: a ingestão (pnpm ingest --source=comexstat) não rodou ou a API do MDIC estava fora do ar.'
    : `${rec.label}, ${noun} de ${periodText} comparadas com ${prevText}${data.filters.sh2 ? `, capítulo SH2 ${data.filters.sh2}` : ''}. Fonte: Comex Stat (MDIC/Secex)${data.updated ? `, atualizado em ${fmtDate(data.updated)}` : ''}.`;

  /* ---------- KPIs ---------- */
  const yoyTrend: Trend = k.fob_yoy === null ? 'new' : k.fob_yoy > 0.05 ? 'up' : k.fob_yoy < -0.05 ? 'down' : 'flat';
  const kpis = [
    { id: 'fob', label: `FOB · ${periodText}`, value: fmtUsd(k.fob), note: empty ? 'sem dados' : `${fmtInt(k.countries)} países`, tone: 'ref' as Tone },
    { id: 'fob_yoy', label: 'Variação anual', value: signedPct(k.fob_yoy), note: empty ? 'sem dados' : `vs. ${prevText}: ${fmtUsd(k.previous)}`, tone: k.fob_yoy === null ? ('ref' as Tone) : trendTone[yoyTrend] },
    { id: 'share_itajai', label: 'Participação de Itajaí', value: fmtPct(k.share_itajai), note: `URF de Itajaí ÷ Brasil (${noun})`, tone: 'ref' as Tone },
    { id: 'price_per_kg', label: 'Preço médio', value: k.price_per_kg === null ? '—' : `US$ ${fmtDec(k.price_per_kg, 2)}/kg`, note: 'FOB ÷ peso', tone: 'ref' as Tone },
    { id: 'freight_share', label: 'Frete sobre FOB', value: fmtPct(k.freight_share), note: data.filters.flow === 'import' ? 'importação' : 'só na importação', tone: 'ref' as Tone },
    { id: 'hhi', label: 'Concentração (HHI)', value: k.hhi === null ? '—' : fmtInt(k.hhi), note: k.hhi === null ? 'sem dados' : hhiBand(k.hhi), tone: 'ref' as Tone },
  ];

  /* ---------- Globe ---------- */
  const origin = data.filters.recorte === 'brasil' ? SANTOS : ITAJAI;
  const onGlobe = data.partners.filter((p) => COUNTRY_CENTROIDS[p.iso3] && p.fob_usd > 0);
  const maxFob = Math.max(1, ...onGlobe.map((p) => p.fob_usd));
  const globeRoutes = useMemo<GlobeRoute[]>(
    () => onGlobe.map((p) => ({ path: [origin, COUNTRY_CENTROIDS[p.iso3]!], color: trendColor[p.trend], width: 1 + (p.fob_usd / maxFob) * 2.5, h: 0.08, period: 3 })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  );
  const globeBars = useMemo<GlobeBar[]>(
    () =>
      onGlobe.map((p) => ({
        id: p.iso3,
        c: COUNTRY_CENTROIDS[p.iso3]!,
        h: 0.05 + (p.fob_usd / maxFob) * 0.3,
        color: trendColor[p.trend],
        label: name(p.iso3),
        tip: { title: name(p.iso3), lines: [`${fmtUsd(p.fob_usd)} · ${fmtPct(p.share)} do total`, `Variação anual ${signedPct(p.yoy)}`] },
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  );
  const originMark = useMemo(
    () => ({ c: origin, label: data.filters.recorte === 'brasil' ? 'Santos' : 'Itajaí', tip: { title: data.filters.recorte === 'brasil' ? 'Brasil (arcos a partir de Santos)' : 'Itajaí', lines: [rec.label] } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.filters.recorte],
  );
  const globeLabel = data.partners.length
    ? `Parceiros comerciais ${rec.place} nas ${noun} de ${periodText}: ${data.partners
        .slice(0, 5)
        .map((p) => `${name(p.iso3)} ${fmtUsd(p.fob_usd)} (${signedPct(p.yoy)})`)
        .join(', ')}. Valores no ranking ao lado.`
    : `Parceiros comerciais ${rec.place} nas ${noun}: sem dados do Comex Stat para os filtros escolhidos.`;

  /* ---------- Surface ---------- */
  const monthLabels = data.months.map((ym) => MONTHS[Number(ym.slice(5, 7)) - 1]!);
  const surfaceGrid = useMemo(() => data.surface.grid.map((row) => row.map((v) => v / 1e6)), [data.surface.grid]);
  const surfaceRows = data.surface.countries.map((iso, j) => ({ name: name(iso), values: data.surface.grid[j] ?? [] }));
  const surfaceColumns: Column<(typeof surfaceRows)[number]>[] = [
    { key: 'name', header: 'País' },
    ...data.months.map((ym, i) => ({ key: ym, header: monthLabels[i]!, numeric: true, render: (r: (typeof surfaceRows)[number]) => mi(r.values[i] ?? 0) })),
  ];

  /* ---------- Donut (top 3 + others) ---------- */
  const slices = [
    ...data.partners.slice(0, 3).map((p, i) => ({ label: name(p.iso3), value: p.fob_usd, tone: (['good', 'warn', 'bad'] as const)[i]! })),
    { label: 'Outros', value: Math.max(0, (k.fob ?? 0) - data.partners.slice(0, 3).reduce((a, p) => a + p.fob_usd, 0)), tone: 'ref' as const },
  ];

  /* ---------- Series ---------- */
  const series = [
    { name: String(data.year), points: data.series.map((p) => [p.ym, p.fob_usd === null ? null : p.fob_usd / 1e6] as const) },
    { name: String(data.year - 1), points: data.series.map((p) => [p.ym, p.previous_usd === null ? null : p.previous_usd / 1e6] as const) },
  ];

  const splitLabel = data.split.by === 'sh4' ? 'Posição SH4' : 'País';

  return (
    <DashboardShell
      section="Comércio exterior · Brasil × SC × Itajaí"
      subtitle="Comex Stat (MDIC) por país, produto e porto"
      headline={h.title}
      {...(h.highlight ? { highlight: h.highlight } : {})}
      lede={lede}
      {...(empty ? {} : { source: 'live' as const })}
      updated={empty ? 'Sem dados ainda' : `Dados até ${MONTH_NAMES[Number(data.latest!.slice(5, 7)) - 1]}/${data.latest!.slice(0, 4)}`}
      filters={
        <>
          <SegmentedControl label="Fluxo" options={FLOWS} value={filters.flow} onChange={(v) => change({ flow: v })} />
          <Select label="Recorte" options={RECORTES.map((r) => ({ value: r.value, label: r.label }))} value={filters.recorte} onChange={(v) => change({ recorte: v as Recorte, sh2: null })} />
          {data.years.length ? (
            <Select label="Ano" options={data.years.map((y) => ({ value: String(y), label: String(y) }))} value={String(data.year)} onChange={(v) => change({ year: Number(v), month: null })} />
          ) : null}
          {data.latest ? (
            <Select
              label="Até o mês"
              options={Array.from({ length: data.year === Number(data.latest.slice(0, 4)) ? Number(data.latest.slice(5, 7)) : 12 }, (_, i) => ({ value: String(i + 1), label: MONTH_NAMES[i]! }))}
              value={String(data.month)}
              onChange={(v) => change({ month: Number(v) })}
            />
          ) : null}
          {data.sh2Options.length ? (
            <Select label="Capítulo SH2" options={[{ value: '', label: 'Todos' }, ...data.sh2Options.map((c) => ({ value: c, label: `SH2 ${c}` }))]} value={filters.sh2 ?? ''} onChange={(v) => change({ sh2: v || null })} />
          ) : null}
        </>
      }
    >
      <PageStatusBanner status={status} onRetry={retry} />
      <div className={tower.body} aria-busy={status === 'loading'}>
        <section className={styles.kpis} aria-label="Indicadores">
          {kpis.map((x) => (
            <Kpi key={x.id} id={x.id} label={x.label} value={x.value} note={x.note} tone={x.tone} />
          ))}
        </section>

        <div className={`${tower.row} ${tower.r1}`}>
          <Card title="Parceiros comerciais" subtitle={`Arcos a partir de ${data.filters.recorte === 'brasil' ? 'Santos' : 'Itajaí'} · altura = valor · cor = variação anual`}>
            <Legend
              items={[
                { label: 'Cresceu mais de 5%', swatch: 'cy' },
                { label: 'Estável (±5%)', swatch: 'vi' },
                { label: 'Caiu mais de 5%', swatch: 'mg' },
                { label: 'Sem comércio no ano anterior', swatch: 'au' },
              ]}
            />
            <Globe routes={globeRoutes} bars={globeBars} origin={originMark} center={[-20, 5]} label={globeLabel} />
          </Card>
          <Card title="Ranking de países" subtitle={`${noun[0]!.toUpperCase()}${noun.slice(1)} de ${periodText} · variação contra ${prevText}`}>
            <BarList
              label="Ranking de países"
              format={(v) => fmtUsd(v)}
              items={data.partners.map((p) => ({ key: p.iso3, label: name(p.iso3), value: p.fob_usd, tone: trendTone[p.trend], note: `${fmtPct(p.share)} do total`, valueNote: signedPct(p.yoy) }))}
              emptyMessage="Sem dados do Comex Stat para os filtros escolhidos."
            />
          </Card>
        </div>

        <div className={`${tower.row} ${tower.r2}`}>
          <Card title="Mês × país em 3D" subtitle={data.surface.countries.length ? `US$ milhões · os ${data.surface.countries.length} maiores parceiros de ${periodText}` : 'US$ milhões por mês e país'}>
            {data.surface.countries.length ? (
              <>
                <Surface3D
                  x={monthLabels}
                  y={data.surface.countries.map(name)}
                  grid={surfaceGrid}
                  label={`Superfície de ${noun} por mês e país, em US$ milhões, ${periodText}. Valores na tabela abaixo.`}
                  tip={(q) => ({ title: `${name(data.surface.countries[q.j] ?? '')} · ${monthLabels[q.i] ?? ''}`, lines: [`US$ ${fmtDec(q.value, 1)} mi`] })}
                  height={380}
                />
                <details className={tower.values}>
                  <summary>Valores em tabela (US$ milhões)</summary>
                  <Table caption={`${noun} por país e mês (US$ milhões)`} captionHidden columns={surfaceColumns} rows={surfaceRows} rowKey={(r) => r.name} />
                </details>
              </>
            ) : (
              <EmptyState message="Sem dados do Comex Stat para os filtros escolhidos." />
            )}
          </Card>
          <Card title="Série mensal" subtitle={`US$ milhões por mês · ${data.year} contra ${data.year - 1}`}>
            <LineChart label={`${noun} mensais, ${data.year} e ${data.year - 1}, em US$ milhões`} series={series} format={(v) => fmtDec(v, 0)} emptyMessage="Sem dados do Comex Stat para os filtros escolhidos." />
          </Card>
        </div>

        <div className={`${tower.row} ${styles.r4}`}>
          <Card title="Preço × volume" subtitle={`Variação contra ${prevText}, em US$ milhões: efeito volume (peso) + efeito preço (US$/kg) = variação total`}>
            {data.split.rows.length ? (
              <div className={tableStyles.scroll} role="region" aria-label="Decomposição preço × volume" tabIndex={0}>
                <table className={tableStyles.table}>
                  <caption className="sr-only">Decomposição preço × volume dos {data.split.rows.length} maiores grupos, em US$ milhões</caption>
                  <thead>
                    <tr>
                      <th scope="col">{splitLabel}</th>
                      <th scope="col" className={tableStyles.num}>
                        FOB {data.year}
                      </th>
                      <th scope="col" className={tableStyles.num}>
                        Variação
                      </th>
                      <th scope="col" className={tableStyles.num}>
                        Efeito volume
                      </th>
                      <th scope="col" className={tableStyles.num}>
                        Efeito preço
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.split.rows.map((r) => (
                      <tr key={r.key} data-split-row data-total={r.total / 1e6} data-volume={r.volume / 1e6} data-price={r.price / 1e6}>
                        <td data-label={splitLabel}>{data.split.by === 'sh4' ? `SH4 ${r.key}` : name(r.key)}</td>
                        <td data-label={`FOB ${data.year}`} className={tableStyles.num}>
                          {mi(r.fob_usd)}
                        </td>
                        <td data-label="Variação" className={tableStyles.num}>
                          {signedMi(r.total)}
                        </td>
                        <td data-label="Efeito volume" className={tableStyles.num}>
                          {signedMi(r.volume)}
                        </td>
                        <td data-label="Efeito preço" className={tableStyles.num}>
                          {signedMi(r.price)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState message={`Sem dados de ${prevText} e ${periodText} com peso para decompor nos filtros escolhidos.`} />
            )}
            <p className={tower.foot}>{data.split.by === 'sh4' ? 'Os 10 maiores SH4 do período.' : 'Os 10 maiores países do período (este recorte não tem detalhe por produto).'}</p>
          </Card>
          <Card title="Concentração" subtitle={k.hhi === null ? 'Participação dos 3 maiores parceiros' : `HHI ${fmtInt(k.hhi)} · ${hhiBand(k.hhi)} · 3 maiores parceiros`}>
            <DonutLite label={`Concentração por país das ${noun}`} slices={slices} format={(v) => fmtUsd(v)} centerLabel="maior" />
          </Card>
        </div>

        <details className={tower.defs}>
          <summary>Definições dos indicadores</summary>
          <dl>
            <dt>FOB</dt>
            <dd>Valor da mercadoria no porto de embarque, em dólares, como publicado pelo Comex Stat.</dd>
            <dt>Variação anual</dt>
            <dd>FOB do período ÷ FOB dos mesmos meses do ano anterior − 1.</dd>
            <dt>Participação de Itajaí</dt>
            <dd>FOB da URF de Itajaí ÷ FOB do Brasil por URF, no mesmo fluxo e período.</dd>
            <dt>Preço médio</dt>
            <dd>FOB ÷ peso líquido (US$/kg), média ponderada.</dd>
            <dt>Frete sobre FOB</dt>
            <dd>Frete ÷ FOB das linhas de importação que informam frete.</dd>
            <dt>HHI</dt>
            <dd>Soma dos quadrados das participações dos países (0 a 10.000). Abaixo de 1.500 é pouco concentrado; acima de 2.500, muito concentrado.</dd>
            <dt>Preço × volume</dt>
            <dd>Variação do valor = variação do peso × preço anterior + variação do preço × peso atual; as duas partes somam a variação.</dd>
          </dl>
        </details>
      </div>
    </DashboardShell>
  );
}

function signedMi(usd: number): string {
  const v = usd / 1e6;
  return `${v > 0 ? '+' : ''}${fmtDec(v, 1)}`;
}
