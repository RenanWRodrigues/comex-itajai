# Prompt 01 — Bootstrap do repositório, ferramentas e esteira de testes

## Objetivo
Criar o esqueleto do app com toda a infraestrutura de qualidade funcionando **antes** de qualquer funcionalidade.

## Leia antes
`CLAUDE.md`, `docs/ARCHITECTURE.md` (camadas), `docs/TESTING.md`, skill `testes`.

## Tarefas
1. `pnpm create next-app` com TypeScript, App Router, ESLint, `src/`, alias `@/*`; sem Tailwind (usaremos CSS Modules + tokens).
2. `tsconfig`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.
3. Dependências: `zod`, `date-fns`, `date-fns-tz`, `drizzle-orm`, `@electric-sql/pglite`, `postgres`, `d3-scale`, `d3-shape`,
   `d3-array`, `topojson-client`, `world-atlas`, `server-only`.
   Dev: `vitest`, `@vitest/coverage-v8`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`,
   `jsdom`, `msw`, `fast-check`, `@playwright/test`, `@axe-core/playwright`, `vitest-canvas-mock`, `drizzle-kit`, `tsx`,
   `dependency-cruiser`, `prettier`.
4. Scripts no `package.json` exatamente como em `CLAUDE.md` (dev, lint, typecheck, test, test:watch, test:e2e, test:visual,
   test:live, db:generate, db:migrate, seed:sim, ingest, fixtures:record).
5. Vitest com 3 projetos: `unit` (node), `dom` (jsdom, arquivos `*.test.tsx`), `live` (só `tests/live`, desabilitado por padrão).
   Cobertura v8 com limites de `docs/TESTING.md` (thresholds por pasta).
6. Playwright: projetos `chromium` e `mobile` (Pixel 7), `webServer` com `pnpm dev`, pasta `e2e/`, snapshots em `e2e/__screenshots__`.
7. `dependency-cruiser` com as regras de camadas da tabela de `docs/ARCHITECTURE.md`.
8. `.env.example` com: `DATABASE_URL`, `APP_URL`, `AUTH_SECRET`, `ALLOWED_EMAIL_DOMAINS`, `COMEXSTAT_BASE_URL`,
   `SISCOMEX_ENABLED=false`, `SISCOMEX_BASE_URL`, `SISCOMEX_ROLE_TYPE`, `SISCOMEX_PFX_BASE64`, `SISCOMEX_PFX_PASSWORD`,
   `SISCOMEX_MAX_RPM`, `ALERT_TEAMS_WEBHOOK`, `RESEND_API_KEY`, `DATA_RETENTION_MONTHS`.
9. GitHub Actions `ci.yml` (lint → typecheck → test com cobertura → build → e2e/a11y/visual) e `nightly.yml` (test:live, 03:00 BRT).
10. Página inicial provisória "Ylumora Comex Itajaí — em construção".

## Testes obrigatórios
```ts
// tests/smoke.test.ts
import { describe, it, expect } from 'vitest';
describe('ambiente de testes', () => {
  it('roda no fuso de São Paulo quando TZ é configurado', () => {
    expect(process.env.TZ).toBe('America/Sao_Paulo'); // defina TZ no vitest.config (env)
  });
});
```
```ts
// tests/architecture.test.ts — falha se uma camada importar o que não pode
import { execSync } from 'node:child_process';
import { it, expect } from 'vitest';
it('respeita as regras de camadas', () => {
  const out = execSync('pnpm depcruise src --config .dependency-cruiser.cjs --output-type err', { encoding: 'utf8' });
  expect(out).not.toMatch(/error/i);
});
```
```ts
// e2e/smoke.spec.ts
import { test, expect } from '@playwright/test';
test('home abre sem erros de console', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByText(/Ylumora Comex Itajaí/)).toBeVisible();
  expect(errors).toEqual([]);
});
```

## Critérios de aceite
- `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` verdes localmente e no CI.
- Importar `src/db` dentro de `src/domain` faz o teste de arquitetura falhar (teste manual, depois desfaça).

## Não faça
Não instale bibliotecas de gráfico 3D/WebGL, Tailwind ou UI kits. Não crie páginas de dashboard ainda.

## Ao terminar
Siga a skill `definicao-de-pronto`. Commit: `chore: bootstrap app, tooling and test harness`.
