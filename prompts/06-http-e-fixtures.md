# Prompt 06 — Cliente HTTP, gravação de fixtures e base dos conectores

## Objetivo
Um cliente HTTP único com timeout, retry exponencial com respeito a `Retry-After`, limite de taxa, cache opcional,
logs mascarados e suporte a mTLS; e a ferramenta `pnpm fixtures:record`.

## Leia antes
Skill `conector-api`, `docs/DATA_SOURCES.md` (limites), `docs/SECURITY.md` (logs).

## Tarefas
1. `src/lib/http/client.ts`: `createClient({ baseUrl, timeoutMs, retry: { max, minDelayMs, on }, rateLimit: { requestsPerMinute },
   agent?, headers? })` → `get/post/download(stream)`. Erros tipados: `HttpError(status, body)`, `TimeoutError`, `SchemaError`.
   Retry com backoff exponencial + jitter, mínimo `minDelayMs`; com header `Retry-After` (segundos ou data) espere exatamente esse valor, sem jitter.
2. `src/lib/http/ratelimit.ts`: token bucket com relógio injetável.
3. `src/lib/log.ts`: logger estruturado com `redact()` (CNPJ, CPF, números de DUIMP/DI/DU-E, `Authorization`, `X-CSRF-Token`, `Set-Token`).
4. `scripts/record-fixtures.ts` (`pnpm fixtures:record --source=…`): chama endpoints listados em
   `src/connectors/<fonte>/record.ts`, aplica `anonymize()` e salva em `tests/fixtures/<fonte>/`. Recusa rodar para
   Siscomex sem `--i-understand-real-data`.
5. `src/jobs/registry.ts` e `src/jobs/runner.ts`: executa `ingest` de uma fonte, grava `ingestion_runs` (início, fim,
   linhas, status, erro mascarado) e é usado por `pnpm ingest`.

## Testes obrigatórios
```ts
// src/lib/http/client.test.ts
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';
import { createClient } from './client';
const server = setupServer(); beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => { server.resetHandlers(); vi.useRealTimers(); }); afterAll(() => server.close());
const c = () => createClient({ baseUrl: 'https://api.test', timeoutMs: 1000, retry: { max: 3, minDelayMs: 10_000, on: [429, 503] } });
describe('http client', () => {
  it('respeita Retry-After em 429', async () => {
    vi.useFakeTimers(); let n = 0;
    server.use(http.get('https://api.test/x', () => ++n === 1 ? new HttpResponse(null, { status: 429, headers: { 'Retry-After': '12' } }) : HttpResponse.json({ ok: 1 })));
    const p = c().get('/x'); await vi.advanceTimersByTimeAsync(11_999); expect(n).toBe(1);
    await vi.advanceTimersByTimeAsync(2); await expect(p).resolves.toEqual({ ok: 1 });
  });
  it('desiste após o máximo de tentativas', async () => {
    vi.useFakeTimers(); server.use(http.get('https://api.test/x', () => new HttpResponse(null, { status: 503 })));
    const p = c().get('/x'); const assertion = expect(p).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(200_000); await assertion;
  });
  it('não tenta de novo em 400', async () => {
    let n = 0; server.use(http.get('https://api.test/x', () => { n++; return new HttpResponse('bad', { status: 400 }); }));
    await expect(c().get('/x')).rejects.toMatchObject({ status: 400 }); expect(n).toBe(1);
  });
  it('estoura timeout', async () => {
    server.use(http.get('https://api.test/x', async () => { await delay(2000); return HttpResponse.json({}); }));
    await expect(c().get('/x')).rejects.toThrow(/timeout/i);
  });
});
```
```ts
// src/lib/log.test.ts
import { redact } from './log';
it('mascara documentos e tokens', () => {
  const s = redact({ cnpj: '12.345.678/0001-90', duimp: '26BR00001234567', headers: { Authorization: 'abc', 'X-CSRF-Token': 'def' } });
  expect(JSON.stringify(s)).not.toMatch(/12\.345|26BR0000|abc|def/);
});
```
```ts
// src/lib/http/ratelimit.test.ts
import { createBucket } from './ratelimit';
it('não passa de N requisições por minuto', () => {
  let now = 0; const b = createBucket({ perMinute: 20, now: () => now });
  expect(Array.from({ length: 25 }, () => b.tryTake()).filter(Boolean)).toHaveLength(20);
  now += 3_000; expect(b.tryTake()).toBe(true);
});
```

## Critérios de aceite
Cobertura de `src/lib/http` ≥ 90%. Nenhum header sensível aparece em log (teste de snapshot do logger).

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(http): resilient client, rate limit, redacting logger and fixture recorder`.
