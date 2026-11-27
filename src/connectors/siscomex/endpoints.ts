/**
 * DUIMP queries allowed for the company (profile IMPEXP, validation environment first — confirmed by the user on
 * 2026-11-27). Paths from the Swagger "API do importador" v77.1.0 (basePath /duimp-api/api/ext).
 * Both the real client and the fake (fake.ts) implement `DuimpPortal`, so the job runs the same code either way.
 */
import type { SiscomexClient } from './client';
import { DuimpConsulta, VersaoVigente } from './schema';
import type { z } from 'zod';

export const DUIMP_BASE = '/duimp-api/api/ext/duimp';

export type DuimpPortal = {
  /** Current version of a DUIMP (GET /duimp/{numero}/versoes). */
  versaoVigente(numero: string): Promise<z.infer<typeof VersaoVigente>>;
  /** General data of a registered DUIMP version (GET /duimp/{numero}/{versao}). */
  dadosGerais(numero: string, versao: string): Promise<DuimpConsulta>;
};

export function duimpPortal(client: SiscomexClient): DuimpPortal {
  const n = (numero: string) => encodeURIComponent(numero);
  return {
    versaoVigente: (numero) => client.get(`${DUIMP_BASE}/${n(numero)}/versoes`, VersaoVigente),
    dadosGerais: (numero, versao) => client.get(`${DUIMP_BASE}/${n(numero)}/${encodeURIComponent(versao)}`, DuimpConsulta),
  };
}
