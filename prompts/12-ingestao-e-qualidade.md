# Prompt 12 — Ingestão agendada, qualidade de dados, frescor e alertas

## Objetivo
Orquestrar as fontes em horários certos, medir a saúde dos dados e avisar a operação sobre contêineres em risco.

## Leia antes
ADR 0003, `docs/ARCHITECTURE.md` (fluxo de dados), skill `testes`, agente `data-auditor`.

## Tarefas
1. `pnpm ingest --source=<fonte>|all` (CLI com `tsx`), código de saída ≠ 0 em falha.
2. GitHub Actions `ingest.yml`: BCB dias úteis 14:00 BRT; Comex Stat diário 07:00 (só ingere se `lastUpdate` mudou);
   ANTAQ semanal; Siscomex a cada 30 min 08:00–19:00 em dias úteis (só se `SISCOMEX_ENABLED`); alertas de hora em hora.
   Cron em UTC com comentário do horário de Brasília. `concurrency` por fonte para não sobrepor execuções.
3. `src/jobs/quality/*`: regras com severidade, gravando em `data_quality_issues`:
   ordem temporal (atd<ata<delivered; discharged<gate_out<empty_returned), contêiner sem embarque, duplicidade,
   demurrage faturada × calculada com diferença > 1 dia, fonte atrasada (sem ingestão além do esperado), valores negativos.
4. `src/jobs/freshness.ts`: SLA por fonte (BCB 1 dia útil, Comex Stat 40 dias, ANTAQ 120 dias, Siscomex 2 h, CSV 7 dias).
5. `src/jobs/alerts.ts`: contêineres com `free_days_remaining ≤ ALERT_THRESHOLD` → e-mail (Resend) e/ou Teams (webhook),
   agrupado por armador/terminal, sem repetir o mesmo alerta no mesmo dia (`alerts_sent`).

## Testes obrigatórios
```ts
// src/jobs/quality/rules.test.ts
import { checkTemporalOrder } from './rules';
it('aponta gate-out antes da descarga', () => {
  const issues = checkTemporalOrder([{ container_no: 'X', discharged_at: '2026-11-10T10:00:00-03:00', gate_out_at: '2026-11-09T10:00:00-03:00' } as never]);
  expect(issues[0]).toMatchObject({ rule: 'temporal_order', severity: 'error', ref: 'X' });
});
```
```ts
// src/jobs/freshness.test.ts
import { freshness } from './freshness';
it('marca BCB atrasado após 1 dia útil', () => {
  expect(freshness('bcb', { lastSuccess: '2026-11-20T14:00:00-03:00', now: '2026-11-24T15:00:00-03:00' }).status).toBe('late');
});
it('considera fim de semana para BCB', () => {
  expect(freshness('bcb', { lastSuccess: '2026-11-20T14:00:00-03:00', now: '2026-11-22T15:00:00-03:00' }).status).toBe('ok');
});
```
```ts
// src/jobs/alerts.test.ts
import { createTestDb } from '@/db/testing';
it('envia um alerta por contêiner por dia e agrupa por armador', async () => {
  const db = await createTestDb(); /* seed com 3 contêineres em risco, 2 do armador A */
  const sent: unknown[] = []; const notify = async (m: unknown) => { sent.push(m); };
  await runAlerts(db, { now: '2026-11-24T09:00:00-03:00', notify });
  await runAlerts(db, { now: '2026-11-24T10:00:00-03:00', notify });
  expect(sent).toHaveLength(2); // A e outro armador, sem repetir na segunda execução
});
```
```ts
// src/jobs/runner.test.ts
it('grava ingestion_runs com erro mascarado quando a fonte falha', async () => { /* fonte que lança com CNPJ na mensagem */ });
```

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(jobs): scheduled ingestion, data quality, freshness and free-time alerts`.
