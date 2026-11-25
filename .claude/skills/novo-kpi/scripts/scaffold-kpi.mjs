#!/usr/bin/env node
// Uso: node scaffold-kpi.mjs <id> "<Nome>" <pct|days|usd|count> <higher|lower>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [id, name, unit = 'pct', better = 'higher'] = process.argv.slice(2);
if (!id || !name || !/^[a-z][a-z0-9_]*$/.test(id)) {
  console.error('Uso: node scaffold-kpi.mjs <id_snake_case> "<Nome>" <pct|days|usd|count> <higher|lower>');
  process.exit(1);
}
if (!['pct', 'days', 'usd', 'count'].includes(unit) || !['higher', 'lower'].includes(better)) {
  console.error('unit deve ser pct|days|usd|count e better deve ser higher|lower'); process.exit(1);
}
const dir = join(process.cwd(), 'src', 'domain', 'kpis');
mkdirSync(dir, { recursive: true });
const camel = id.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const file = join(dir, `${id}.ts`), test = join(dir, `${id}.test.ts`), reg = join(dir, 'registry.ts');
if (existsSync(file)) { console.error(`Já existe: ${file}`); process.exit(1); }

writeFileSync(file, `import type { KpiOpts, KpiResult, ShipmentRow } from '../types';

export const meta = {
  id: '${id}',
  name: '${name.replace(/'/g, "\\'")}',
  unit: '${unit}',
  better: '${better}',
  target: null as number | null, // defina a meta padrão
  refDate: 'promised_date', // ajuste conforme docs/KPIS.md
} as const;

/** Fórmula: ver docs/KPIS.md (${id}). Função pura: sem I/O. */
export function compute(rows: ShipmentRow[], opts: KpiOpts): KpiResult {
  void opts;
  if (rows.length === 0) return { value: null, n: 0 };
  throw new Error('TODO: implementar ${id}');
}
`);

writeFileSync(test, `import { describe, it, expect } from 'vitest';
import { compute, meta } from './${id}';

describe('${id}', () => {
  it('devolve null quando não há linhas', () => {
    expect(compute([], { from: '2026-11-01', to: '2026-11-30' }).value).toBeNull();
  });

  it.todo('vetor 1 de docs/KPIS.md');
  it.todo('vetor 2 de docs/KPIS.md');

  it('tem meta consistente', () => {
    expect(meta.id).toBe('${id}');
  });
});
`);

const line = `import * as ${camel} from './${id}';`;
let src = existsSync(reg) ? readFileSync(reg, 'utf8') : `// registry gerado — não edite a lista à mão sem manter a ordem\nexport const kpis = {\n} as const;\n`;
if (!src.includes(line)) {
  src = line + '\n' + src;
  src = src.replace(/export const kpis = \{\n/, `export const kpis = {\n  ${id}: ${camel},\n`);
  writeFileSync(reg, src);
}
console.log(`KPI ${id} criado:\n  ${file}\n  ${test}\n  registrado em ${reg}`);
