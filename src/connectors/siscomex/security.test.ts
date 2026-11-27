import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

it('não há certificado, token ou CNPJ real nas fixtures', () => {
  const files = globSync('tests/fixtures/siscomex/**/*.json');
  expect(files.length).toBeGreaterThan(0);
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    expect(s).not.toMatch(/BEGIN CERTIFICATE|Set-Token|X-CSRF-Token|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/);
  }
});

describe('nenhum segredo no código do conector', () => {
  const sources = globSync('src/connectors/siscomex/**/*.ts').filter((f) => !f.endsWith('.test.ts'));

  it('o certificado só vem do ambiente e nada é escrito em disco', () => {
    for (const f of sources) {
      const s = readFileSync(f, 'utf8');
      expect(s, f).not.toMatch(/BEGIN (CERTIFICATE|PRIVATE KEY)|MII[A-Za-z0-9+/]{40,}/); // no embedded certificate
      expect(s, f).not.toMatch(/writeFile|createWriteStream/);
    }
    const config = readFileSync('src/connectors/siscomex/config.ts', 'utf8');
    expect(config).toMatch(/SISCOMEX_PFX_BASE64/);
  });

  it('nenhum log ou erro inclui token, CSRF ou certificado', () => {
    for (const f of sources) {
      const s = readFileSync(f, 'utf8');
      // log calls and error messages must not interpolate session/certificate values
      expect(s, f).not.toMatch(/log\.\w+\([^)]*(token|csrf|pfx|passphrase)[^)]*\)/i);
      expect(s, f).not.toMatch(/new \w*Error\(`[^`]*\$\{[^}]*(token|csrf|pfx|passphrase)/i);
    }
  });
});
