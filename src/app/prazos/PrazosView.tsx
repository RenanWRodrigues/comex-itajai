'use client';

import { useMemo, useState } from 'react';
import { BarList } from '@/components/charts/BarList';
import { Gantt } from '@/components/charts/Gantt';
import { StackedBar } from '@/components/charts/StackedBar';
import { StageBars } from '@/components/charts/StageBars';
import { Surface3D } from '@/components/charts3d/Surface3D';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Kpi } from '@/components/ui/Kpi';
import { Pill } from '@/components/ui/Pill';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { Table, type Column } from '@/components/ui/Table';
import tableStyles from '@/components/ui/Table.module.css';
import { EmptyState } from '@/components/ui/states';
import type { PrazosData } from '@/db/queries/prazos';
import { fmtDate, fmtDays, fmtDec, fmtPct } from '@/domain/format';
import { prazosQuery, type PrazosFilters } from '@/domain/pageFilters';
import { TOWER_PERIODS } from '@/domain/towerFilters';
import { PageStatusBanner } from '../_lib/PageStatus';
import { usePageData } from '../_lib/usePageData';
import styles from '../rotas/rotas.module.css';
import tower from '../tower.module.css';

const FLOWS = [
  { value: 'all', label: 'Todos' },
  { value: 'import', label: 'Importação' },
  { value: 'export', label: 'Exportação' },
] as const;
const PERIODS = TOWER_PERIODS.map((p) => ({ value: String(p) as `${typeof p}`, label: `${p} dias` }));
const FILTER_KEYS = ['flow', 'period', 'carrier', 'embarque'] as const;

export function PrazosView({ initial }: { initial: PrazosData }) {
  const { data, filters, status, change, retry } = usePageData<PrazosData, PrazosFilters>(initial, initial.filters, '/api/prazos', prazosQuery, FILTER_KEYS);
  // The selected shipment only changes the URL and the Gantt: no new request.
  const [booking, setBooking] = useState<string | null>(initial.filters.booking);
  const select = (b: string) => {
    setBooking(b);
    const q = new URLSearchParams(window.location.search);
    q.set('embarque', b);
    window.history.replaceState(null, '', `${window.location.pathname}?${q.toString()}`);
  };
  const k = data.kpis;
  const carrierName = (id: string | null) => (id ? (data.carriers.find((c) => c.id === id)?.name ?? id) : '—');

  const heaviest = [...data.stages].filter((s) => s.mean !== null).sort((a, b) => b.mean! - a.mean!)[0];
  const leadText = fmtDays(k.lead_time.value);
  const headline = k.lead_time.value === null ? 'Sem entregas no período' : `Lead time médio de ${leadText}${heaviest ? `; ${heaviest.label.toLowerCase()} é a etapa que mais pesa` : ''}`;
  const lede = `Do embarque na origem à entrega, últimos ${data.filters.period} dias${data.filters.flow === 'import' ? ', importação' : data.filters.flow === 'export' ? ', exportação' : ''}${data.filters.carrier ? `, ${carrierName(data.filters.carrier)}` : ''}. p90 do lead time: ${fmtDays(k.lead_time.p90)}.`;

  /* ---------- Surface: stage × week ---------- */
  const weekLabels = useMemo(() => data.weeks.map((w) => w.label), [data.weeks]);
  const surfaceGrid = useMemo(() => data.grid.map((row) => row.map((v) => v ?? 0)), [data.grid]);
  const hasGrid = data.grid.some((row) => row.some((v) => v !== null));
  type GridRow = { label: string; values: (number | null)[] };
  const gridRows: GridRow[] = data.stageLabels.map((label, j) => ({ label, values: data.grid[j] ?? [] }));
  const gridColumns: Column<GridRow>[] = [
    { key: 'label', header: 'Etapa' },
    ...data.weeks.map((w, i) => ({ key: w.from, header: w.label, numeric: true, render: (r: GridRow) => (r.values[i] == null ? '—' : fmtDec(r.values[i]!, 1)) })),
  ];

  /* ---------- Channels ---------- */
  const ch = data.channels;
  const channelSegments = [
    { key: 'verde', label: 'Verde', value: ch.verde.count, tone: 'good' as const },
    { key: 'amarelo', label: 'Amarelo', value: ch.amarelo.count, tone: 'warn' as const },
    { key: 'vermelho', label: 'Vermelho', value: ch.vermelho.count, tone: 'bad' as const },
    { key: 'cinza', label: 'Cinza', value: ch.cinza.count, tone: 'ref' as const },
  ];

  /* ---------- Slowest + Gantt ---------- */
  const chosen = data.slowest.find((s) => s.booking_ref === booking) ?? null;

  return (
    <DashboardShell
      section="Prazos e desembaraço"
      subtitle="Onde e quando o prazo incha, etapa por etapa"
      headline={headline}
      {...(k.lead_time.value !== null ? { highlight: leadText } : {})}
      lede={lede}
      {...(data.source ? { source: data.source } : {})}
      updated={`${fmtDate(data.period.from)} a ${fmtDate(data.period.to)}`}
      filters={
        <>
          <SegmentedControl label="Fluxo" options={FLOWS} value={filters.flow} onChange={(v) => change({ flow: v })} />
          <SegmentedControl label="Período" options={PERIODS} value={String(filters.period) as `${(typeof TOWER_PERIODS)[number]}`} onChange={(v) => change({ period: Number(v) as PrazosFilters['period'] })} />
          <Select label="Armador" options={[{ value: '', label: 'Todos' }, ...data.carriers.map((c) => ({ value: c.id, label: c.name }))]} value={filters.carrier ?? ''} onChange={(v) => change({ carrier: v || null })} />
        </>
      }
    >
      <PageStatusBanner status={status} onRetry={retry} />
      <div className={tower.body} aria-busy={status === 'loading'}>
        <section className={`${styles.kpis} ${styles.kpis5}`} aria-label="Indicadores">
          <Kpi id="lead_time" label="Lead time" value={leadText} note={`porta a porta · p90 ${fmtDays(k.lead_time.p90)}`} tone="ref" />
          <Kpi id="clearance_time" label="Desembaraço" value={fmtDays(k.clearance_time.value)} note={`registro → liberação · p90 ${fmtDays(k.clearance_time.p90)}`} tone="ref" />
          <Kpi id="green_share" label="Canal verde" value={fmtPct(k.green_share)} note={`de ${data.declarations} declarações`} tone="ref" />
          <Kpi id="red_days" label="Tempo no vermelho" value={fmtDays(k.red_days)} note="registro → liberação no canal vermelho" tone="ref" />
          <Kpi id="dwell_time" label="Permanência no terminal" value={fmtDays(k.dwell_time.value)} note={`descarga → saída · p90 ${fmtDays(k.dwell_time.p90)}`} tone="ref" />
        </section>

        <div className={`${tower.row} ${tower.r2}`}>
          <Card title="Onde o prazo incha" subtitle="Dias médios de cada etapa por semana (semana em que a etapa terminou)">
            {hasGrid ? (
              <Surface3D
                x={weekLabels}
                y={data.stageLabels}
                grid={surfaceGrid}
                label={`Superfície de dias médios por etapa e semana, de ${weekLabels[0] ?? ''} a ${weekLabels.at(-1) ?? ''}. Valores na tabela Etapas por semana.`}
                tip={(q) => ({ title: `${data.stageLabels[q.j] ?? ''} · semana de ${weekLabels[q.i] ?? ''}`, lines: [data.grid[q.j]?.[q.i] == null ? 'sem dados' : fmtDays(q.value)] })}
                height={400}
              />
            ) : (
              <EmptyState message="Sem etapas medidas nos filtros escolhidos." />
            )}
          </Card>
          <Card title="Etapas por semana" subtitle="Mesmos valores da superfície, em dias">
            <Table caption="Etapas por semana (dias médios)" captionHidden columns={gridColumns} rows={gridRows} rowKey={(r) => r.label} />
          </Card>
        </div>

        <div className={`${tower.row} ${tower.r3}`}>
          <Card title="Etapas do lead time" subtitle="Média e p90 (traço dourado) de cada etapa">
            <StageBars label="Etapas do lead time" stages={data.stages} />
          </Card>
          <Card title="Canais de parametrização" subtitle="Declarações registradas no período">
            <StackedBar label="Canais de parametrização" segments={channelSegments} />
          </Card>
          <Card title="Tempo por canal" subtitle="Registro → liberação, só declarações liberadas">
            <BarList
              label="Tempo médio de desembaraço por canal"
              sort={false}
              format={(v) => fmtDays(v)}
              items={channelSegments.map((s) => ({ key: s.key, label: s.label, value: ch[s.key as keyof typeof ch].clearance_days, tone: s.tone, note: `${ch[s.key as keyof typeof ch].clearance_n} liberadas` }))}
            />
          </Card>
        </div>

        <div className={`${tower.row} ${tower.r2}`}>
          <Card title="Os 20 maiores lead times" subtitle="Escolha um embarque para ver as etapas · etapa responsável = a que mais passou do p90">
            {data.slowest.length ? (
              <div className={tableStyles.scroll} role="region" aria-label="Maiores lead times" tabIndex={0}>
                <table className={tableStyles.table}>
                  <caption className="sr-only">Os 20 embarques com maior lead time e a etapa responsável</caption>
                  <thead>
                    <tr>
                      <th scope="col">Embarque</th>
                      <th scope="col">Armador</th>
                      <th scope="col" className={tableStyles.num}>
                        Lead time
                      </th>
                      <th scope="col">Etapa responsável</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.slowest.map((s) => (
                      <tr key={s.booking_ref} aria-selected={s.booking_ref === booking} className={s.booking_ref === booking ? styles.picked : undefined}>
                        <td data-label="Embarque">
                          <button type="button" className={styles.pick} aria-label={`Ver etapas do embarque ${s.booking_ref}`} onClick={() => select(s.booking_ref)}>
                            {s.booking_ref}
                          </button>
                        </td>
                        <td data-label="Armador">{carrierName(s.carrier)}</td>
                        <td data-label="Lead time" className={tableStyles.num}>
                          {fmtDays(s.lead_days)}
                        </td>
                        <td data-label="Etapa responsável">
                          {s.stage_label ? (
                            <>
                              {s.stage_label} · {fmtDays(s.stage_days)}{' '}
                              {s.over_p90 !== null && s.over_p90 > 0 ? <Pill tone="bad">{`+${fmtDec(s.over_p90, 1)} acima do p90`}</Pill> : <Pill tone="warn">dentro do p90</Pill>}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState message="Sem entregas nos filtros escolhidos." />
            )}
          </Card>
          <Card title={chosen ? `Embarque ${chosen.booking_ref}` : 'Linha do tempo do embarque'} subtitle={chosen ? `Lead time ${fmtDays(chosen.lead_days)} · rosa = etapa acima do p90 do período` : 'Escolha um embarque na tabela ao lado'}>
            {chosen ? (
              <Gantt label={`Etapas do embarque ${chosen.booking_ref}`} stages={chosen.stages} now={data.now} />
            ) : (
              <EmptyState message="Escolha um embarque na tabela dos maiores lead times para ver a linha do tempo, com a etapa que estourou em destaque." />
            )}
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}
