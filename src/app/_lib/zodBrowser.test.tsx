import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

describe('Zod no navegador sem eval (CSP de produção)', () => {
  it('no navegador liga o modo jitless e nunca tenta new Function', async () => {
    const spy = vi.spyOn(globalThis, 'Function');
    await import('./zodBrowser');
    expect(z.config().jitless).toBe(true);
    z.object({ a: z.string(), b: z.number().int() }).parse({ a: 'x', b: 1 });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('o formulário de importação (único com Zod no cliente) importa o ajuste antes de validar', () => {
    const src = readFileSync('src/app/admin/importar/ImportForm.tsx', 'utf8');
    expect(src).toMatch(/import '@\/app\/_lib\/zodBrowser';/);
  });
});
