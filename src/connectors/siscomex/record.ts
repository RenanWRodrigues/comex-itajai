/**
 * Fixtures of the Portal Único (`pnpm fixtures:record --source=siscomex --i-understand-real-data`). REAL company
 * data: refused without the flag, anonymised (documents keep their shape with other digits; names replaced), and
 * checked for leftover credentials before writing. Needs SISCOMEX_ENABLED=true, the certificate in the environment
 * and SISCOMEX_FIXTURE_DUIMP (a DUIMP number of the company in the validation environment). Run by the user only.
 */
import type { RecordPlan } from '@/lib/fixtures/recorder';
import { createSiscomexClient } from './client';
import { loadCertificate, readSiscomexConfig } from './config';
import { duimpPortal } from './endpoints';
import { createMtlsAgent, mtlsFetch } from './mtls';

const portal = () => {
  const cfg = readSiscomexConfig();
  if (!cfg.enabled) throw new Error('Gravar fixtures do Siscomex exige SISCOMEX_ENABLED=true e o certificado configurado.');
  return duimpPortal(
    createSiscomexClient({ baseUrl: cfg.baseUrl, roleType: cfg.roleType, maxRpm: cfg.maxRpm, agent: createMtlsAgent(loadCertificate()), fetch: mtlsFetch }),
  );
};
const numero = () => {
  const n = process.env.SISCOMEX_FIXTURE_DUIMP?.trim();
  if (!n) throw new Error('Defina SISCOMEX_FIXTURE_DUIMP com uma DUIMP da empresa no ambiente de validação.');
  return n;
};

export const plan: RecordPlan = {
  source: 'siscomex',
  realData: true,
  anonymize: { nameKeys: ['nome', 'nomeImportador', 'razaoSocial', 'nomeResponsavel', 'informacaoComplementar'] },
  cases: [
    { name: 'duimp-versoes', fetch: () => portal().versaoVigente(numero()) },
    {
      name: 'duimp-dados-gerais',
      fetch: async () => {
        const p = portal();
        const v = await p.versaoVigente(numero());
        return p.dadosGerais(numero(), v.versao);
      },
    },
  ],
};
