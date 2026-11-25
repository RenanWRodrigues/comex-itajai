import { execSync } from 'node:child_process';
import { it, expect } from 'vitest';

// Fails if a layer imports what docs/ARCHITECTURE.md forbids (rules in .dependency-cruiser.cjs).
// depcruise exits non-zero on violations, which makes execSync throw and the test fail.
it('respeita as regras de camadas', () => {
  const out = execSync('pnpm depcruise src --config .dependency-cruiser.cjs --output-type err', {
    encoding: 'utf8',
  });
  expect(out).not.toMatch(/error/i);
}, 60_000);
