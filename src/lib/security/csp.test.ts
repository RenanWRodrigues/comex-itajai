import { describe, expect, it } from 'vitest';
import { buildCsp, newNonce, STATIC_SECURITY_HEADERS } from './csp';

const directives = (csp: string) => new Map(csp.split('; ').map((d) => [d.split(' ')[0]!, d.split(' ').slice(1)]));

describe('buildCsp', () => {
  it('produção: scripts só com nonce, nunca unsafe-eval nem unsafe-inline em script-src', () => {
    const csp = buildCsp({ nonce: 'abc123==', dev: false });
    const d = directives(csp);
    expect(d.get('script-src')).toEqual(["'self'", "'nonce-abc123=='", "'strict-dynamic'"]);
    expect(csp).not.toMatch(/unsafe-eval/);
    expect(d.get('script-src')).not.toContain("'unsafe-inline'");
    expect(d.get('frame-ancestors')).toEqual(["'none'"]);
    expect(d.get('object-src')).toEqual(["'none'"]);
    expect(d.get('default-src')).toEqual(["'self'"]);
    expect(d.get('connect-src')).toEqual(["'self'"]); // the browser never calls external APIs
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('desenvolvimento: sem script-src (next dev usa eval), mas ainda sem unsafe-eval e sem iframe', () => {
    const csp = buildCsp({ nonce: 'x', dev: true });
    expect(csp).not.toMatch(/script-src|unsafe-eval|nonce/);
    expect(directives(csp).get('frame-ancestors')).toEqual(["'none'"]);
  });
});

describe('newNonce', () => {
  it('é base64 de 128 bits e muda a cada chamada', () => {
    const a = newNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(newNonce()).not.toBe(a);
  });
});

describe('STATIC_SECURITY_HEADERS', () => {
  it('nega iframe, fixa HTTPS e não deixa o navegador adivinhar tipos', () => {
    const h = Object.fromEntries(STATIC_SECURITY_HEADERS.map((x) => [x.key, x.value]));
    expect(h['X-Frame-Options']).toBe('DENY');
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(h['Strict-Transport-Security']).toMatch(/max-age=\d{8,}/);
  });
});
