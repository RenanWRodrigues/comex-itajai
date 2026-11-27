---
name: siscomex
description: Use ao trabalhar na integração com o Portal Único Siscomex (DUIMP, DI, DU-E, presença de carga), em autenticação com certificado digital ou em qualquer dado aduaneiro da empresa.
---

# Integração com o Portal Único Siscomex

Regras (também em `docs/DATA_SOURCES.md` §4 e `docs/SECURITY.md`):
1. Feature flag `SISCOMEX_ENABLED`. Desligado → usar `src/connectors/siscomex/fake.ts` (dados simulados coerentes com o seed).
2. Autenticação: `POST /portal/api/autenticar` com mTLS (certificado ICP-Brasil carregado de `SISCOMEX_PFX_BASE64`
   + `SISCOMEX_PFX_PASSWORD` em `https.Agent({ pfx, passphrase })`) e header `Role-Type`. Guardar `Set-Token` e
   `X-CSRF-Token` em memória; reutilizar por até 55 min.
3. **Nunca** autenticar duas vezes em menos de 60 s (o Portal rejeita). Implementar `AuthGate` com mutex + relógio injetável.
4. Consultas em fila serial com limite por minuto configurável (`SISCOMEX_MAX_RPM`), respeitando o limite de
   consultas automatizadas à DUIMP publicado pelo Siscomex.
5. 401/403 → descartar token e reautenticar **uma** vez (respeitando os 60 s); persistindo, abortar o job e registrar.
6. Logs mascaram número da declaração, CNPJ/CPF e headers.
7. Ambiente: `SISCOMEX_BASE_URL` (`https://val.portalunico.siscomex.gov.br` em homologação).
8. Endpoints e campos exatos: Swagger em `https://docs.portalunico.siscomex.gov.br`. Grave fixtures anonimizadas.

Implementação (prompt 10): `config.ts` (variáveis), `auth.ts` (AuthGate), `mtls.ts` (undici Agent + fetch),
`client.ts` (fila serial, 401/403 → reautentica uma vez), `endpoints.ts` (`DuimpPortal`: versão vigente e dados gerais),
`map.ts` (datas de canal/desembaraço = primeira observação), `fake.ts` (mesma interface, modo padrão),
`src/jobs/siscomex.ts` (cada modo só toca suas próprias declarações). Detalhes em `docs/DATA_SOURCES.md` §4.

Testes mínimos (`src/connectors/siscomex/*.test.ts`): reutiliza token dentro de 55 min; não autentica antes de 60 s
mesmo com chamadas concorrentes; reautentica após 401; mascara dados no log; fake gera canais coerentes com
`docs/KPIS.md` (verde ~85%).
