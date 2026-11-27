/**
 * Records real API responses as test fixtures (`pnpm fixtures:record --source=<fonte>`). Each connector lists
 * what to call in `src/connectors/<fonte>/record.ts` (exporting `plan`). Every response is anonymised, checked
 * for leftover credentials and written as pretty JSON to tests/fixtures/<fonte>/<caso>.json.
 * Review the files before committing (CLAUDE.md).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createLogger, type Logger } from '../log';
import { anonymize, leftoverSecrets, type AnonymizeOpts } from './anonymize';

export type FixtureCase = {
  /** File name without extension: [a-z0-9-]. */
  name: string;
  fetch: () => Promise<unknown>;
};

export type RecordPlan = {
  source: string;
  /** The source returns the company's own data (Siscomex): recording needs explicit consent. */
  realData?: boolean;
  cases: FixtureCase[];
  /**
   * Generic anonymisation options, or `false` for public statistics: their large figures (e.g. an 11-digit FOB)
   * look like CPF/CNPJ and would be scrambled. The credential check still runs.
   */
  anonymize?: AnonymizeOpts | false;
  /** Extra source-specific anonymisation applied after the generic one. */
  postProcess?: (data: unknown, caseName: string) => unknown;
};

export type RecordOpts = {
  outDir: string;
  /** --i-understand-real-data */
  confirmRealData?: boolean;
  /** Only these cases (default: all). */
  only?: readonly string[];
  log?: Logger;
};

export const REAL_DATA_FLAG = '--i-understand-real-data';

export async function recordFixtures(plan: RecordPlan, opts: RecordOpts): Promise<{ written: string[] }> {
  const log = (opts.log ?? createLogger()).child({ component: 'fixtures', source: plan.source });
  if (plan.realData && !opts.confirmRealData) {
    throw new Error(
      `A fonte ${plan.source} devolve dados reais da empresa. Grave só se for indispensável, revise a anonimização e rode de novo com ${REAL_DATA_FLAG}.`,
    );
  }
  const cases = opts.only?.length ? plan.cases.filter((c) => opts.only!.includes(c.name)) : plan.cases;
  if (!cases.length) throw new Error(`Nenhum caso para gravar em ${plan.source}.`);
  await mkdir(opts.outDir, { recursive: true });

  const written: string[] = [];
  for (const c of cases) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(c.name)) throw new Error(`Nome de caso inválido: ${c.name}`);
    const raw = await c.fetch();
    let data = plan.anonymize === false ? raw : anonymize(raw, plan.anonymize);
    if (plan.postProcess) data = plan.postProcess(data, c.name);
    const json = `${JSON.stringify(data, null, 2)}\n`;
    const leaks = leftoverSecrets(json);
    if (leaks.length) throw new Error(`Fixture ${c.name} não foi gravada: ainda contém ${leaks.join(', ')}.`);
    const file = join(opts.outDir, `${c.name}.json`);
    await writeFile(file, json, 'utf8');
    written.push(file);
    log.info('fixture gravada', { case: c.name, bytes: json.length });
  }
  return { written };
}
