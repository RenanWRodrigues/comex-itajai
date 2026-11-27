/**
 * DUIMP responses of the Portal Único "API do importador" (Swagger 2.0 v77.1.0, docs.portalunico.siscomex.gov.br,
 * api/dimp/intervenientes-privados.json; basePath /duimp-api/api/ext). Only the fields the project uses are
 * required; everything else passes through.
 * NOTE: the general data has registration date, consolidated channel and current situation, but NO date for the
 * channel or the clearance — those are taken from the moment the polling first sees them (see map.ts).
 */
import { z } from 'zod';

const str = z.union([z.string(), z.number()]).transform(String);

/** GET /duimp/{numero-duimp}/versoes */
export const VersaoVigente = z.object({ numero: z.string(), versao: str, dataRegistro: z.string().nullable().optional() }).catchall(z.unknown());

export const CANAIS = ['VERDE', 'AMARELO', 'VERMELHO', 'CINZA'] as const;

/** GET /duimp/{numero-duimp}/{versao-duimp} (DuimpConsultaCoverApiImportador) */
export const DuimpConsulta = z
  .object({
    identificacao: z.object({ numero: z.string(), versao: str, dataRegistro: z.string().nullable().optional() }).catchall(z.unknown()),
    situacao: z.object({ situacaoDuimp: z.string().nullable().optional() }).catchall(z.unknown()).nullable().optional(),
    resultadoAnaliseRisco: z.object({ canalConsolidado: z.enum(CANAIS).nullable().optional() }).catchall(z.unknown()).nullable().optional(),
  })
  .catchall(z.unknown());
export type DuimpConsulta = z.infer<typeof DuimpConsulta>;
