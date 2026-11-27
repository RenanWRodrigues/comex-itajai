---
name: conector-api
description: Use ao criar ou alterar um conector de fonte de dados externa (Comex Stat, ANTAQ, Banco Central, Siscomex ou nova API). Define a estrutura de pastas, o cliente HTTP com retry e limites, validação Zod, mapeamento para o domínio, fixtures e testes.
---

# Criar um conector

Estrutura obrigatória em `src/connectors/<fonte>/`:
```
client.ts         chamadas HTTP (usa src/lib/http/createClient) — nenhuma regra de negócio
schema.ts         schemas Zod das respostas cruas (.passthrough() só onde a fonte adiciona campos)
map.ts            converte resposta crua → tipos de domínio (puro, testável)
client.test.ts    MSW: sucesso, 429 com espera, 5xx com retry, timeout, resposta inválida
map.test.ts       fixtures → linhas de domínio esperadas
contract.test.ts  fixture gravada passa no schema (pega mudanças de formato)
testing/msw.ts    servidor MSW da fonte para os testes de ingestão
record.ts         casos de `pnpm fixtures:record` (export `plan: RecordPlan`)
```
A **ingestão** (janela incremental → valida → mapeia → upsert) fica em `src/jobs/<fonte>.ts` (+ `.test.ts` com PGlite,
rodar 2× não duplica), porque `src/connectors` não pode acessar o banco (regra verificada pelo teste de arquitetura).
Códigos descobertos vão para `ref_codes` (`src/db/repos/refCodes.ts`).

Passos
1. Descubra o formato real: `pnpm fixtures:record --source=<fonte>` → revise e anonimize `tests/fixtures/<fonte>/*.json`.
2. Escreva `schema.ts` a partir da fixture; rode `contract.test.ts`.
3. Escreva `map.ts` + `map.test.ts` (inclua linha com campo faltando e número com vírgula decimal).
4. Escreva `client.ts` usando `createClient({ baseUrl, timeoutMs, retry: { max, minDelayMs, on: [429, 502, 503, 504, 'timeout', 'network'] }, rateLimit })`
   e passe o schema Zod na chamada (`http.get(path, { schema })`). `max` = tentativas além da primeira; `Retry-After`
   é respeitado à risca; timeout e erro de rede só são repetidos se estiverem em `on`. Para gravar fixtures, crie
   `record.ts` exportando `plan: RecordPlan` (`src/lib/fixtures/recorder.ts`). Logs só via `src/lib/log.ts`.
5. Escreva `src/jobs/<fonte>.ts` com janela incremental (última data em banco − margem de segurança) e `upsert` por
   chave natural (ou substituição dos meses relidos, como no Comex Stat).
6. Registre a fonte em `src/jobs/registry.ts` e em `docs/DATA_SOURCES.md`; adicione teste ao vivo em `tests/live/<fonte>.test.ts`.

Modelos prontos: `templates/connector.client.ts.tpl`, `templates/connector.test.ts.tpl`.
Nunca: chamar API externa a partir de componente/rota de página; logar headers de autenticação; ignorar 429.
