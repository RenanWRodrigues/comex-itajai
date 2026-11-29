'use client';

import { useId, useMemo, useState } from 'react';
import { DataTable, type DataColumn } from '@/components/charts/DataTable';
import { Bars3D } from '@/components/charts3d/Bars3D';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Kpi } from '@/components/ui/Kpi';
import { Pill } from '@/components/ui/Pill';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { Table, type Column } from '@/components/ui/Table';
import tableStyles from '@/components/ui/Table.module.css';
import controls from '@/components/ui/controls.module.css';
import type { Tone } from '@/components/ui/tokens';
import { EmptyState } from '@/components/ui/states';
import type { AlertRow, DemurrageData, InvoiceView } from '@/db/queries/demurrage';
import type { MatrixKind } from '@/domain/demurrageViews';
import { fmtBrl, fmtDate, fmtDays, fmtDec, fmtInt, fmtPct, fmtUsd } from '@/domain/format';
import { demurrageQuery, type DemurrageFilters } from '@/domain/pageFilters';
import { simulateFreeTime } from '@/domain/simulator';
import { TOWER_PERIODS } from '@/domain/towerFilters';
import type { BarCell } from '@/lib/lite3d';
import { PageStatusBanner } from '../_lib/PageStatus';
import { usePageData } from '../_lib/usePageData';
import styles from './demurrage.module.css';
import tower from '../tower.module.css';

const PERIODS = TOWER_PERIODS.map((p) => ({ value: String(p) as `${typeof p}`, label: `${p} dias` }));
const KINDS = [
  { value: 'demurrage', label: 'Demurrage' },
  { value: 'detention', label: 'Detention' },
  { value: 'total', label: 'Total' },
] as const;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;
const shortCarrier = (name: string) => name.replace(/^Armador /, 'Arm. ');
const money = (cents: number, currency: string) => (currency === 'BRL' ? fmtBrl(cents / 100) : currency === 'USD' ? fmtUsd(cents / 100) : `${currency} ${fmtDec(cents / 100, 2)}`);
const freeTimeText = (r: number) => (r < 0 ? `${-r} dia(s) excedido(s)` : r === 0 ? 'vence hoje' : `${r} dia(s)`);
const freeTimeTone = (r: number): Tone => (r < 0 ? 'bad' : r <= 3 ? 'warn' : 'good');
/** Invoices listed before "Mostrar todas" (divergent ones come first). */
const INVOICE_ROWS = 25;

const STATUS: Record<InvoiceView['status'], { label: string; tone: Tone }> = {
  aberta: { label: 'aberta', tone: 'warn' },
  paga: { label: 'paga', tone: 'good' },
  contestada: { label: 'contestada', tone: 'bad' },
};

export function DemurrageView({ initial }: { initial: DemurrageData }) {
  const { data, filters, status, change, retry } = usePageData<DemurrageData, DemurrageFilters>(initial, initial.filters, '/api/demurrage', demurrageQuery, ['period', 'carrier']);
  const [kind, setKind] = useState<MatrixKind>('total');
  const k = data.kpis;
  const carrierName = (id: string | null) => (id ? (data.carriers.find((c) => c.id === id)?.name ?? id) : '—');

  const money0 = fmtUsd(k.dd_cost);
  const headline =
    k.dd_cost === null
      ? `Sem custo de demurrage e detention em ${data.filters.period} dias`
      : `${money0} em demurrage em ${data.filters.period} dias${data.top_carrier && !data.filters.carrier ? `; ${carrierName(data.top_carrier.id)} concentra ${fmtPct(data.top_carrier.share, 0)}` : ''}`;
  const brl = k.dd_cost_brl;
  const brlNote = k.dd_cost === null ? 'sem custo no período' : brl.brl_cents === 0 && brl.missing_rate > 0 ? 'R$ — (sem PTAX)' : `≈ ${fmtBrl(brl.brl_cents / 100)}${brl.missing_rate ? ' (parcial)' : ''}`;

  /* ---------- 3D bars ---------- */
  const m = data.bars[kind];
  const carrierIds = data.carriers.map((c) => c.id);
  const xLabels = useMemo(() => data.carriers.map((c) => shortCarrier(c.name)), [data.carriers]);
  const yLabels = useMemo(() => m.months.map(monthLabel), [m.months]);
  const cells = useMemo<BarCell[]>(
    () => m.cells.flatMap((c) => (carrierIds.includes(c.carrier_id) && m.months.includes(c.ym) ? [{ i: carrierIds.indexOf(c.carrier_id), j: m.months.indexOf(c.ym), v: c.usd / 1000 }] : [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, carrierIds.join('|')],
  );
  // Same scale for the three views, so Demurrage vs Detention compare by height.
  const max = useMemo(() => Math.max(1, ...data.bars.total.cells.map((c) => c.usd / 1000)), [data.bars.total]);
  const barsTotal = m.cells.reduce((a, c) => a + c.usd_cents, 0) / 100;
  const kindLabel = KINDS.find((x) => x.value === kind)!.label;
  const matrixRows = data.carriers.map((c) => ({ name: c.name, values: m.months.map((ym) => m.cells.find((x) => x.carrier_id === c.id && x.ym === ym)?.usd ?? 0) }));
  const matrixColumns: Column<(typeof matrixRows)[number]>[] = [
    { key: 'name', header: 'Armador' },
    ...m.months.map((ym, j) => ({ key: ym, header: monthLabel(ym), numeric: true, render: (r: (typeof matrixRows)[number]) => fmtDec(r.values[j]! / 1000, 1) })),
  ];

  /* ---------- Alerts ---------- */
  const alertColumns: DataColumn<AlertRow>[] = [
    { key: 'container_no', header: 'Contêiner' },
    { key: 'booking_ref', header: 'Embarque', render: (a) => a.booking_ref ?? '—' },
    { key: 'carrier_id', header: 'Armador', sortValue: (a) => carrierName(a.carrier_id), render: (a) => carrierName(a.carrier_id) },
    { key: 'terminal_id', header: 'Terminal', render: (a) => (a.terminal_id ? `Terminal ${a.terminal_id.charAt(0)}${a.terminal_id.slice(1).toLowerCase()}` : '—') },
    { key: 'remaining', header: 'Free time', numeric: true, render: (a) => <Pill tone={freeTimeTone(a.remaining)}>{freeTimeText(a.remaining)}</Pill> },
    { key: 'next_day_cents', header: 'Custo/dia', numeric: true, render: (a) => money(a.next_day_cents, a.currency) },
  ];
  const downloadCsv = () => {
    const a = document.createElement('a');
    a.href = `/api/demurrage/alerts.csv${data.filters.carrier ? `?carrier=${encodeURIComponent(data.filters.carrier)}` : ''}`;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  /* ---------- Simulator ---------- */
  const firstCarrier = data.carriers[0];
  const [simCarrier, setSimCarrier] = useState(data.filters.carrier ?? firstCarrier?.id ?? '');
  const contract = data.carriers.find((c) => c.id === simCarrier);
  const [demDays, setDemDays] = useState(String(contract?.free_days_demurrage ?? 7));
  const [detDays, setDetDays] = useState(String(contract?.free_days_detention ?? 7));
  const pickCarrier = (id: string) => {
    setSimCarrier(id);
    const c = data.carriers.find((x) => x.id === id);
    if (c) {
      setDemDays(String(c.free_days_demurrage));
      setDetDays(String(c.free_days_detention));
    }
  };
  const valid = (v: string) => /^\d{1,2}$/.test(v) && Number(v) <= 60;
  const sim = useMemo(
    () =>
      simCarrier && valid(demDays) && valid(detDays)
        ? simulateFreeTime(data.sim.containers, { carrier: simCarrier, freeDays: Number(demDays), detentionDays: Number(detDays), from: data.period.from, to: data.period.to, today: data.now })
        : null,
    [data, simCarrier, demDays, detDays],
  );
  const [allInvoices, setAllInvoices] = useState(false);
  const invoiceRows = allInvoices ? data.invoices : data.invoices.slice(0, INVOICE_ROWS);
  const demId = useId();
  const detId = useId();

  return (
    <DashboardShell
      section="Demurrage e alertas"
      subtitle="Custo, causa e prevenção de demurrage e detention"
      headline={headline}
      {...(k.dd_cost !== null ? { highlight: money0 } : {})}
      lede={`Contêineres de importação, últimos ${data.filters.period} dias${data.filters.carrier ? `, ${carrierName(data.filters.carrier)}` : ''}. Valores calculados pelo free time e pelas tarifas de cada contêiner; faturas comparadas com o cálculo.`}
      {...(data.source ? { source: data.source } : {})}
      updated={`${fmtDate(data.period.from)} a ${fmtDate(data.period.to)}`}
      filters={
        <>
          <SegmentedControl label="Período" options={PERIODS} value={String(filters.period) as `${(typeof TOWER_PERIODS)[number]}`} onChange={(v) => change({ period: Number(v) as DemurrageFilters['period'] })} />
          <Select label="Armador" options={[{ value: '', label: 'Todos' }, ...data.carriers.map((c) => ({ value: c.id, label: c.name }))]} value={filters.carrier ?? ''} onChange={(v) => change({ carrier: v || null })} />
        </>
      }
    >
      <PageStatusBanner status={status} onRetry={retry} />
      <div className={tower.body} aria-busy={status === 'loading'}>
        <section className={styles.kpis} aria-label="Indicadores">
          <Kpi id="dd_cost" label="Custo D&D" value={k.dd_cost === null ? '—' : money0} note={brlNote} tone="ref" />
          <Kpi id="dd_days" label="Dias excedentes" value={fmtInt(k.dd_days)} note="além do free time" tone="ref" />
          <Kpi id="dd_incidence" label="Incidência" value={fmtPct(k.dd_incidence)} note="contêineres com excedente" tone="ref" />
          <Kpi id="dd_cost_per_teu" label="Custo por TEU" value={k.dd_cost_per_teu === null ? '—' : fmtUsd(k.dd_cost_per_teu)} note="US$ por TEU" tone="ref" />
          <Kpi id="free_time_usage" label="Uso do free time" value={fmtPct(k.free_time_usage)} note="dias usados ÷ free time" tone="ref" />
          <Kpi id="containers_at_risk" label="Em risco" value={fmtInt(k.containers_at_risk)} note={`free time ≤ 3 dias · ${fmtInt(k.open_containers)} em aberto`} tone={k.containers_at_risk ? 'bad' : 'good'} />
        </section>

        <div className={`${tower.row} ${tower.r2}`}>
          <Card
            title="Custo por armador e mês em 3D"
            subtitle={`US$ mil · ${yLabels[0] ?? ''} a ${yLabels.at(-1) ?? ''} · todos os armadores · mesma escala nas três vistas`}
            actions={<SegmentedControl label="Segmento" options={KINDS} value={kind} onChange={setKind} />}
          >
            <div data-testid="dd-bars" data-kind={kind} data-total={barsTotal}>
              <p className={styles.total}>
                {kindLabel}: <b>{fmtUsd(barsTotal)}</b> em {m.months.length} meses
                {kind !== 'total' ? ' · contêineres com free time combinado entram só no total' : ''}
              </p>
              <Bars3D
                x={xLabels}
                y={yLabels}
                cells={cells}
                max={max}
                label={`${kindLabel} por armador e mês, em US$ mil, de ${yLabels[0] ?? ''} a ${yLabels.at(-1) ?? ''}: total ${fmtUsd(barsTotal)}. Valores na tabela abaixo.`}
                tip={(c) => ({ title: `${data.carriers[c.i]?.name ?? ''} · ${yLabels[c.j] ?? ''}`, lines: [`${kindLabel}: ${fmtUsd(c.v * 1000)}`] })}
                height={380}
              />
            </div>
            <details className={tower.values}>
              <summary>Valores em tabela (US$ mil)</summary>
              <Table caption={`${kindLabel} por armador e mês (US$ mil)`} captionHidden columns={matrixColumns} rows={matrixRows} rowKey={(r) => r.name} />
            </details>
          </Card>

          <Card
            title="Alertas de free time"
            subtitle={`Contêineres ainda no terminal ou com o vazio por devolver · ${fmtInt(data.alerts_total)} em aberto`}
            actions={
              <button type="button" className={controls.button} onClick={downloadCsv}>
                Baixar alertas (CSV)
              </button>
            }
          >
            <DataTable
              caption="Alertas de free time"
              captionHidden
              columns={alertColumns}
              rows={data.alerts}
              rowKey={(a) => a.container_no}
              initialSort={{ key: 'remaining', dir: 'asc' }}
              emptyMessage="Nenhum contêiner com free time correndo nos filtros escolhidos."
            />
            {data.alerts_total > data.alerts.length ? <p className={tower.foot}>Mostrando os {data.alerts.length} mais urgentes de {fmtInt(data.alerts_total)}; o CSV traz todos.</p> : null}
          </Card>
        </div>

        <div className={`${tower.row} ${tower.r2}`}>
          <Card title="Faturas" subtitle={`Emitidas no período · ${fmtInt(data.invoices.filter((i) => i.divergent).length)} com mais de 1 dia de diferença do cálculo`}>
            {data.invoices.length ? (
              <div className={tableStyles.scroll} role="region" aria-label="Faturas de demurrage e detention" tabIndex={0}>
                <table className={tableStyles.table}>
                  <caption className="sr-only">Faturas de demurrage e detention do período, com os dias faturados e os calculados</caption>
                  <thead>
                    <tr>
                      <th scope="col">Fatura</th>
                      <th scope="col">Contêiner</th>
                      <th scope="col">Status</th>
                      <th scope="col" className={tableStyles.num}>
                        Faturado
                      </th>
                      <th scope="col" className={tableStyles.num}>
                        Calculado
                      </th>
                      <th scope="col" className={tableStyles.num}>
                        Diferença
                      </th>
                      <th scope="col" className={tableStyles.num}>
                        Valor
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceRows.map((i) => (
                      <tr key={i.invoice_no} data-divergent={String(i.divergent)} className={i.divergent ? styles.divergent : undefined}>
                        <td data-label="Fatura">
                          {i.invoice_no}
                          <small className={styles.sub}>
                            {i.kind} · {fmtDate(i.invoice_date)}
                          </small>
                        </td>
                        <td data-label="Contêiner">
                          {i.container_no}
                          <small className={styles.sub}>{carrierName(i.carrier_id)}</small>
                        </td>
                        <td data-label="Status">
                          <Pill tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Pill>
                        </td>
                        <td data-label="Faturado" className={tableStyles.num}>
                          {fmtInt(i.days)} d
                        </td>
                        <td data-label="Calculado" className={tableStyles.num}>
                          {i.calculated === null ? 'em aberto' : `${fmtInt(i.calculated)} d`}
                        </td>
                        <td data-label="Diferença" className={tableStyles.num}>
                          {i.diff === null ? '—' : i.divergent ? <Pill tone="bad">{`${i.diff > 0 ? '+' : ''}${i.diff} d · divergente`}</Pill> : `${i.diff > 0 ? '+' : ''}${i.diff} d`}
                        </td>
                        <td data-label="Valor" className={tableStyles.num}>
                          {money(i.amount_cents, i.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState message="Nenhuma fatura emitida no período escolhido." />
            )}
            {data.invoices.length > INVOICE_ROWS ? (
              <p className={tower.foot}>
                {allInvoices ? `Todas as ${fmtInt(data.invoices.length)} faturas do período.` : `As ${INVOICE_ROWS} primeiras de ${fmtInt(data.invoices.length)} (divergentes primeiro). `}
                <button type="button" className={controls.button} aria-expanded={allInvoices} onClick={() => setAllInvoices((v) => !v)}>
                  {allInvoices ? 'Mostrar menos' : `Mostrar todas as ${fmtInt(data.invoices.length)} faturas`}
                </button>
              </p>
            ) : null}
          </Card>

          <Card title="Simulador de free time" subtitle="E se o free time negociado fosse outro? Recalcula o custo do período no seu navegador">
            <div className={styles.sim}>
              <Select label="Armador do simulador" options={data.carriers.map((c) => ({ value: c.id, label: c.name }))} value={simCarrier} onChange={pickCarrier} />
              <label className={controls.field} htmlFor={demId}>
                Free time de demurrage (dias)
                <input id={demId} className={`${controls.select} ${styles.num}`} inputMode="numeric" value={demDays} onChange={(e) => setDemDays(e.target.value)} aria-invalid={!valid(demDays)} />
              </label>
              <label className={controls.field} htmlFor={detId}>
                Free time de detention (dias)
                <input id={detId} className={`${controls.select} ${styles.num}`} inputMode="numeric" value={detDays} onChange={(e) => setDetDays(e.target.value)} aria-invalid={!valid(detDays)} />
              </label>
            </div>
            {sim ? (
              <dl className={styles.simResult} aria-live="polite" data-testid="sim-result">
                <div>
                  <dt>Custo atual (US$)</dt>
                  <dd>{fmtUsd(sim.baseline_cents / 100)}</dd>
                </div>
                <div>
                  <dt>Com o free time simulado</dt>
                  <dd>{fmtUsd(sim.cost_cents / 100)}</dd>
                </div>
                <div>
                  <dt>{sim.saving_cents >= 0 ? 'Economia' : 'Custo a mais'}</dt>
                  <dd className={sim.saving_cents > 0 ? styles.good : sim.saving_cents < 0 ? styles.bad : undefined}>{fmtUsd(Math.abs(sim.saving_cents) / 100)}</dd>
                </div>
                <div>
                  <dt>Dias excedentes</dt>
                  <dd>
                    {fmtInt(sim.baseline_excess_days)} → {fmtInt(sim.excess_days)}
                  </dd>
                </div>
              </dl>
            ) : (
              <p role="alert" className={styles.invalid}>
                Informe dias inteiros de 0 a 60.
              </p>
            )}
            <p className={tower.foot}>
              Contrato de {carrierName(simCarrier)}: {fmtDays(contract?.free_days_demurrage ?? null)} de demurrage e {fmtDays(contract?.free_days_detention ?? null)} de detention. Com o free time do
              contrato, o simulado reproduz o custo atual. Só valores em US$; outras moedas ficam de fora.
            </p>
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}
