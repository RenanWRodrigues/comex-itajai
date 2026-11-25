/**
 * Layer rules from docs/ARCHITECTURE.md ("Camadas e responsabilidades").
 * Enforced by tests/architecture.test.ts — change the doc and this file together.
 * @type {import('dependency-cruiser').IConfiguration}
 */
// Resolved package paths under pnpm look like node_modules/.pnpm/<pkg>@<v>/node_modules/<pkg>/…
const UI_LIBS = 'node_modules/(react|react-dom|next)/';
const DB_LIBS = 'node_modules/(drizzle-orm|postgres|@electric-sql/pglite)/';

module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      comment: 'src/domain: só libs puras (date-fns, zod). Sem I/O, React, banco ou outras camadas.',
      severity: 'error',
      from: { path: '^src/domain' },
      to: {
        pathNot: ['^src/domain', 'node_modules/(date-fns|date-fns-tz|zod)/'],
      },
    },
    {
      name: 'connectors-no-db-or-ui',
      comment: 'Conectores usam lib/http e tipos do domínio; nunca banco nem React.',
      severity: 'error',
      from: { path: '^src/connectors' },
      to: {
        path: ['^src/(db|jobs|app|components)', UI_LIBS, DB_LIBS],
      },
    },
    {
      name: 'db-no-connectors',
      comment: 'Persistência depende de drizzle e domínio; nunca de conectores, jobs ou UI.',
      severity: 'error',
      from: { path: '^src/db' },
      to: { path: ['^src/(connectors|jobs|app|components)', UI_LIBS] },
    },
    {
      name: 'jobs-no-ui',
      comment: 'Jobs rodam no servidor (GitHub Actions); sem React.',
      severity: 'error',
      from: { path: '^src/jobs' },
      to: { path: ['^src/(app|components)', UI_LIBS] },
    },
    {
      name: 'api-no-connectors',
      comment: 'Rotas de API leem do banco; não chamam conectores (exceto rotas de saúde).',
      severity: 'error',
      from: { path: '^src/app/api', pathNot: '^src/app/api/health' },
      to: { path: ['^src/(connectors|jobs)', '^src/lib/http'] },
    },
    {
      name: 'ui-no-external-calls',
      comment: 'Páginas e componentes nunca chamam APIs externas nem jobs (leem do banco/API).',
      severity: 'error',
      from: { path: ['^src/app', '^src/components'], pathNot: '^src/app/api' },
      to: { path: ['^src/(connectors|jobs)', '^src/lib/http'] },
    },
    {
      name: 'components-no-db',
      comment: 'Componentes recebem dados por props; acesso a banco só em Server Components de src/app.',
      severity: 'error',
      from: { path: '^src/components' },
      to: { path: ['^src/db', DB_LIBS] },
    },
    {
      name: 'lite3d-is-standalone',
      comment: 'Motor 3D: só matemática + canvas (+ topojson-client para o mapa). Sem React, rede externa ou outras camadas.',
      severity: 'error',
      from: { path: '^src/lib/lite3d' },
      to: {
        pathNot: ['^src/lib/lite3d', 'node_modules/topojson-client/', 'node_modules/@types/topojson-(client|specification)/'],
      },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Test files and test-only helpers (testing/ folders) may import vitest and fixtures.
    exclude: { path: ['\\.test\\.tsx?$', '/testing/'] },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
  },
};
