'use client';

import { useMemo } from 'react';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Legend } from '@/components/ui/Legend';
import { Pill } from '@/components/ui/Pill';
import { Table, type Column } from '@/components/ui/Table';
import { otdColor } from '@/components/ui/tokens';
import { Globe } from '@/components/charts3d/Globe';
import { Bars3D } from '@/components/charts3d/Bars3D';
import { Surface3D } from '@/components/charts3d/Surface3D';
import { fmtDec, fmtInt, fmtPct, fmtUsd } from '@/domain/format';
import type { BarCell, GlobeBar, GlobeRoute } from '@/lib/lite3d';
import { CARRIERS, DEMURRAGE, ITAJAI, MONTHS, PORTS, STAGES, STAGE_DAYS, WEEKS } from './demo-data';
import styles from './demo3d.module.css';

const otdTone = (otd: number) => (otd >= 0.9 ? 'good' : otd >= 0.8 ? 'warn' : 'bad');

type PortRow = (typeof PORTS)[number];
const portColumns: Column<PortRow>[] = [
  { key: 'name', header: 'Porto' },
  { key: 'teus', header: 'TEUs', numeric: true, render: (r) => fmtInt(r.teus) },
  { key: 'transit', header: 'Trânsito contratado', numeric: true, render: (r) => `${fmtInt(r.transit)} dias` },
  { key: 'otd', header: 'OTD', numeric: true, render: (r) => <Pill tone={otdTone(r.otd)}>{fmtPct(r.otd, 0)}</Pill> },
];

type MatrixRow = { name: string; values: number[] };
const matrixColumns = (heads: readonly string[], fmt: (v: number) => string): Column<MatrixRow>[] => [
  { key: 'name', header: '' },
  ...heads.map((h, i) => ({ key: h, header: h, numeric: true, render: (r: MatrixRow) => fmt(r.values[i] ?? 0) })),
];

export function Demo3D() {
  const maxTeus = Math.max(...PORTS.map((p) => p.teus));
  const routes = useMemo<GlobeRoute[]>(
    () =>
      PORTS.map((p) => ({
        path: [ITAJAI, ...p.via, p.c],
        color: otdColor(p.otd),
        width: 1 + (p.teus / maxTeus) * 2.5,
        h: 0.03,
        period: 2.5 + p.transit / 12,
      })),
    [maxTeus],
  );
  const bars = useMemo<GlobeBar[]>(
    () =>
      PORTS.map((p) => ({
        id: p.locode,
        c: p.c,
        h: 0.06 + (p.teus / maxTeus) * 0.32,
        color: otdColor(p.otd),
        label: p.name,
        tip: { title: p.name, lines: [`${fmtInt(p.teus)} TEUs · OTD ${fmtPct(p.otd, 0)}`, `Trânsito contratado ${p.transit} dias`] },
      })),
    [maxTeus],
  );
  const origin = useMemo(() => ({ c: ITAJAI, label: 'Itajaí', tip: { title: 'Itajaí–Navegantes', lines: ['origem e destino das rotas'] } }), []);
  const cells = useMemo<BarCell[]>(() => DEMURRAGE.flatMap((row, i) => row.map((v, j) => ({ i, j, v }))), []);
  const top = [...PORTS].sort((a, b) => b.teus - a.teus)[0]!;

  return (
    <DashboardShell
      section="Motor 3D"
      subtitle="Globo, barras e superfície · só em desenvolvimento"
      headline="Rotas, demurrage e prazos em 3D, sem WebGL"
      highlight="3D"
      lede="Arraste para girar; use +, −, Centralizar e Pausar. Os valores exatos estão nas tabelas."
      source="sim"
    >
      <div className={styles.row}>
        <Card title="Rotas marítimas de Itajaí" subtitle="Espessura = TEUs · cor = OTD da rota">
          <Legend
            items={[
              { label: 'OTD ≥ 90%', swatch: 'cy' },
              { label: '80–90%', swatch: 'vi' },
              { label: '< 80%', swatch: 'mg' },
            ]}
          />
          <Globe
            routes={routes}
            bars={bars}
            origin={origin}
            center={[-30, -8]}
            label={`Rotas marítimas de Itajaí: ${PORTS.length} rotas; maior volume ${top.name} com ${fmtInt(top.teus)} TEUs`}
          />
        </Card>
        <Card title="Desempenho por rota" subtitle="Mesmos valores do globo">
          <Table caption="Desempenho por rota" captionHidden columns={portColumns} rows={PORTS} rowKey={(r) => r.locode} />
        </Card>
      </div>

      <div className={styles.row}>
        <Card title="Demurrage por armador e mês" subtitle="US$ mil · cor e altura pelo valor">
          <Bars3D
            x={CARRIERS.map((c) => c.replace('Armador ', 'Arm. '))}
            y={MONTHS}
            cells={cells}
            label="Demurrage por armador e mês, de junho a novembro; valores na tabela ao lado"
            tip={(c) => ({ title: `${CARRIERS[c.i]} · ${MONTHS[c.j]}/26`, lines: [fmtUsd(c.v * 1000)] })}
          />
        </Card>
        <Card title="Demurrage (tabela)" subtitle="US$ mil">
          <Table
            caption="Demurrage por armador e mês"
            captionHidden
            columns={matrixColumns(MONTHS, (v) => fmtDec(v))}
            rows={CARRIERS.map((name, i) => ({ name, values: DEMURRAGE[i]! }))}
            rowKey={(r) => r.name}
          />
        </Card>
      </div>

      <div className={styles.row}>
        <Card title="Onde o prazo incha" subtitle="Dias médios por etapa e semana">
          <Surface3D
            x={WEEKS}
            y={STAGES}
            grid={STAGE_DAYS}
            label="Superfície de dias médios por etapa e semana; a parametrização e a liberação incham no meio do período"
            tip={(q) => ({ title: `${STAGES[q.j]} · ${WEEKS[q.i]}`, lines: [`${fmtDec(q.value)} dias (média do trecho)`] })}
          />
        </Card>
        <Card title="Etapas por semana" subtitle="Dias médios">
          <Table
            caption="Etapas por semana"
            captionHidden
            columns={matrixColumns(WEEKS, (v) => fmtDec(v))}
            rows={STAGES.map((name, j) => ({ name, values: STAGE_DAYS[j]! }))}
            rowKey={(r) => r.name}
          />
        </Card>
      </div>
    </DashboardShell>
  );
}
