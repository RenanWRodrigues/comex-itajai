'use client';

import { useMemo } from 'react';
import { BarList } from '@/components/charts/BarList';
import { DataTable, type DataColumn } from '@/components/charts/DataTable';
import { Globe } from '@/components/charts3d/Globe';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Kpi } from '@/components/ui/Kpi';
import { Legend } from '@/components/ui/Legend';
import { Pill } from '@/components/ui/Pill';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { Table, type Column } from '@/components/ui/Table';
import controls from '@/components/ui/controls.module.css';
import { color, type Tone } from '@/components/ui/tokens';
import type { RotasData } from '@/db/queries/rotas';
import { fmtDate, fmtDays, fmtDec, fmtInt, fmtPct } from '@/domain/format';
import { meta as otdMeta } from '@/domain/kpis/otd';
import { kpiTone } from '@/domain/kpis/tone';
import { rotasQuery, type RotasFilters } from '@/domain/pageFilters';
import type { LateVessel } from '@/domain/routeViews';
import { TOWER_PERIODS } from '@/domain/towerFilters';
import type { GlobeBar, GlobeRoute } from '@/lib/lite3d';
import { PageStatusBanner } from '../_lib/PageStatus';
import { usePageData } from '../_lib/usePageData';
import tower from '../tower.module.css';
import styles from './rotas.module.css';

const FLOWS = [
  { value: 'all', label: 'Todos' },
  { value: 'import', label: 'Importação' },
  { value: 'export', label: 'Exportação' },
] as const;
const PERIODS = TOWER_PERIODS.map((p) => ({ value: String(p) as `${typeof p}`, label: `${p} dias` }));
const toneColor: Record<Tone, string> = { good: color.cy, warn: color.vi, bad: color.mg, ref: color.au };
/** Ports shown as matrix columns: the busiest ones (TEUs) — the full list is in the globe buttons. */
const MATRIX_PORTS = 8;
const dateTime = (iso: string) => `${fmtDate(iso)} ${new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}`;

export function RotasView({ initial }: { initial: RotasData }) {
  const { data, filters, status, change, retry } = usePageData<RotasData, RotasFilters>(initial, initial.filters, '/api/rotas', rotasQuery, ['flow', 'period', 'carrier', 'port']);
  const routes = data.routes.routes;
  const portName = useMemo(() => new Map(routes.map((r) => [r.port, r.name])), [routes]);
  const nameOf = (locode: string) => portName.get(locode) ?? locode;
  const carrierName = (id: string | null) => (id ? (data.carriers.find((c) => c.id === id)?.name ?? id) : '—');
  // `selected`: port of the numbers on screen (globe colors, matrix, labels). `picked`: port the user chose — the toggle
  // buttons follow it at once, like the other filters, so "limpar" or a second click never leaves a stale pressed button.
  const selected = data.filters.port;
  const picked = filters.port;
  const k = data.kpis;

  const worstCarrier = [...data.ranking].filter((r) => r.reliability !== null && r.calls >= 3).at(-1);
  const pct = fmtPct(k.schedule_reliability.value);
  const headline = k.schedule_reliability.value === null ? 'Sem chegadas de navios no período' : `Pontualidade dos armadores de ${pct}${selected ? ` em ${nameOf(selected)}` : ''}`;
  const lede = `Últimos ${data.filters.period} dias${data.filters.flow === 'import' ? ', importação' : data.filters.flow === 'export' ? ', exportação' : ''}${data.filters.carrier ? `, ${carrierName(data.filters.carrier)}` : ''}. ${
    worstCarrier ? `Menos pontual: ${carrierName(worstCarrier.carrier)}, com ${fmtPct(worstCarrier.reliability)} das escalas até 24 h após o ETA inicial.` : ''
  }`;

  /* ---------- Globe ---------- */
  const maxTeus = Math.max(1, ...routes.map((r) => r.teus));
  const globeRoutes = useMemo<GlobeRoute[]>(
    () =>
      routes.map((r) => ({
        path: r.path,
        color: selected && r.port !== selected ? color.dim : toneColor[r.otd_tone],
        width: 1 + (r.teus / maxTeus) * 2.5,
        h: 0.03,
        period: 2.5 + (r.contract_days ?? 30) / 12,
      })),
    [routes, maxTeus, selected],
  );
  const globeBars = useMemo<GlobeBar[]>(
    () =>
      routes.map((r) => ({
        id: r.port,
        c: r.coords,
        h: 0.06 + (r.teus / maxTeus) * 0.32,
        color: toneColor[r.otd_tone],
        label: r.name,
        tip: { title: r.name, lines: [`${fmtInt(r.teus)} TEUs · OTD ${fmtPct(r.otd, 0)}`, `Desvio de trânsito ${fmtDays(r.deviation_days)}`, 'Clique para filtrar a página'] },
      })),
    [routes, maxTeus],
  );
  const origin = useMemo(() => ({ c: data.routes.home.coords, label: 'Itajaí', tip: { title: 'Itajaí–Navegantes', lines: ['origem e destino das rotas'] } }), [data.routes.home.coords]);
  const globeLabel = `Todas as rotas a partir de Itajaí nos últimos ${data.filters.period} dias: ${routes.length} portos${selected ? `; filtrado por ${nameOf(selected)}` : ''}. Cada coluna é um porto; os botões "Filtrar por" abaixo fazem o mesmo que clicar nela.`;

  /* ---------- Carrier × route matrix ---------- */
  const matrixPorts = (selected ? [selected] : [...routes].sort((a, b) => b.teus - a.teus).slice(0, MATRIX_PORTS).map((r) => r.port));
  const matrixCarriers = [...new Set(data.matrix.map((m) => m.carrier))].sort();
  type MRow = { carrier: string };
  const matrixColumns: Column<MRow>[] = [
    { key: 'carrier', header: 'Armador', render: (r) => carrierName(r.carrier) },
    ...matrixPorts.map((p) => ({
      key: p,
      header: nameOf(p),
      numeric: true,
      render: (r: MRow) => {
        const cell = data.matrix.find((m) => m.carrier === r.carrier && m.port === p);
        return cell && cell.otd !== null ? <Pill tone={kpiTone(otdMeta, cell.otd)}>{`${fmtPct(cell.otd, 0)} · ${cell.n}`}</Pill> : '—';
      },
    })),
  ];

  /* ---------- Late vessels ---------- */
  const lateColumns: DataColumn<LateVessel>[] = [
    { key: 'vessel_voyage', header: 'Navio / booking', sortValue: (v) => v.vessel_voyage ?? v.booking_ref, render: (v) => v.vessel_voyage ?? (v.booking_ref ? `booking ${v.booking_ref}` : '—') },
    { key: 'carrier', header: 'Armador', render: (v) => carrierName(v.carrier) },
    { key: 'port', header: 'Porto', sortValue: (v) => nameOf(v.port), render: (v) => nameOf(v.port) },
    { key: 'eta_initial', header: 'ETA inicial', render: (v) => dateTime(v.eta_initial) },
    { key: 'ata', header: 'ATA', render: (v) => dateTime(v.ata) },
    { key: 'delay_hours', header: 'Atraso', numeric: true, render: (v) => <Pill tone={v.delay_hours > 72 ? 'bad' : 'warn'}>{fmtDays(v.delay_hours / 24)}</Pill> },
  ];

  /* ---------- Histogram ---------- */
  const binLabel = (b: { from: number; to: number }) => `${b.from > 0 ? '+' : ''}${fmtDec(b.from, 0)} a ${b.to > 0 ? '+' : ''}${fmtDec(b.to, 0)} dia(s)`;
  const binTone = (b: { from: number; to: number }): Tone => (b.to <= 0 ? 'good' : b.from >= 2 ? 'bad' : 'warn');

  return (
    <DashboardShell
      section="Rotas e armadores"
      subtitle="Pontualidade, trânsito real × contratado e rolagem"
      headline={headline}
      {...(k.schedule_reliability.value !== null ? { highlight: pct } : {})}
      lede={lede}
      {...(data.source ? { source: data.source } : {})}
      updated={`${fmtDate(data.period.from)} a ${fmtDate(data.period.to)}`}
      filters={
        <>
          <SegmentedControl label="Fluxo" options={FLOWS} value={filters.flow} onChange={(v) => change({ flow: v })} />
          <SegmentedControl label="Período" options={PERIODS} value={String(filters.period) as `${(typeof TOWER_PERIODS)[number]}`} onChange={(v) => change({ period: Number(v) as RotasFilters['period'] })} />
          <Select label="Armador" options={[{ value: '', label: 'Todos' }, ...data.carriers.map((c) => ({ value: c.id, label: c.name }))]} value={filters.carrier ?? ''} onChange={(v) => change({ carrier: v || null })} />
          {filters.port ? (
            <button type="button" className={controls.button} onClick={() => change({ port: null })}>
              Porto: {nameOf(filters.port)} · limpar
            </button>
          ) : null}
        </>
      }
    >
      <PageStatusBanner status={status} onRetry={retry} />
      <div className={tower.body} aria-busy={status === 'loading'}>
        <section className={styles.kpis} aria-label="Indicadores">
          <Kpi id="schedule_reliability" label="Pontualidade do armador" value={pct} note={`meta 85% · ${fmtInt(k.schedule_reliability.n)} escalas`} tone={k.schedule_reliability.tone} />
          <Kpi id="transit_deviation" label="Desvio médio de trânsito" value={fmtDays(k.transit_deviation.value)} note={`real − contratado · p90 ${fmtDays(k.transit_deviation.p90)}`} tone="ref" />
          <Kpi id="rollover_rate" label="Taxa de rolagem" value={fmtPct(k.rollover_rate.value)} note={`meta ≤ 5% · ${fmtInt(k.rollover_rate.n)} bookings`} tone={k.rollover_rate.tone} />
          <Kpi id="teus" label="Volume" value={`${fmtInt(k.volume.teus)} TEUs`} note={`${fmtInt(k.volume.shipments)} embarques`} tone="ref" />
        </section>

        <Card title="Todas as rotas" subtitle="Espessura = TEUs · cor = OTD da rota · clique numa coluna (ou num botão abaixo) para filtrar a página">
          <Legend
            items={[
              { label: 'OTD ≥ 95% (meta)', swatch: 'cy' },
              { label: '88–95%', swatch: 'vi' },
              { label: '< 88%', swatch: 'mg' },
            ]}
          />
          <Globe routes={globeRoutes} bars={globeBars} origin={origin} center={[-25, 5]} label={globeLabel} height={560} onBarClick={(b) => b.id && change({ port: b.id === picked ? null : b.id })} />
          <div className={styles.portButtons} role="group" aria-label="Filtrar por porto">
            {[...routes]
              .sort((a, b) => b.teus - a.teus)
              .map((r) => (
                <button key={r.port} type="button" className={controls.button} aria-pressed={r.port === picked} onClick={() => change({ port: r.port === picked ? null : r.port })}>
                  Filtrar por {r.name}
                </button>
              ))}
          </div>
        </Card>

        <div className={`${tower.row} ${styles.r2}`}>
          <Card title="Armador × rota" subtitle="OTD de cada armador em cada porto · número de entregas">
            <Table caption="OTD por armador e rota" captionHidden columns={matrixColumns} rows={matrixCarriers.map((carrier) => ({ carrier }))} rowKey={(r) => r.carrier} emptyMessage="Sem entregas nos filtros escolhidos." />
          </Card>
          <Card title="Ranking de armadores" subtitle="Pontualidade: chegada até 24 h após o ETA inicial">
            <BarList
              label="Ranking de armadores por pontualidade"
              domainMax={1}
              format={(v) => fmtPct(v)}
              items={data.ranking.map((r) => ({
                key: r.carrier,
                label: carrierName(r.carrier),
                value: r.reliability,
                tone: kpiTone({ unit: 'pct', better: 'higher', target: 0.85 }, r.reliability),
                note: `${fmtInt(r.calls)} escalas · ${fmtInt(r.teus)} TEUs`,
                valueNote: `OTD ${fmtPct(r.otd, 0)}`,
              }))}
              emptyMessage="Sem chegadas nos filtros escolhidos."
            />
          </Card>
        </div>

        <div className={`${tower.row} ${styles.r2}`}>
          <Card title="Desvio de trânsito" subtitle="Real − contratado, em dias · número de chegadas em cada faixa">
            <BarList
              label="Distribuição do desvio de trânsito"
              sort={false}
              format={(v) => fmtInt(v)}
              items={data.histogram.map((b) => ({ key: String(b.from), label: binLabel(b), value: b.count, tone: binTone(b) }))}
              emptyMessage="Sem chegadas com trânsito contratado nos filtros escolhidos."
            />
          </Card>
          <Card title="Navios atrasados" subtitle={`ATA mais de 24 h depois do ETA inicial · ${fmtInt(data.late_total)} escala(s)${data.late_total > data.late.length ? `, mostrando as ${data.late.length} mais atrasadas` : ''}`}>
            <DataTable caption="Navios atrasados" captionHidden columns={lateColumns} rows={data.late} rowKey={(v) => `${v.vessel_voyage ?? ''}|${v.eta_initial}|${v.port}`} initialSort={{ key: 'delay_hours', dir: 'desc' }} emptyMessage="Nenhum navio atrasado nos filtros escolhidos." />
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}
