# Prompt 11 — Importação de embarques, contêineres e faturas (CSV do ERP/TMS)

## Objetivo
Permitir que a operação carregue os dados internos (base de OTIF, OTD e demurrage) por upload de CSV validado.

## Leia antes
`data/templates/*.csv`, `src/domain/schemas.ts`, `docs/SECURITY.md` (uploads).

## Tarefas
1. Página `/admin/importar` (papel admin): escolha do tipo (embarques, contêineres, eventos, faturas), upload, pré-visualização
   das 20 primeiras linhas, relatório de erros por linha e botão "Importar" só se 0 erros (ou "importar válidas" com confirmação).
2. Parser CSV (`papaparse` ou próprio) aceitando `;` ou `,`, decimal com vírgula, datas `dd/MM/yyyy HH:mm` e ISO.
3. Validação Zod linha a linha com mensagens em pt-BR ("linha 12: ATA anterior ao ATD").
4. Regras cruzadas: contêiner precisa de embarque existente (ou no mesmo lote); ISO 6346 com dígito verificador;
   datas em ordem; moedas válidas; neutralização de fórmulas (`=`, `+`, `-`, `@` no início viram texto).
5. Upsert por chave natural; registro em `ingestion_runs` com `source='csv'` e usuário.
6. Botão "baixar modelo" para cada tipo (serve os arquivos de `data/templates/`).

## Testes obrigatórios
```ts
// src/domain/iso6346.test.ts
import { isValidContainer } from './iso6346';
it.each([['CSQU3054383', true], ['CSQU3054384', false], ['ABC1234567', false]])('%s → %s', (n, ok) => expect(isValidContainer(n)).toBe(ok));
```
```ts
// src/app/admin/importar/validate.test.ts
import { validateShipmentsCsv } from './validate';
it('aponta linha e motivo em pt-BR', async () => {
  const csv = 'booking_ref;flow;carrier_id;origin_locode;dest_locode;atd;ata\nBK1;import;A;CNSHA;BRITJ;10/11/2026 08:00;01/11/2026 08:00\n';
  const r = await validateShipmentsCsv(csv);
  expect(r.errors[0]).toMatchObject({ line: 2, message: expect.stringMatching(/ATA anterior ao ATD/) });
});
it('neutraliza fórmulas', async () => {
  const r = await validateShipmentsCsv('booking_ref;flow\n=HYPERLINK("x");import\n');
  expect(r.rows[0]?.booking_ref ?? r.errors[0]?.value).not.toMatch(/^=/);
});
it('aceita decimal com vírgula e data brasileira', async () => { /* teus "2,5" e "24/11/2026 14:30" */ });
```
```ts
// e2e/importar.spec.ts
test('admin importa embarques válidos e vê o resumo', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/admin/importar');
  await page.getByLabel('Tipo de arquivo').selectOption('embarques');
  await page.setInputFiles('input[type=file]', 'data/templates/embarques.csv');
  await expect(page.getByText(/0 erros/)).toBeVisible();
  await page.getByRole('button', { name: 'Importar' }).click();
  await expect(page.getByText(/linhas importadas/)).toBeVisible();
});
test('usuário sem papel admin não acessa', async ({ page }) => { await loginAs(page, 'viewer'); await page.goto('/admin/importar'); await expect(page).toHaveURL(/acesso-negado/); });
```

## Ao terminar
Skill `definicao-de-pronto`. Commit: `feat(admin): validated CSV import for shipments, containers and invoices`.
