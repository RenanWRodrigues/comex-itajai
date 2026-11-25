# Prompt 08 — Conector ANTAQ (atracações, tempos e movimentação portuária)

## Objetivo
Ingerir a base do Estatístico Aquaviário para medir espera, tempo atracado e movimentação no complexo
Itajaí–Navegantes e portos de comparação.

## Leia antes
`docs/DATA_SOURCES.md` §2, skill `conector-api`.

## Tarefas
1. Na página `https://web3.antaq.gov.br/ea/sense/download.html#pt`, identifique os arquivos anuais disponíveis e o padrão
   de URL; registre em `docs/DATA_SOURCES.md` (nomes de arquivo, separador, encoding, colunas).
   **Pare e peça confirmação** se não houver download direto estável.
2. `client.ts`: `listAvailable()` e `downloadYear(year)` como stream (zip). Use `unzipper` ou `fflate` em stream.
3. `parse.ts`: parser de texto delimitado por `;`, detecção de encoding (UTF-8 com BOM / Latin-1), decimal com vírgula,
   datas `dd/MM/yyyy HH:mm:ss`. Streaming linha a linha (arquivos grandes).
4. `map.ts`: atracações → `port_calls` (porto, terminal/berço, tipo de navegação, chegada, atracação, início/fim de operação,
   desatracação, carga conteinerizada em TEUs/toneladas quando disponível). Calcule `wait_hours = atracação − chegada`.
5. Filtro por portos de interesse configurável (`PORTS_OF_INTEREST`: Itajaí, Navegantes, Itapoá, São Francisco do Sul,
   Paranaguá, Santos, Rio Grande).
6. `ingest.ts`: ano corrente + anterior; upsert por id de atracação; `ingestion_runs`.

## Testes obrigatórios
```ts
// src/connectors/antaq/parse.test.ts
import { parseDelimited } from './parse';
it('lê ; com decimal brasileiro e Latin-1', async () => {
  const buf = Buffer.from('IDAtracacao;Porto Atracação;Data Chegada;TEU\n1;Itajaí;01/11/2026 08:00:00;1.234,5\n', 'latin1');
  const rows = []; for await (const r of parseDelimited(buf)) rows.push(r);
  expect(rows[0]).toMatchObject({ IDAtracacao: '1', 'Porto Atracação': 'Itajaí' });
});
it('remove BOM UTF-8 do cabeçalho', async () => { /* buffer com ﻿ no início */ });
```
```ts
// src/connectors/antaq/map.test.ts
import { mapAtracacao } from './map';
it('calcula espera em horas no fuso de São Paulo', () => {
  const r = mapAtracacao({ IDAtracacao: '9', 'Porto Atracação': 'Itajaí', 'Data Chegada': '01/11/2026 08:00:00', 'Data Atracação': '02/11/2026 20:00:00' } as never);
  expect(r.wait_hours).toBe(36);
});
it('ignora portos fora da lista de interesse', () => {
  expect(mapAtracacao({ IDAtracacao: '1', 'Porto Atracação': 'Manaus' } as never, { ports: ['Itajaí'] })).toBeNull();
});
```
```ts
// src/connectors/antaq/ingest.test.ts — zip de fixture pequeno em tests/fixtures/antaq/mini-2026.zip servido via MSW;
// verifica contagem por porto e idempotência (rodar 2×).
```
**Ajuste os nomes das colunas dos testes aos nomes reais** encontrados no passo 1.

## Critérios de aceite
`/porto` (prompt 16) consegue mostrar espera média mensal por porto. Ingestão de um ano completo < 5 min em CI.

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(connectors): ANTAQ port calls ingestion`.
