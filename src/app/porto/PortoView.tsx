'use client';

import { useMemo } from 'react';
import { BarList } from '@/components/charts/BarList';
import { LineChart } from '@/components/charts/LineChart';
import { Bars3D } from '@/components/charts3d/Bars3D';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Kpi } from '@/components/ui/Kpi';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Table, type Column } from '@/components/ui/Table';
import { EmptyState } from '@/components/ui/states';
import type { PortoData } from '@/db/queries/porto';
import { fmtDec, fmtInt, fmtPct } from '@/domain/format';
import { COMPARE_PORTS, PORT_PERIODS, portoQuery, type PortoFilters } from '@/domain/pageFilters';
import { portName } from '@/domain/portViews';
import type { BarCell } from '@/lib/lite3d';
import { PageStatusBanner } from '../_lib/PageStatus';
import { usePageData } from '../_lib/usePageData';
import styles from '../brasil/brasil.module.css';
import tower from '../tower.module.css';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;
const hours = (h: number | null) => (h === null ? '—' : `${fmtDec(h, 1)} h`);
const PERIODS = PORT_PERIODS.map((m) => ({ value: String(m) as `${typeof m}`, label: `${m} meses` }));

/** Shown while there are no ANTAQ calls in the database (the connector waits for the download — prompt 08). */
const NO_ANTAQ =
  'Ainda não há atracações no banco: o download de dados abertos da ANTAQ está fora do ar desde 23/06/2026 e o conector espera ele voltar. Os gráficos e a tabela se preenchem assim que a ingestão rodar.';

export function PortoView({ initial }: { initial: PortoData }) {
  const { data, filters, status, change, retry } = usePageData<PortoData, PortoFilters>(initial, initial.filters, '/api/porto', portoQuery, ['meses', 'portos']);
  const noData = data.total_calls === 0;
  const s = data.summary;
  const headline = data.headline ?? { title: noData ? 'Atracações em Itajaí aguardam os dados da ANTAQ' : 'Sem atracações de Itajaí com espera medida no período', highlight: noData ? 'ANTAQ' : 'Itajaí' };
  const names = data.ports.map((p) => p.name);
  const lede = `Itajaí${data.ports.length > 1 ? ` comparado com ${names.slice(1).join(', ')}` : ''}, últimos ${data.filters.months} meses. Fonte: ANTAQ (estatístico aquaviário).`;

  const kpis = [
    { id: 'calls', label: 'Atracações', value: noData ? '—' : fmtInt(s.calls), note: 'Itajaí + Navegantes' },
    { id: 'berth_wait', label: 'Espera média', value: hours(s.wait_hours), note: `p90 ${hours(s.wait_p90_hours)}` },
    { id: 'berth_stay', label: 'Tempo atracado', value: hours(s.stay_hours), note: 'média por escala' },
    { id: 'tonnes', label: 'Movimentação', value: noData ? '—' : `${fmtInt(s.tonnes)} t`, note: 'carga atracada' },
    { id: 'complex_share', label: 'Participação Itajaí+Navegantes', value: fmtPct(s.complex_share), note: 'da carga dos portos com dados' },
  ];

  /* ---------- 3D bars: port × month, mean wait (h) ---------- */
  const yLabels = useMemo(() => data.months.map(monthLabel), [data.months]);
  const cells = useMemo<BarCell[]>(
    () =>
      data.cells.flatMap((c) => {
        const i = data.ports.findIndex((p) => p.locode === c.port);
        const j = data.months.indexOf(c.ym);
        return i >= 0 && j >= 0 && c.wait_hours !== null ? [{ i, j, v: c.wait_hours }] : [];
      }),
    [data],
  );
  const cell = (port: string, ym: string) => data.cells.find((c) => c.port === port && c.ym === ym);
  type Row = { locode: string; name: string };
  const waitColumns: Column<Row>[] = [
    { key: 'name', header: 'Porto' },
    ...data.months.map((ym) => ({ key: ym, header: monthLabel(ym), numeric: true, render: (r: Row) => hours(cell(r.locode, ym)?.wait_hours ?? null) })),
  ];
  const barsLabel = `Espera média para atracar por porto e mês, em horas: ${names.join(', ')}; ${data.months.length} meses. Valores na tabela abaixo.`;

  /* ---------- Series ---------- */
  const itj = data.cells.filter((c) => c.port === 'BRITJ');
  const waitSeries = [
    { name: 'Espera (h)', points: itj.map((c) => [c.ym, c.wait_hours] as const) },
    { name: 'Tempo atracado (h)', points: itj.map((c) => [c.ym, c.stay_hours] as const) },
  ];
  const tonnesSeries = data.ports.map((p) => ({ name: p.name, points: data.cells.filter((c) => c.port === p.locode).map((c) => [c.ym, c.calls ? c.tonnes : null] as const) }));

  const toggle = (locode: string, on: boolean) => {
    const compare = on ? [...filters.compare, locode] : filters.compare.filter((c) => c !== locode);
    change({ compare: COMPARE_PORTS.filter((c) => compare.includes(c)) });
  };

  return (
    <DashboardShell
      section="Complexo portuário Itajaí–Navegantes"
      subtitle="Atracações, espera e movimentação (ANTAQ)"
      headline={headline.title}
      highlight={headline.highlight}
      lede={lede}
      {...(noData ? {} : { source: 'live' as const })}
      updated={noData ? 'ANTAQ: sem dados ainda' : `Período: ${monthLabel(data.months[0]!)} a ${monthLabel(data.months.at(-1)!)}`}
      filters={
        <>
          <SegmentedControl label="Período" options={PERIODS} value={String(filters.months) as `${PortoFilters['months']}`} onChange={(v) => change({ months: Number(v) as PortoFilters['months'] })} />
          <fieldset className={styles.ports}>
            <legend>Portos de comparação</legend>
            {COMPARE_PORTS.map((p) => (
              <label key={p}>
                <input type="checkbox" checked={filters.compare.includes(p)} onChange={(e) => toggle(p, e.currentTarget.checked)} />
                {portName(p)}
              </label>
            ))}
          </fieldset>
        </>
      }
    >
      <PageStatusBanner status={status} onRetry={retry} />
      {noData ? (
        <div className={styles.notice}>
          <EmptyState message={NO_ANTAQ} />
        </div>
      ) : null}
      <div className={tower.body} aria-busy={status === 'loading'}>
        <section className={`${styles.kpis} ${styles.kpis5}`} aria-label="Indicadores">
          {kpis.map((x) => (
            <Kpi key={x.id} id={x.id} label={x.label} value={x.value} note={x.note} tone="ref" />
          ))}
        </section>

        <div className={`${tower.row} ${styles.r2eq}`}>
          <Card title="Espera para atracar em 3D" subtitle="Horas em média por porto e mês · altura e cor = espera">
            <Bars3D x={names} y={yLabels} cells={cells} label={barsLabel} tip={(c) => ({ title: `${names[c.i] ?? ''} · ${yLabels[c.j] ?? ''}`, lines: [`${fmtDec(c.v, 1)} h de espera`] })} height={380} testId="porto-bars3d" />
          </Card>
          <Card title="Espera por porto e mês" subtitle="Mesmos valores das barras 3D, em horas">
            <Table caption="Espera média por porto e mês (h)" captionHidden columns={waitColumns} rows={data.ports} rowKey={(r) => r.locode} />
          </Card>
        </div>

        <div className={`${tower.row} ${styles.r2eq}`}>
          <Card title="Espera e tempo atracado em Itajaí" subtitle="Horas em média por mês">
            <LineChart label="Espera e tempo atracado em Itajaí por mês, em horas" series={waitSeries} format={(v) => fmtDec(v, 0)} emptyMessage={noData ? 'Sem dados da ANTAQ ainda.' : 'Sem atracações de Itajaí no período.'} />
          </Card>
          <Card title="Movimentação mensal" subtitle="Toneladas atracadas por porto">
            <LineChart label={`Movimentação mensal em toneladas: ${names.join(', ')}`} series={tonnesSeries} format={(v) => fmtInt(v)} emptyMessage={noData ? 'Sem dados da ANTAQ ainda.' : 'Sem movimentação nos portos escolhidos.'} />
          </Card>
        </div>

        <Card title="Portos de SC e do Sul" subtitle="Carga atracada no período e participação">
          <BarList
            label="Portos de SC e do Sul por carga"
            format={(v) => `${fmtInt(v)} t`}
            items={data.ranking.map((r) => ({ key: r.port, label: r.name, value: r.tonnes, note: `${fmtInt(r.calls)} atracações · espera ${hours(r.wait_hours)}`, valueNote: fmtPct(r.share) }))}
            emptyMessage={noData ? 'Sem dados da ANTAQ ainda.' : 'Sem atracações no período.'}
          />
        </Card>
      </div>
    </DashboardShell>
  );
}
