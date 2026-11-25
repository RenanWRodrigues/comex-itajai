# Prompt 19 — Autenticação, papéis, página de fontes e navegação

## Tarefas
1. Auth.js (NextAuth v5) com login por e-mail (link mágico via Resend) e `ALLOWED_EMAIL_DOMAINS`; papéis `viewer` e `admin`
   (tabela `users`); middleware protegendo tudo exceto `/login`, `/api/health`, assets.
2. Helper de teste `loginAs(page, role)` para Playwright (cria sessão direto no banco de teste).
3. Navegação lateral/superior com as páginas: Torre, Brasil, Porto, Rotas, Prazos, Demurrage, Fontes (+ Importar para admin).
4. `/fontes`: cartão por fonte (Comex Stat, ANTAQ, BCB, Siscomex, CSV) com última execução, status, linhas, atraso vs SLA,
   últimos erros (mascarados) e problemas de qualidade abertos; botão "rodar agora" (admin) que dispara o workflow via
   GitHub API (`workflow_dispatch`, token só no servidor).
5. Página `/acesso-negado` e 404 no visual Ylumora.

## Testes obrigatórios
```ts
// e2e/auth.spec.ts
test('sem sessão redireciona para /login', async ({ page }) => { await page.goto('/demurrage'); await expect(page).toHaveURL(/\/login/); });
test('domínio não permitido é recusado', async ({ page }) => { /* e-mail @gmail.com com ALLOWED_EMAIL_DOMAINS=empresa.com.br */ });
test('viewer não vê o menu Importar', async ({ page }) => { await loginAs(page, 'viewer'); await page.goto('/'); await expect(page.getByRole('link', { name: 'Importar' })).toHaveCount(0); });
```
```ts
// e2e/fontes.spec.ts
test('mostra fonte atrasada em rosa com o SLA', async ({ page }) => { /* seed com BCB atrasado → texto "atrasada" e "SLA 1 dia útil" */ });
```
```ts
// src/app/fontes/dispatch.test.ts
it('dispara workflow só para admin e sem expor o token', async () => { /* mock fetch para api.github.com; resposta não contém token */ });
```

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(auth): email login, roles, navigation and sources page`.
