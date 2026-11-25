# Prompt 20 — Qualidade final: acessibilidade, desempenho, segurança e documentação

## Tarefas
1. **A11y**: `e2e/a11y.spec.ts` cobrindo todas as páginas (desktop e mobile); navegação só por teclado em filtros,
   tabelas e controles 3D; leitores de tela recebem resumo do 3D e tabela equivalente.
2. **Desempenho**: Lighthouse CI (`@lhci/cli`) nas páginas principais com orçamento: Performance ≥ 85 (desktop),
   LCP < 2,5 s, CLS < 0,05, JS da página < 250 KB gz; frame do globo < 16 ms médio (medido no prompt 03).
3. **Segurança**: cabeçalhos (CSP sem `unsafe-eval`, `frame-ancestors 'none'`, HSTS); `pnpm audit` sem altas;
   teste que procura segredos no bundle (`.next/static`) e nas fixtures; rate limit nas rotas de API (por usuário).
4. **Mutação** (opcional, recomendado): Stryker em `src/domain` com pontuação ≥ 70%.
5. **Documentação**: `README.md` (visão, prints, como rodar, como importar CSV, como configurar Siscomex), `docs/RUNBOOK.md`
   (o que fazer quando uma fonte falha, como reprocessar, como rotacionar certificado), atualizar `CLAUDE.md` se algo mudou.

## Testes obrigatórios
```ts
// tests/security/bundle.test.ts (roda após `pnpm build`)
import { globSync } from 'glob'; import { readFileSync } from 'node:fs';
it('bundle do cliente não contém segredos nem URLs de APIs privadas', () => {
  for (const f of globSync('.next/static/**/*.js')) {
    const s = readFileSync(f, 'utf8');
    expect(s).not.toMatch(/SISCOMEX_PFX|AUTH_SECRET|RESEND_API_KEY|portalunico\.siscomex|BEGIN CERTIFICATE/);
  }
});
```
```ts
// e2e/headers.spec.ts
test('cabeçalhos de segurança', async ({ request }) => {
  const r = await request.get('/login');
  expect(r.headers()['content-security-policy']).not.toMatch(/unsafe-eval/);
  expect(r.headers()['x-frame-options'] ?? r.headers()['content-security-policy']).toMatch(/DENY|frame-ancestors 'none'/);
});
```
```js
// lighthouserc.js — assert: categories:performance >= 0.85, largest-contentful-paint <= 2500, cumulative-layout-shift <= 0.05
```

## Ao terminar
Skill `definicao-de-pronto` completa (todas as páginas). Commit: `chore(quality): a11y, performance budgets, security headers and docs`.
