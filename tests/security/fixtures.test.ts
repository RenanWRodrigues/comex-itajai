/** Recorded fixtures never carry credentials (prompt 20); complements src/connectors/siscomex/security.test.ts. */
import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SECRET_VALUES } from './patterns';

describe('fixtures e modelos versionados', () => {
  const files = globSync('{tests/fixtures,data/templates}/**/*.{json,csv,txt,xml,html}');

  it('há arquivos para verificar', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('nenhum contém chave, certificado, token ou senha em URL', () => {
    const hits = files.flatMap((f) => {
      const s = readFileSync(f, 'utf8');
      return SECRET_VALUES.filter(({ re }) => re.test(s)).map(({ name }) => `${f}: ${name}`);
    });
    expect(hits).toEqual([]);
  });
});

describe('padrões de segredo (os próprios detectores)', () => {
  it.each([
    ['chave privada', '-----BEGIN PRIVATE KEY-----\nMIIE'],
    ['certificado', '-----BEGIN CERTIFICATE-----'],
    ['token do Resend', 're_AbCdEfGhIjKlMnOpQrStUv_AbCdEfGhIjKl'],
    ['token do GitHub', 'ghp_abcdefghijklmnopqrstuvwxyzABCDEF0123'],
    ['JWT', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'],
    ['senha em URL', 'postgres://user:segredo123@db.exemplo.com/app'],
  ])('detecta %s', (name, sample) => {
    expect(SECRET_VALUES.find((p) => p.name === name)!.re.test(sample)).toBe(true);
  });

  it('não acusa texto comum (URLs sem senha, CNPJ mascarado, e-mail)', () => {
    const ok = 'https://api-comexstat.mdic.gov.br/general?x=1 · **.***.***/0001-** · ana@empresa.com.br · re_try';
    expect(SECRET_VALUES.filter(({ re }) => re.test(ok))).toEqual([]);
  });
});
