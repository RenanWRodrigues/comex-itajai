# Prompt 10 — Conector Portal Único Siscomex (DUIMP, DI, DU-E)

## Objetivo
Trazer registro, canal de parametrização e desembaraço das declarações **da própria empresa**, com autenticação
segura por certificado digital, respeitando as regras do Portal Único. Funcionar em modo simulado por padrão.

## Leia antes
Skill `siscomex`, `docs/DATA_SOURCES.md` §4, `docs/SECURITY.md`, ADR 0004.

## Tarefas
1. `auth.ts`: `AuthGate` com mutex, relógio injetável e estado `{ token, csrf, obtainedAt, lastAttemptAt }`:
   - `getSession()` reutiliza sessão com idade < 55 min;
   - autentica via `POST {base}/portal/api/autenticar` com `https.Agent({ pfx, passphrase })` e header `Role-Type`;
   - nunca inicia autenticação se `now − lastAttemptAt < 60 s` (aguarda);
   - lê `Set-Token` e `X-CSRF-Token` dos headers.
2. `client.ts`: requisições com `Authorization: <Set-Token>` e `X-CSRF-Token`, fila serial com limite `SISCOMEX_MAX_RPM`;
   em 401/403 invalida sessão e tenta **uma** vez.
3. `endpoints.ts`: consultas de situação de DUIMP/DI e DU-E conforme Swagger (`docs.portalunico.siscomex.gov.br`).
   **Antes de implementar**, peça ao usuário: perfil (`Role-Type`), ambiente (validação/produção) e lista de endpoints liberados.
4. `map.ts`: resposta → `customs_declarations` (número, tipo, registro, canal, data do canal, desembaraço/averbação).
5. `fake.ts`: gerador coerente com o seed (prompt 05) quando `SISCOMEX_ENABLED=false`.
6. `ingest.ts`: consulta declarações de embarques abertos ou atualizados nas últimas 72 h; upsert; `ingestion_runs`.
7. Certificado: carregado de `SISCOMEX_PFX_BASE64`/`SISCOMEX_PFX_PASSWORD` só no job; erro claro se ausente.

## Testes obrigatórios
```ts
// src/connectors/siscomex/auth.test.ts
import { describe, it, expect, vi } from 'vitest';
import { createAuthGate } from './auth';
const ok = () => ({ headers: new Headers({ 'Set-Token': 't', 'X-CSRF-Token': 'c' }), status: 200 });
describe('AuthGate', () => {
  it('reutiliza a sessão por até 55 minutos', async () => {
    let now = 0; const post = vi.fn(async () => ok());
    const gate = createAuthGate({ post, now: () => now });
    await gate.getSession(); now += 54 * 60_000; await gate.getSession();
    expect(post).toHaveBeenCalledTimes(1);
    now += 2 * 60_000; await gate.getSession(); expect(post).toHaveBeenCalledTimes(2);
  });
  it('nunca autentica duas vezes em menos de 60 s, mesmo com chamadas concorrentes', async () => {
    vi.useFakeTimers(); let now = 0; const post = vi.fn(async () => ok());
    const gate = createAuthGate({ post, now: () => now, sleep: ms => { now += ms; return vi.advanceTimersByTimeAsync(ms); } });
    await Promise.all([gate.getSession(), gate.getSession(), gate.getSession()]);
    expect(post).toHaveBeenCalledTimes(1);
    gate.invalidate(); now += 10_000; const p = gate.getSession();
    await vi.advanceTimersByTimeAsync(50_000); await p;
    expect(post).toHaveBeenCalledTimes(2); expect(now).toBeGreaterThanOrEqual(60_000);
    vi.useRealTimers();
  });
});
```
```ts
// src/connectors/siscomex/client.test.ts (MSW)
it('reautentica uma vez após 401 e repete a consulta', async () => { /* 401 → auth → 200 */ });
it('aborta após segundo 401 e registra erro mascarado', async () => { /* 401 → auth → 401 → throw */ });
it('respeita SISCOMEX_MAX_RPM', async () => { /* 10 consultas com limite 4/min levam ≥ 2 min no relógio falso */ });
```
```ts
// src/connectors/siscomex/fake.test.ts
import { fakeDeclarations } from './fake';
it('gera canais na proporção esperada e datas coerentes', () => {
  const d = fakeDeclarations({ seed: 1, n: 2000 });
  const verde = d.filter(x => x.channel === 'verde').length / d.length;
  expect(verde).toBeGreaterThan(0.8);
  d.forEach(x => { if (x.released_at) expect(new Date(x.released_at) >= new Date(x.registered_at)).toBe(true); });
});
```
```ts
// src/connectors/siscomex/security.test.ts
import { readFileSync } from 'node:fs';
import { globSync } from 'glob';
it('não há certificado, token ou CNPJ real nas fixtures', () => {
  for (const f of globSync('tests/fixtures/siscomex/**/*.json')) {
    const s = readFileSync(f, 'utf8');
    expect(s).not.toMatch(/BEGIN CERTIFICATE|Set-Token|X-CSRF-Token|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/);
  }
});
```

## Critérios de aceite
- Com `SISCOMEX_ENABLED=false`, `/prazos` funciona com dados do fake.
- Em homologação, com certificado configurado pelo usuário, `pnpm ingest --source=siscomex` grava declarações reais
  (o comando está bloqueado nas permissões do Claude Code — o usuário executa).

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(connectors): Portal Único Siscomex with safe auth gate`.
