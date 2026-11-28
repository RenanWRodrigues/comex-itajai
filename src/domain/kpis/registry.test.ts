import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { container, NOV, ship } from '../testing/builders';
import { computeKpi, getKpi, isKpiId, kpiIds, kpis } from './registry';

const dir = join(process.cwd(), 'src', 'domain', 'kpis');
const doc = readFileSync(join(process.cwd(), 'docs', 'KPIS.md'), 'utf8');

describe('registry de KPIs', () => {
  it('tem os 26 KPIs (25 do prompt 04 + tempo atracado), cada um com arquivo próprio e teste', () => {
    expect(kpiIds).toHaveLength(26);
    const files = new Set(readdirSync(dir));
    for (const id of kpiIds) {
      expect(files.has(`${id}.ts`), `${id}.ts`).toBe(true);
      expect(files.has(`${id}.test.ts`), `${id}.test.ts`).toBe(true);
    }
  });

  it('o id do meta é a chave do registro', () => {
    for (const id of kpiIds) expect(kpis[id].meta.id).toBe(id);
  });

  it('todo KPI está documentado em docs/KPIS.md', () => {
    for (const id of kpiIds) expect(doc, id).toContain(`\`${id}\``);
  });

  it('metas percentuais ficam entre 0 e 1', () => {
    for (const id of kpiIds) {
      const { target, unit } = kpis[id].meta;
      if (target === null || unit !== 'pct') continue;
      expect(target).toBeGreaterThan(0);
      expect(target).toBeLessThanOrEqual(1);
    }
  });

  it('computeKpi entrega a cada KPI a lista do seu tipo', () => {
    const inputs = {
      shipments: [ship({ promised_date: '2026-11-10', delivered_at: '2026-11-10T10:00:00-03:00' })],
      containers: [container({ discharged_at: '2026-11-20T08:00:00-03:00' })],
    };
    const opts = { ...NOV, today: '2026-11-30T12:00:00-03:00' };
    expect(computeKpi('otd', inputs, opts).value).toBe(1);
    expect(computeKpi('containers_at_risk', inputs, opts).value).toBe(1);
    expect(computeKpi('fob', inputs, opts).value).toBeNull(); // no comex rows given
  });

  it('reconhece ids válidos', () => {
    expect(isKpiId('otif')).toBe(true);
    expect(isKpiId('toString')).toBe(false);
    expect(getKpi('hhi').meta.unit).toBe('index');
  });
});
