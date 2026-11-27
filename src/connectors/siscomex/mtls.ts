/**
 * Mutual TLS with the ICP-Brasil e-CNPJ certificate. The undici Agent is passed as `dispatcher` to undici's fetch
 * (same package, so the versions match). The certificate lives only in this process's memory (docs/SECURITY.md).
 */
import { Agent, fetch as undiciFetch } from 'undici';
import type { Certificate } from './config';

export function createMtlsAgent(cert: Certificate): Agent {
  return new Agent({ connect: { pfx: cert.pfx, passphrase: cert.passphrase }, keepAliveTimeout: 30_000 });
}

/** fetch that understands the undici Agent above. */
export const mtlsFetch = undiciFetch as unknown as typeof fetch;
