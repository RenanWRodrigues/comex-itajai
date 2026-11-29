/**
 * Client bundle scan (prompt 20). Runs after `pnpm build` — `pnpm test:bundle` — and in CI after the build step.
 * A dev server's .next has no BUILD_ID: the test refuses it instead of scanning the wrong files.
 */
import { existsSync, globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLIENT_FORBIDDEN, SECRET_VALUES } from './patterns';

const files = globSync('.next/static/**/*.js');

describe('bundle do cliente (.next/static)', () => {
  it('existe um build de produção para verificar', () => {
    expect(existsSync('.next/BUILD_ID'), 'rode `pnpm build` antes de `pnpm test:bundle`').toBe(true);
    expect(files.length).toBeGreaterThan(10);
  });

  it('bundle do cliente não contém segredos nem URLs de APIs privadas', () => {
    const hits: string[] = [];
    for (const f of files) {
      const s = readFileSync(f, 'utf8');
      const m = s.match(CLIENT_FORBIDDEN);
      if (m) hits.push(`${f}: ${m[0]}`);
      for (const { name, re } of SECRET_VALUES) if (re.test(s)) hits.push(`${f}: ${name}`);
    }
    expect(hits).toEqual([]);
  });
});
