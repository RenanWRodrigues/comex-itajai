# Prompt 21 — Deploy, ambientes e operação

## Tarefas
1. **Ambientes**: `preview` (PR, PGlite + seed simulado), `staging` (Neon branch, fontes públicas reais, Siscomex em validação
   se configurado), `production` (Neon, todas as fontes).
2. **Vercel**: projeto, variáveis por ambiente, região `gru1` (São Paulo), `pnpm db:migrate` no build de staging/produção
   (com trava para não rodar migração destrutiva sem aprovação).
3. **GitHub Actions**: `ingest.yml` usando secrets do ambiente; `nightly.yml` (test:live + abre issue se contrato quebrar);
   proteção da branch `main` exigindo CI verde.
4. **Observabilidade**: logs estruturados (Vercel), `ingestion_runs` + `/fontes`, alerta no Teams quando uma ingestão falhar
   2× seguidas ou uma fonte passar do SLA.
5. **Backups**: Neon point-in-time + export semanal das tabelas operacionais (criptografado).
6. **Primeira carga**: script `pnpm bootstrap:prod` → migrações, portos/rotas, Comex Stat (36 meses), ANTAQ (2 anos),
   PTAX (3 anos); idempotente.
7. Checklist de go-live no `docs/RUNBOOK.md` (certificado instalado, domínios permitidos, alertas testados, dados reais
   substituindo o seed, selo "exemplo" sumiu).

## Testes obrigatórios
```ts
// tests/deploy/env.test.ts
import { envSchema } from '@/lib/env';
it('falha cedo quando variável obrigatória falta em produção', () => {
  expect(() => envSchema.parse({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
});
it('aceita SISCOMEX desligado sem certificado', () => {
  expect(() => envSchema.parse({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x', AUTH_SECRET: 'y', ALLOWED_EMAIL_DOMAINS: 'a.com', SISCOMEX_ENABLED: 'false' })).not.toThrow();
});
```
```ts
// e2e/staging.smoke.spec.ts (roda contra a URL de staging após deploy)
test('health ok e torre carrega com dados reais', async ({ page, request }) => {
  expect((await request.get('/api/health')).ok()).toBe(true);
  await loginAs(page, 'viewer'); await page.goto('/');
  await expect(page.getByText('exemplo')).toHaveCount(0);
});
```

## Ao terminar
Skill `definicao-de-pronto`. Commit: `chore(deploy): environments, schedules, observability and runbook`.
Entregue ao usuário um resumo final com URLs, o que está ao vivo, o que depende dele (certificado, e-mails, webhooks) e próximos passos.
