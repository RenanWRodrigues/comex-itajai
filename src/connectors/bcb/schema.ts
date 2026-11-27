/**
 * Raw responses of the Banco Central APIs (formats observed 2026-11, fixtures in tests/fixtures/bcb):
 * - Olinda PTAX: { value: [{ cotacaoCompra, cotacaoVenda, dataHoraCotacao, tipoBoletim? }] } — numbers as JSON numbers;
 *   `dataHoraCotacao` "AAAA-MM-DD HH:MM:SS.ffffff" (fraction of 0–6 digits); CotacaoDolarPeriodo brings only the
 *   closing quote, CotacaoMoedaPeriodo every bulletin (Abertura, Intermediário…, Fechamento).
 * - SGS: [{ data: "dd/MM/aaaa", valor: "5.8889" }] — value as a string.
 */
import { z } from 'zod';

export const PtaxQuote = z
  .object({
    cotacaoCompra: z.number(),
    cotacaoVenda: z.number(),
    dataHoraCotacao: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/),
    tipoBoletim: z.string().optional(),
  })
  .catchall(z.unknown());
export type PtaxQuote = z.infer<typeof PtaxQuote>;

export const PtaxResponse = z.object({ value: z.array(PtaxQuote) }).catchall(z.unknown());

export const SgsPoint = z.object({ data: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/), valor: z.string() });
export const SgsResponse = z.array(SgsPoint);
