'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DataTable, type DataColumn } from '@/components/charts/DataTable';
import { StackedBar } from '@/components/charts/StackedBar';
import { StageBars } from '@/components/charts/StageBars';
import { Bars3D } from '@/components/charts3d/Bars3D';
import { Globe } from '@/components/charts3d/Globe';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Kpi } from '@/components/ui/Kpi';
import { Legend } from '@/components/ui/Legend';
import { Pill } from '@/components/ui/Pill';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { SourceBadge } from '@/components/ui/SourceBadge';
import { Table, type Column } from '@/components/ui/Table';
import { color, type Tone } from '@/components/ui/tokens';
import { ErrorState } from '@/components/ui/states';
import type { TowerData } from '@/db/queries/tower';
import type { RouteItem } from '@/db/queries/views';
import type { FreeTimeItem } from '@/domain/demurrageViews';
import { fmtBrl, fmtDate, fmtDays, fmtDec, fmtInt, fmtPct, fmtUsd } from '@/domain/format';
import { buildHeadline, routeLede } from '@/domain/headline';
import { TOWER_PERIODS, towerQuery, type TowerFilters } from '@/domain/towerFilters';
import type { BarCell, GlobeBar, GlobeRoute, LonLat } from '@/lib/lite3d';
import { Integrations } from './Integrations';
import styles from './tower.module.css';

const FLOWS = [
  { value: 'all', label: 'Todos' },
  { value: 'import', label: 'Importação' },
  { value: 'export', label: 'Exportação' },
] as const;
const PERIODS = TOWER_PERIODS.map((p) => ({ value: String(p) as `${typeof p}`, label: `${p} dias` }));
const MONTH_ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const HOME_VIEW: LonLat = [-30, -8];

/** Globe colour by the same tone as the table pill (target 95%, attention down to 88%). */
const toneColor: Record<Tone, string> = { good: color.cy, warn: color.vi, bad: color.mg, ref: color.au };
const shortCarrier = (name: string) => name.replace(/^Armador /, 'Arm. ');
const monthLabel = (ym: string) => `${MONTH_ABBR[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;

type Status = 'idle' | 'loading' | 'error' | 'unauthorized';

/** Keeps other query params (e.g. ?static=1) and replaces the filter ones. */
function urlFor(f: TowerFilters): string {
  const keep = new URLSearchParams(window.location.search);
  for (const k of ['flow', 'period', 'carrier']) keep.delete(k);
  const filters = new URLSearchParams(towerQuery(f).slice(1));
  for (const [k, v] of filters) keep.set(k, v);
  const q = keep.toString();
  return `${window.location.pathname}${q ? `?${q}` : ''}`;
}

const freeTimeText = (r: number) => (r < 0 ? `${-r} dia(s) excedido(s)` : r === 0 ? 'vence hoje' : `${r} dia(s)`);
const freeTimeTone = (r: number): Tone => (r < 0 ? 'bad' : r <= 3 ? 'warn' : 'good');
const money = (cents: number, currency: string) => (currency === 'BRL' ? fmtBrl(cents / 100) : currency === 'USD' ? fmtUsd(cents / 100) : `${currency} ${fmtDec(cents / 100, 2)}`);

export function TowerView({ initial }: { initial: TowerData }) {
  const [data, setData] = useState(initial);
  const [filters, setFilters] = useState<TowerFilters>(initial.filters);
  const [status, setStatus] = useState<Status>('idle');
  const abort = useRef<AbortController | null>(null);

  const load = useCallback(async (f: TowerFilters) => {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setStatus('loading');
    try {
      const res = await fetch(`/api/torre${towerQuery(f)}`, { signal: ac.signal, headers: { accept: 'application/json' } });
      if (res.status === 401) {
        setStatus('unauthorized');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const next = (await res.json()) as TowerData;
      if (!ac.signal.aborted) {
        setData(next);
        setStatus('idle');
      }
    } catch {
      if (!ac.signal.aborted) setStatus('error');
    }
  }, []);

  useEffect(() => () => abort.current?.abort(), []);

  const change = (patch: Partial<TowerFilters>) => {
    const f = { ...filters, ...patch };
    setFilters(f);
    window.history.replaceState(null, '', urlFor(f));
    void load(f);
  };

  const k = data.kpis;
  const otifText = fmtPct(k.otif.value);
  const headline = buildHeadline({ otif: k.otif.value, otd: k.otd.value, dd_cost: k.dd_cost.value }, { days: data.filters.period, flow: data.filters.flow });
  const carrierName = data.filters.carrier ? (data.carriers.find((c) => c.id === data.filters.carrier)?.name ?? data.filters.carrier) : null;
  const scope = `Nos últimos ${data.filters.period} dias${data.filters.flow === 'import' ? ', na importação' : data.filters.flow === 'export' ? ', na exportação' : ''}${carrierName ? `, com o ${carrierName}` : ''}.`;
  const worst = data.worst_route ? routeLede(data.worst_route, { [data.worst_route.port]: data.worst_route.name }) : null;
  const lede = `${scope}${worst ? ` ${worst}.` : ''}`;

  /* ---------- KPI strip ---------- */
  const brl = k.dd_cost_brl;
  const brlNote = k.dd_cost.value === null ? 'sem custo no período' : brl.brl_cents === 0 && brl.missing_rate > 0 ? 'R$ — (sem PTAX)' : `≈ ${fmtBrl(brl.brl_cents / 100)}${brl.missing_rate ? ' (parcial)' : ''}`;
  const kpis = [
    { id: 'otif', label: 'OTIF', value: otifText, note: 'meta 95%', tone: k.otif.tone },
    { id: 'otd', label: 'OTD', value: fmtPct(k.otd.value), note: 'meta 95%', tone: k.otd.tone },
    { id: 'schedule_reliability', label: 'Pontualidade do armador', value: fmtPct(k.schedule_reliability.value), note: 'meta 85% · ATA até ETA + 1 dia', tone: k.schedule_reliability.tone },
    { id: 'lead_time', label: 'Lead time médio', value: fmtDays(k.lead_time.value), note: k.lead_time.p90 != null ? `porta a porta · p90 ${fmtDays(k.lead_time.p90)}` : 'porta a porta', tone: k.lead_time.tone },
    { id: 'clearance_time', label: 'Desembaraço (importação)', value: fmtDays(k.clearance_time.value), note: data.filters.flow === 'export' ? 'só na importação' : 'registro → liberação', tone: k.clearance_time.tone },
    { id: 'dd_cost', label: 'Demurrage', value: k.dd_cost.value === null ? '—' : fmtUsd(k.dd_cost.value), note: brlNote, tone: k.dd_cost.tone },
    { id: 'containers_at_risk', label: 'Contêineres em risco', value: fmtInt(k.containers_at_risk.value), note: 'free time ≤ 3 dias', tone: k.containers_at_risk.tone },
    { id: 'teus', label: 'Volume', value: `${fmtInt(k.volume.teus)} TEUs`, note: `${fmtInt(k.volume.shipments)} embarques`, tone: 'ref' as Tone },
  ];

  /* ---------- Globe ---------- */
  const routes = data.routes.routes;
  const maxTeus = Math.max(1, ...routes.map((r) => r.teus));
  const globeRoutes = useMemo<GlobeRoute[]>(
    () => routes.map((r) => ({ path: r.path, color: toneColor[r.otd_tone], width: 1 + (r.teus / maxTeus) * 2.5, h: 0.03, period: 2.5 + (r.contract_days ?? 30) / 12 })),
    [routes, maxTeus],
  );
  const globeBars = useMemo<GlobeBar[]>(
    () =>
      routes.map((r) => ({
        id: r.port,
        c: r.coords,
        h: 0.06 + (r.teus / maxTeus) * 0.32,
        color: toneColor[r.otd_tone],
        label: r.name,
        tip: {
          title: r.name,
          lines: [`${fmtInt(r.teus)} TEUs · OTD ${fmtPct(r.otd, 0)}`, `Trânsito ${fmtDec(r.transit_days, 1)} de ${fmtInt(r.contract_days)} dias`],
        },
      })),
    [routes, maxTeus],
  );
  const origin = useMemo(() => ({ c: data.routes.home.coords, label: 'Itajaí', tip: { title: 'Itajaí–Navegantes', lines: ['origem e destino das rotas'] } }), [data.routes.home.coords]);
  const top = routes[0];
  const globeLabel = `Rotas marítimas de Itajaí: ${routes.length} rota(s)${top ? `; maior volume ${top.name} com ${fmtInt(top.teus)} TEUs e OTD ${fmtPct(top.otd, 0)}` : ''}. Valores na tabela Desempenho por rota.`;

  const routeColumns: DataColumn<RouteItem>[] = [
    { key: 'name', header: 'Porto', render: (r) => `${r.name} (${r.port})` },
    { key: 'teus', header: 'TEUs', numeric: true, render: (r) => fmtInt(r.teus) },
    { key: 'transit_days', header: 'Trânsito real / contratado', numeric: true, render: (r) => `${fmtDec(r.transit_days, 1)} / ${fmtInt(r.contract_days)}` },
    { key: 'otd', header: 'OTD', numeric: true, render: (r) => (r.otd === null ? '—' : <Pill tone={r.otd_tone}>{fmtPct(r.otd, 0)}</Pill>) },
  ];

  /* ---------- Demurrage bars (fixed axes: all carriers × last 6 months) ---------- */
  const m = data.matrix;
  const carrierIds = data.carriers.map((c) => c.id);
  const xLabels = useMemo(() => data.carriers.map((c) => shortCarrier(c.name)), [data.carriers]);
  const yLabels = useMemo(() => m.months.map(monthLabel), [m.months]);
  const cells = useMemo<BarCell[]>(
    () => m.cells.flatMap((c) => (carrierIds.includes(c.carrier_id) && m.months.includes(c.ym) ? [{ i: carrierIds.indexOf(c.carrier_id), j: m.months.indexOf(c.ym), v: c.usd / 1000 }] : [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, carrierIds.join('|')],
  );
  const matrixRows = data.carriers.map((c) => ({
    name: c.name,
    values: m.months.map((ym) => m.cells.find((x) => x.carrier_id === c.id && x.ym === ym)?.usd ?? 0),
  }));
  const matrixColumns: Column<(typeof matrixRows)[number]>[] = [
    { key: 'name', header: 'Armador' },
    ...m.months.map((ym, j) => ({ key: ym, header: monthLabel(ym), numeric: true, render: (r: (typeof matrixRows)[number]) => fmtDec(r.values[j]! / 1000, 1) })),
  ];

  /* ---------- Alerts ---------- */
  const carrierBy = new Map(data.carriers.map((c) => [c.id, c.name]));
  const alertColumns: Column<FreeTimeItem>[] = [
    { key: 'container_no', header: 'Contêiner' },
    { key: 'carrier', header: 'Armador', render: (a) => (a.carrier_id ? (carrierBy.get(a.carrier_id) ?? a.carrier_id) : '—') },
    { key: 'terminal', header: 'Terminal', render: (a) => (a.terminal_id ? `Terminal ${a.terminal_id.charAt(0)}${a.terminal_id.slice(1).toLowerCase()}` : '—') },
    { key: 'remaining', header: 'Free time', numeric: true, render: (a) => <Pill tone={freeTimeTone(a.remaining)}>{freeTimeText(a.remaining)}</Pill> },
    { key: 'next', header: 'Custo/dia', numeric: true, render: (a) => money(a.next_day_cents, a.currency) },
  ];
  const alertsEmpty =
    data.filters.flow === 'export'
      ? 'Os alertas de free time valem para a importação. Escolha Importação ou Todos.'
      : 'Nenhum contêiner de importação com free time correndo nos filtros escolhidos.';

  /* ---------- Channels ---------- */
  const ch = data.stages.channels;
  const days = (d: number | null) => (d === null ? undefined : `${fmtDays(d)} em média`);
  const channelSegments = [
    { key: 'verde', label: 'Verde', value: ch.verde.count, tone: 'good' as const, note: days(ch.verde.clearance_days) },
    { key: 'amarelo', label: 'Amarelo', value: ch.amarelo.count, tone: 'warn' as const, note: days(ch.amarelo.clearance_days) },
    { key: 'vermelho', label: 'Vermelho', value: ch.vermelho.count, tone: 'bad' as const, note: days(ch.vermelho.clearance_days) },
    { key: 'cinza', label: 'Cinza', value: ch.cinza.count, tone: 'ref' as const, note: days(ch.cinza.clearance_days) },
  ].map(({ note, ...s }) => (note ? { ...s, note } : s));

  const sim = data.source === 'sim';

  return (
    <DashboardShell
      section="Comex Marítimo · Itajaí–Navegantes"
      subtitle="Torre de controle de importação e exportação"
      headline={headline.title}
      {...(k.otif.value !== null ? { highlight: otifText } : {})}
      lede={lede}
      {...(data.source ? { source: data.source } : {})}
      updated={`Atualizado em ${fmtDate(data.generated_at)}`}
      filters={
        <>
          <SegmentedControl label="Fluxo" options={FLOWS} value={filters.flow} onChange={(v) => change({ flow: v })} />
          <SegmentedControl label="Período" options={PERIODS} value={String(filters.period) as `${(typeof TOWER_PERIODS)[number]}`} onChange={(v) => change({ period: Number(v) as TowerFilters['period'] })} />
          <Select
            label="Armador"
            options={[{ value: '', label: 'Todos' }, ...data.carriers.map((c) => ({ value: c.id, label: c.name }))]}
            value={filters.carrier ?? ''}
            onChange={(v) => change({ carrier: v || null })}
          />
        </>
      }
    >
      <div className={styles.status} role="status" aria-live="polite">
        {status === 'loading' ? 'Atualizando os indicadores…' : ''}
      </div>
      {status === 'error' ? <ErrorState message="Não foi possível atualizar os dados agora. Os números abaixo são do filtro anterior." onRetry={() => void load(filters)} /> : null}
      {status === 'unauthorized' ? <ErrorState message="Sua sessão expirou. Recarregue a página para entrar de novo." /> : null}

      <div className={styles.body} aria-busy={status === 'loading'}>
        <section className={styles.kpis} aria-label="Indicadores">
          {kpis.map((x) => (
            <Kpi key={x.id} id={x.id} label={x.label} value={x.value} note={x.note} tone={x.tone} />
          ))}
        </section>

        <div className={`${styles.row} ${styles.r1}`}>
          <Card title="Rotas marítimas de Itajaí" subtitle="Espessura = TEUs · cor = OTD da rota · arraste para girar, passe o mouse nas colunas">
            <Legend
              items={[
                { label: 'OTD ≥ 95% (meta)', swatch: 'cy' },
                { label: '88–95%', swatch: 'vi' },
                { label: '< 88%', swatch: 'mg' },
              ]}
            />
            <Globe routes={globeRoutes} bars={globeBars} origin={origin} center={HOME_VIEW} label={globeLabel} />
          </Card>
          <Card title="Desempenho por rota" subtitle="Trânsito real × contratado, em dias">
            <DataTable
              caption="Desempenho por rota"
              captionHidden
              columns={routeColumns}
              rows={routes}
              rowKey={(r) => r.port}
              initialSort={{ key: 'teus', dir: 'desc' }}
              emptyMessage="Sem embarques nos filtros escolhidos."
            />
          </Card>
        </div>

        <div className={`${styles.row} ${styles.r2}`}>
          <Card title="Demurrage e detention em 3D" subtitle={`US$ mil por armador e mês · ${yLabels[0] ?? ''} a ${yLabels.at(-1) ?? ''}${data.filters.flow === 'all' ? '' : data.filters.flow === 'import' ? ' · importação' : ' · exportação'}`}>
            <Bars3D
              x={xLabels}
              y={yLabels}
              cells={cells}
              label={`Demurrage e detention por armador e mês, em US$ mil, de ${yLabels[0] ?? ''} a ${yLabels.at(-1) ?? ''}. Valores na tabela abaixo do gráfico.`}
              tip={(c) => ({ title: `${data.carriers[c.i]?.name ?? ''} · ${yLabels[c.j] ?? ''}`, lines: [fmtUsd(c.v * 1000)] })}
              height={380}
            />
            <details className={styles.values}>
              <summary>Valores em tabela (US$ mil)</summary>
              <Table caption="Demurrage e detention por armador e mês (US$ mil)" captionHidden columns={matrixColumns} rows={matrixRows} rowKey={(r) => r.name} />
            </details>
          </Card>
          <Card title="Alertas de free time" subtitle="Contêineres de importação ainda no terminal ou com o vazio por devolver, ordenados pelo prazo">
            <Table
              caption="Alertas de free time"
              captionHidden
              columns={alertColumns}
              rows={data.filters.flow === 'export' ? [] : data.alerts.items}
              rowKey={(a) => a.container_no}
              emptyMessage={alertsEmpty}
            />
            {data.filters.flow !== 'export' && data.alerts.total > data.alerts.items.length ? (
              <p className={styles.foot}>
                Mostrando os {data.alerts.items.length} mais urgentes de {fmtInt(data.alerts.total)} contêineres em aberto ({fmtInt(data.alerts.at_risk)} em risco).
              </p>
            ) : null}
          </Card>
        </div>

        <div className={`${styles.row} ${styles.r3}`}>
          <Card title="Onde o prazo é consumido" subtitle="Média de dias por etapa, porta a porta · traço dourado = p90">
            <StageBars label="Onde o prazo é consumido" stages={data.stages.stages} />
          </Card>
          <Card title="Canais de parametrização" subtitle="Declarações registradas no período e tempo médio até a liberação">
            <StackedBar label="Canais de parametrização" segments={channelSegments} />
          </Card>
          <Card title="Integrações" subtitle="De onde vem cada indicador e se está em dia">
            <Integrations />
          </Card>
        </div>

        <details className={`${styles.defs}`}>
          <summary>Definições dos indicadores</summary>
          <dl>
            <dt>OTIF</dt>
            <dd>% de embarques entregues até a data prometida e com a quantidade completa (meta 95%).</dd>
            <dt>OTD</dt>
            <dd>% de embarques entregues até a data prometida (meta 95%).</dd>
            <dt>Pontualidade do armador</dt>
            <dd>% de chegadas (ATA) até 24 h após o ETA informado no booking (meta 85%).</dd>
            <dt>Lead time</dt>
            <dd>Dias entre o embarque na origem (ATD) e a entrega no destino final; p90 = 90% dos embarques levam até esse prazo.</dd>
            <dt>Desembaraço</dt>
            <dd>Dias entre o registro da declaração e a liberação da carga, só na importação.</dd>
            <dt>Demurrage</dt>
            <dd>
              Dias de uso do contêiner além do free time, multiplicados pela tarifa diária do armador. Convertido em reais pela PTAX de venda do Banco
              Central na data de fim de cada período de uso.
            </dd>
            <dt>Contêineres em risco</dt>
            <dd>Contêineres de importação em aberto com 3 dias ou menos de free time (inclui os que já passaram do prazo).</dd>
            <dt>Cores</dt>
            <dd>Ciano = dentro da meta, violeta = até 7 p.p. abaixo dela, rosa = abaixo disso; dourado = referência, sem meta.</dd>
          </dl>
        </details>
        <p className={styles.foot}>
          {sim ? (
            <>
              <SourceBadge kind="sim" /> Exemplo com dados simulados: armadores, terminais, contêineres e valores são fictícios e servem só para demonstrar o
              painel. Portos e rotas são reais.
            </>
          ) : data.source === 'live' ? (
            <>
              <SourceBadge kind="live" /> Dados das integrações e das importações de CSV da empresa.
            </>
          ) : (
            'Sem embarques no período escolhido.'
          )}
        </p>
      </div>
    </DashboardShell>
  );
}
