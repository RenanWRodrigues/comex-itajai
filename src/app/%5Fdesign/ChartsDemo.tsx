'use client';

import { BarList } from '@/components/charts/BarList';
import { DataTable, type DataColumn } from '@/components/charts/DataTable';
import { DonutLite } from '@/components/charts/DonutLite';
import { Gantt, type GanttStage } from '@/components/charts/Gantt';
import { LineChart } from '@/components/charts/LineChart';
import { Sparkline } from '@/components/charts/Sparkline';
import { StackedBar } from '@/components/charts/StackedBar';
import { StageBars } from '@/components/charts/StageBars';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { fmtDays, fmtDec, fmtInt, fmtPct } from '@/domain/format';
import styles from './design.module.css';

// Fixed demonstration values (generic, no real carriers or terminals) — the page is marked "exemplo".
const MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const OTD = [0.84, 0.86, 0.83, 0.88, 0.9, 0.87, 0.82, 0.79, 0.81, 0.78, 0.8];
const FX = [5.62, 5.55, 5.48, 5.41, 5.46, 5.38, 5.33, 5.29, 5.35, 5.42, 5.47];
const DXY = [108.2, 107.5, 106.1, 104.8, 105.3, 104.1, 103.2, 102.9, 103.8, 104.6, 105.1];

const STAGES = [
  { id: 'transit', label: 'Trânsito', mean: 28.5, p90: 39 },
  { id: 'berth_wait', label: 'Espera', mean: 1.7, p90: 2.7 },
  { id: 'discharge', label: 'Descarga', mean: 1.2, p90: 1.8 },
  { id: 'registration', label: 'Registro', mean: 2.1, p90: 3.4 },
  { id: 'channel', label: 'Parametrização', mean: 0.6, p90: 1.1 },
  { id: 'release', label: 'Liberação', mean: 2.3, p90: 5.9 },
  { id: 'pickup', label: 'Retirada', mean: 1.9, p90: 3.2 },
  { id: 'delivery', label: 'Entrega', mean: 1.1, p90: 1.6 },
];

const NOW = '2026-11-24T12:00:00-03:00';
const JOURNEY: GanttStage[] = [
  { id: 'transit', label: 'Trânsito', start: '2026-10-02T08:00:00-03:00', end: '2026-11-08T18:00:00-03:00', slaDays: 38 },
  { id: 'berth_wait', label: 'Espera', start: '2026-11-08T18:00:00-03:00', end: '2026-11-11T06:00:00-03:00', slaDays: 1 },
  { id: 'discharge', label: 'Descarga', start: '2026-11-11T06:00:00-03:00', end: '2026-11-12T10:00:00-03:00', slaDays: 2 },
  { id: 'registration', label: 'Registro', start: '2026-11-12T10:00:00-03:00', end: '2026-11-14T09:00:00-03:00', slaDays: 3 },
  { id: 'release', label: 'Liberação', start: '2026-11-14T09:00:00-03:00', end: null, slaDays: 5 },
];

type Row = { port: string; teus: number; otd: number; transit: number; dd: number | null };
const ROWS: Row[] = [
  { port: 'Xangai (CNSHA)', teus: 1366, otd: 0.712, transit: 41.3, dd: 38_400 },
  { port: 'Roterdã (NLRTM)', teus: 642, otd: 0.884, transit: 27.9, dd: 12_150 },
  { port: 'Houston (USHOU)', teus: 418, otd: 0.951, transit: 22.4, dd: null },
  { port: 'Buenos Aires (ARBUE)', teus: 233, otd: 0.968, transit: 4.6, dd: 1_900 },
];
const tone = (otd: number) => (otd >= 0.95 ? 'good' : otd >= 0.88 ? 'warn' : 'bad');
const COLUMNS: DataColumn<Row>[] = [
  { key: 'port', header: 'Rota' },
  { key: 'teus', header: 'TEUs', numeric: true, render: (r) => fmtInt(r.teus) },
  { key: 'otd', header: 'OTD', numeric: true, render: (r) => <Pill tone={tone(r.otd)}>{fmtPct(r.otd)}</Pill> },
  { key: 'transit', header: 'Trânsito', numeric: true, render: (r) => fmtDays(r.transit) },
  { key: 'dd', header: 'D&D (US$)', numeric: true, render: (r) => fmtInt(r.dd) },
];

/** Catalogue of the 2D charts (prompt 14), with fixed values: e2e/visual/charts.spec.ts screenshots this block. */
export function ChartsDemo() {
  return (
    <div data-testid="charts-demo">
      <div className={`${styles.row} ${styles.r2}`}>
        <Card title="LineChart" subtitle="OTD mensal com meta e evento">
          <LineChart
            label="OTD mensal"
            series={[{ name: 'OTD', points: MONTHS.map((m, i) => [m, OTD[i]!] as const) }]}
            target={{ value: 0.95, label: 'meta 95%' }}
            events={[{ date: '2026-07', label: 'greve' }]}
            format={(v) => fmtPct(v, 0)}
          />
        </Card>
        <Card title="LineChart em base 100" subtitle="Dólar × DXY na mesma régua">
          <LineChart
            label="Dólar × DXY"
            rebase
            series={[
              { name: 'USD/BRL', points: MONTHS.map((m, i) => [m, FX[i]!] as const) },
              { name: 'DXY', points: MONTHS.map((m, i) => [m, DXY[i]!] as const) },
            ]}
          />
        </Card>
      </div>

      <div className={`${styles.row} ${styles.r2}`}>
        <Card title="StageBars" subtitle="Onde o prazo é consumido · média e p90">
          <StageBars label="Onde o prazo é consumido" stages={STAGES} />
        </Card>
        <Card title="Gantt" subtitle="Um embarque por etapa · rosa = passou do prazo">
          <Gantt label="Embarque BK-EXEMPLO" stages={JOURNEY} now={NOW} />
        </Card>
      </div>

      <div className={`${styles.row} ${styles.r3}`}>
        <Card title="BarList" subtitle="OTD por rota">
          <BarList
            label="OTD por rota"
            domainMax={1}
            format={(v) => fmtPct(v)}
            items={ROWS.map((r) => ({ key: r.port, label: r.port, value: r.otd, tone: tone(r.otd), note: `${fmtInt(r.teus)} TEUs` }))}
          />
        </Card>
        <Card title="StackedBar" subtitle="Canais de parametrização">
          <StackedBar
            label="Canais de parametrização"
            segments={[
              { key: 'verde', label: 'Verde', value: 412, tone: 'good' },
              { key: 'amarelo', label: 'Amarelo', value: 58, tone: 'warn' },
              { key: 'vermelho', label: 'Vermelho', value: 21, tone: 'bad' },
              { key: 'cinza', label: 'Cinza', value: 4, tone: 'ref' },
            ]}
          />
        </Card>
        <Card title="DonutLite e Sparkline" subtitle="Participação (≤ 4 fatias) e tendência">
          <DonutLite
            label="Participação de Itajaí na exportação de SC"
            centerLabel="de SC"
            format={(v) => `US$ ${fmtDec(v, 1)} bi`}
            slices={[
              { label: 'Itajaí', value: 4.2, tone: 'good' },
              { label: 'São Francisco do Sul', value: 2.9, tone: 'warn' },
              { label: 'Outros', value: 1.6, tone: 'ref' },
            ]}
          />
          <div className={styles.sparkRow}>
            <span>OTD 11 meses</span>
            <Sparkline label="OTD nos últimos 11 meses" values={OTD} tone="warn" format={(v) => fmtPct(v, 0)} />
          </div>
        </Card>
      </div>

      <Card title="DataTable" subtitle="Clique no cabeçalho para ordenar; vira blocos abaixo de 600 px">
        <DataTable caption="Desempenho por rota (ordenável)" captionHidden columns={COLUMNS} rows={ROWS} rowKey={(r) => r.port} initialSort={{ key: 'teus', dir: 'desc' }} />
      </Card>
    </div>
  );
}
