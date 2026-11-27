/**
 * Portal Único configuration (ADR 0004, skill siscomex). Everything comes from server environment variables,
 * read only inside the job; nothing here is ever logged or sent to the client.
 * - SISCOMEX_ENABLED=true turns the real connector on (default: simulated, src/connectors/siscomex/fake.ts);
 * - SISCOMEX_BASE_URL defaults to the VALIDATION environment; production also needs SISCOMEX_ALLOW_PRODUCTION=true;
 * - SISCOMEX_ROLE_TYPE (profile, default IMPEXP), SISCOMEX_MAX_RPM (queries per minute, default 10);
 * - SISCOMEX_PFX_BASE64 + SISCOMEX_PFX_PASSWORD: the ICP-Brasil e-CNPJ certificate (only when enabled).
 */
import { z } from 'zod';

export const VALIDATION_URL = 'https://val.portalunico.siscomex.gov.br';
export const PRODUCTION_URL = 'https://portalunico.siscomex.gov.br';

export type SiscomexConfig = {
  enabled: boolean;
  baseUrl: string;
  roleType: string;
  maxRpm: number;
  /** Declarations updated within this window are queried again (prompt 10: 72 h). */
  refreshHours: number;
};

type Env = Record<string, string | undefined>;

export function readSiscomexConfig(env: Env = process.env): SiscomexConfig {
  const baseUrl = (env.SISCOMEX_BASE_URL?.trim() || VALIDATION_URL).replace(/\/+$/, '');
  if (!/^https:\/\//.test(baseUrl)) throw new Error('SISCOMEX_BASE_URL deve usar https://.');
  if (baseUrl === PRODUCTION_URL && env.SISCOMEX_ALLOW_PRODUCTION !== 'true') {
    throw new Error('SISCOMEX_BASE_URL aponta para produção: confirme com SISCOMEX_ALLOW_PRODUCTION=true.');
  }
  const rpm = z.coerce.number().int().min(1).max(120).safeParse(env.SISCOMEX_MAX_RPM ?? '10');
  if (!rpm.success) throw new Error('SISCOMEX_MAX_RPM deve ser um inteiro entre 1 e 120.');
  return {
    enabled: env.SISCOMEX_ENABLED === 'true',
    baseUrl,
    roleType: env.SISCOMEX_ROLE_TYPE?.trim() || 'IMPEXP',
    maxRpm: rpm.data,
    refreshHours: 72,
  };
}

export type Certificate = { pfx: Buffer; passphrase: string };

/** e-CNPJ certificate from the environment. The error never echoes the values. */
export function loadCertificate(env: Env = process.env): Certificate {
  const b64 = env.SISCOMEX_PFX_BASE64?.replace(/\s+/g, '');
  const passphrase = env.SISCOMEX_PFX_PASSWORD;
  if (!b64 || passphrase === undefined || passphrase === '') {
    throw new Error('Com SISCOMEX_ENABLED=true, defina SISCOMEX_PFX_BASE64 e SISCOMEX_PFX_PASSWORD (certificado e-CNPJ).');
  }
  if (!/^[A-Za-z0-9+/]+=*$/.test(b64)) throw new Error('SISCOMEX_PFX_BASE64 não é base64 válido.');
  const pfx = Buffer.from(b64, 'base64');
  if (pfx.length < 100) throw new Error('SISCOMEX_PFX_BASE64 é curto demais para um certificado.');
  return { pfx, passphrase };
}
