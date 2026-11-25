# Prompt 09 — Conector Banco Central (PTAX e SGS)

## Objetivo
Câmbio oficial para converter demurrage, frete e FOB em reais, e série do dólar para contexto.

## Leia antes
`docs/DATA_SOURCES.md` §3, skill `conector-api`.

## Tarefas
1. `ptax.ts`: `CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)` no Olinda, datas `'MM-DD-YYYY'`,
   `$format=json`; pegar a **última** cotação do dia (fechamento) quando houver várias.
2. `sgs.ts`: `fetchSeries(code, from, to)` quebrando automaticamente em janelas de até 10 anos; nunca usar `/ultimos/N` com N > 20.
3. `ingest.ts`: `fx_rates` (data, moeda, compra, venda, fonte) incremental desde a última data.
4. `src/domain/fx.ts`: `toBrl(amount_cents, currency, date, rates)` usando a PTAX de venda do dia ou do último dia útil anterior.

## Testes obrigatórios
```ts
// src/connectors/bcb/sgs.test.ts
import { splitWindows } from './sgs';
it('quebra períodos maiores que 10 anos', () => {
  expect(splitWindows('2000-01-01', '2026-11-24')).toEqual([
    ['2000-01-01', '2009-12-31'], ['2010-01-01', '2019-12-31'], ['2020-01-01', '2026-11-24']]);
});
```
```ts
// src/connectors/bcb/ptax.test.ts
import { pickClosing } from './ptax';
it('usa a última cotação do dia', () => {
  const v = pickClosing([{ cotacaoVenda: 5.70, dataHoraCotacao: '2026-11-24 10:08:00.0' }, { cotacaoVenda: 5.78, dataHoraCotacao: '2026-11-24 13:09:28.0' }]);
  expect(v.cotacaoVenda).toBe(5.78);
});
```
```ts
// src/domain/fx.test.ts
import { toBrl } from './fx';
it('usa o último dia útil anterior quando não há PTAX no dia', () => {
  const rates = [{ date: '2026-11-20', sell: 5.60 }, { date: '2026-11-23', sell: 5.75 }];
  expect(toBrl(10_000, 'USD', '2026-11-22', rates)).toBe(56_000); // domingo 22/11 → sexta 20/11
});
```
```ts
// src/connectors/bcb/client.test.ts — MSW com a fixture gravada do Olinda e do SGS; erro 500 com retry.
```

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(connectors): BCB PTAX and SGS`.
