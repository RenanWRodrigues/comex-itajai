'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Kpi } from '@/components/ui/Kpi';
import { Legend } from '@/components/ui/Legend';
import { Pill } from '@/components/ui/Pill';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { SourceBadge } from '@/components/ui/SourceBadge';
import { Table, type Column } from '@/components/ui/Table';
import { Tooltip } from '@/components/ui/Tooltip';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import controls from '@/components/ui/controls.module.css';
import { fmtDate, fmtDays, fmtInt, fmtPct, fmtUsd, fmtBrl } from '@/domain/format';
import { ChartsDemo } from './ChartsDemo';
import styles from './design.module.css';

const FLOWS = [
  { value: 'all', label: 'Todos' },
  { value: 'import', label: 'Importação' },
  { value: 'export', label: 'Exportação' },
] as const;

const PERIODS = [
  { value: '30', label: '30 dias' },
  { value: '90', label: '90 dias' },
  { value: '180', label: '180 dias' },
] as const;

const CARRIERS = [
  { value: 'all', label: 'Todos' },
  ...['A', 'B', 'C', 'D', 'E', 'F'].map((c) => ({ value: c, label: `Armador ${c}` })),
];

type Route = { port: string; teus: number; otd: number; transit: number };
// Fixed demonstration values (generic, no real carriers) — the page is marked "exemplo".
const ROUTES: Route[] = [
  { port: 'Xangai (CNSHA)', teus: 1366, otd: 0.712, transit: 41.3 },
  { port: 'Roterdã (NLRTM)', teus: 642, otd: 0.884, transit: 27.9 },
  { port: 'Houston (USHOU)', teus: 418, otd: 0.951, transit: 22.4 },
  { port: 'Buenos Aires (ARBUE)', teus: 233, otd: 0.968, transit: 4.6 },
];

const routeTone = (otd: number) => (otd >= 0.95 ? 'good' : otd >= 0.88 ? 'warn' : 'bad');

const COLUMNS: Column<Route>[] = [
  { key: 'port', header: 'Rota a partir de Itajaí' },
  { key: 'teus', header: 'TEUs', numeric: true, render: (r) => fmtInt(r.teus) },
  {
    key: 'otd',
    header: 'OTD',
    numeric: true,
    render: (r) => <Pill tone={routeTone(r.otd)}>{fmtPct(r.otd)}</Pill>,
  },
  { key: 'transit', header: 'Trânsito', numeric: true, render: (r) => fmtDays(r.transit) },
];

export function DesignDemo() {
  const [flow, setFlow] = useState<(typeof FLOWS)[number]['value']>('all');
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['value']>('90');
  const [carrier, setCarrier] = useState('all');

  return (
    <DashboardShell
      section="Design system"
      subtitle="Componentes e estados · só em desenvolvimento"
      headline="OTIF de 77,1% e US$ 82 mil em demurrage"
      highlight="77,1%"
      lede="Catálogo dos componentes Ylumora com dados fixos de demonstração."
      source="sim"
      updated={`Atualizado em ${fmtDate('2026-11-24')}`}
      filters={
        <>
          <SegmentedControl label="Fluxo" options={FLOWS} value={flow} onChange={setFlow} />
          <SegmentedControl label="Período" options={PERIODS} value={period} onChange={setPeriod} />
          <Select label="Armador" options={CARRIERS} value={carrier} onChange={setCarrier} />
        </>
      }
    >
      <section className={styles.kpis} aria-label="Indicadores">
        <Kpi id="otif" label="OTIF" value={fmtPct(0.771)} note="meta 95%" tone="bad" />
        <Kpi id="otd" label="OTD" value={fmtPct(0.804)} note="meta 95%" tone="bad" />
        <Kpi id="schedule_reliability" label="Pontualidade" value={fmtPct(0.862)} note="meta 85%" tone="good" />
        <Kpi id="lead_time" label="Lead time" value={fmtDays(46.2)} note="p90 61,0 dias" tone="warn" />
        <Kpi id="clearance_time" label="Desembaraço" value={fmtDays(2.25)} note="importação" />
        <Kpi id="dd_cost" label="Demurrage" value={fmtUsd(82_340)} note={fmtBrl(470_000)} tone="ref" />
        <Kpi id="containers_at_risk" label="Em risco" value={fmtInt(12)} note="free time ≤ 3 dias" tone="warn" />
        <Kpi id="teus" label="Volume" value={`${fmtInt(1366)} TEUs`} />
      </section>

      <div className={`${styles.row} ${styles.r1}`}>
        <Card
          title="Desempenho por rota"
          subtitle="Tabela com números à direita; vira blocos abaixo de 600 px"
          actions={
            <>
              <button type="button" className={controls.button}>
                Pausar
              </button>
              <button type="button" className={controls.button} aria-label="Aproximar">
                +
              </button>
            </>
          }
        >
          <Table caption="Desempenho por rota" captionHidden columns={COLUMNS} rows={ROUTES} rowKey={(r) => r.port} />
          <Legend
            items={[
              { label: 'Dentro da meta', swatch: 'cy' },
              { label: 'Atenção', swatch: 'vi' },
              { label: 'Fora da meta', swatch: 'mg' },
              { label: 'Meta / referência', swatch: 'au' },
            ]}
          />
        </Card>

        <Card title="Semântica e selos" subtitle="Cor sempre acompanhada de texto">
          <div className={styles.inline}>
            <Pill tone="good">no prazo</Pill>
            <Pill tone="warn">2 dias</Pill>
            <Pill tone="bad">atrasado</Pill>
            <Pill tone="ref">meta</Pill>
          </div>
          <div className={styles.inline}>
            <SourceBadge kind="live" />
            <SourceBadge kind="ref" />
            <SourceBadge kind="sim" />
          </div>
          <div className={styles.gradBar} role="img" aria-label="Gradiente da marca: ciano, violeta e rosa" />
          <div className={styles.tipArea}>
            <span className={styles.pointer} aria-hidden="true" />
            <Tooltip open left={64} top={40}>
              <b>Xangai</b>
              <br />
              OTD {fmtPct(0.712)} · {fmtInt(1366)} TEUs
            </Tooltip>
          </div>
        </Card>
      </div>

      <div className={`${styles.row} ${styles.r3}`}>
        <Card title="Estado vazio">
          <EmptyState message="Os alertas de free time valem para a importação. Escolha Importação ou Todos." />
        </Card>
        <Card title="Estado de erro">
          <ErrorState message="Não foi possível carregar os dados agora." onRetry={() => undefined} />
        </Card>
        <Card title="Carregando">
          <Skeleton lines={4} />
        </Card>
      </div>

      <h2 className={styles.section}>Gráficos 2D</h2>
      <ChartsDemo />
    </DashboardShell>
  );
}
