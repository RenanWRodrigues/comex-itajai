---
name: testes
description: Use sempre que escrever, corrigir ou revisar testes (Vitest, MSW, PGlite, Testing Library, Playwright, fast-check) ou quando um teste falhar no CI. Define convenções, comandos e como testar datas, APIs, banco e 3D.
---

# Testes no projeto

Leia `docs/TESTING.md`. Resumo prático:

| Preciso testar… | Use | Exemplo |
|---|---|---|
| regra pura / KPI | Vitest + vetores | `src/domain/kpis/otd.test.ts` |
| invariante | fast-check | `fc.assert(fc.property(rowsArb, rs => { const v = otd(rs).value; return v === null || (v >= 0 && v <= 1); }))` |
| chamada HTTP | MSW 2 (`http.get/post`, `HttpResponse`) | `connectors/comexstat/client.test.ts` |
| banco | `createTestDb()` (PGlite + migrações) | `db/repos/shipments.test.ts` |
| componente | Testing Library + `user-event` | `components/ui/Kpi.test.tsx` |
| fluxo do usuário | Playwright | `e2e/torre.spec.ts` |
| visual / 3D | Playwright `toHaveScreenshot` com `?static=1` | `e2e/visual/globe.spec.ts` |
| acessibilidade | `@axe-core/playwright` | `e2e/a11y.spec.ts` |

Datas: sempre `vi.setSystemTime(new Date('2026-11-24T12:00:00-03:00'))` e asserções em data local.
Quando um teste falhar: leia a mensagem inteira, reproduza isolado (`pnpm vitest <arquivo> -t "<nome>"`), corrija a
causa (não o teste) — mude o teste só se a regra documentada mudou, e atualize `docs/KPIS.md` junto.
Comandos: `pnpm test`, `pnpm test:watch`, `pnpm test --coverage`, `pnpm test:e2e`, `pnpm test:visual`, `pnpm test:live`.
