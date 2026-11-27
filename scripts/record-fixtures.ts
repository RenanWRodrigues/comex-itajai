// pnpm fixtures:record --source=<fonte> [--case=a,b] [--i-understand-real-data]
// Calls the endpoints listed in src/connectors/<fonte>/record.ts (export `plan`), anonymises the responses and
// writes tests/fixtures/<fonte>/*.json. Needs network. REVIEW the files before committing.
// Siscomex returns the company's real data: refused unless --i-understand-real-data.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { recordFixtures, REAL_DATA_FLAG, type RecordPlan } from '../src/lib/fixtures/recorder';
import { isSourceId, registry, SOURCE_IDS } from '../src/jobs/registry';
import { arg, main } from './_db';

void main(async () => {
  const source = arg('source');
  if (!source || !isSourceId(source)) throw new Error(`informe --source=${SOURCE_IDS.join('|')}`);
  const file = join(process.cwd(), 'src', 'connectors', source, 'record.ts');
  if (!existsSync(file)) {
    const job = registry[source];
    throw new Error(
      `${source} ainda não tem src/connectors/${source}/record.ts${job.available ? '' : job.blocked ? `: ${job.blocked}` : ` (chega no prompt ${job.prompt})`}.`,
    );
  }
  const { plan } = (await import(pathToFileURL(file).href)) as { plan: RecordPlan };
  const only = arg('case')?.split(',').filter(Boolean);
  const { written } = await recordFixtures(plan, {
    outDir: join(process.cwd(), 'tests', 'fixtures', source),
    confirmRealData: process.argv.includes(REAL_DATA_FLAG),
    ...(only ? { only } : {}),
  });
  console.log(`${written.length} fixture(s) gravada(s). Revise antes de commitar:\n${written.map((f) => `  ${f}`).join('\n')}`);
});
