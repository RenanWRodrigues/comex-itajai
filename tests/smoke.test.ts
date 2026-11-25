import { describe, it, expect } from 'vitest';

describe('ambiente de testes', () => {
  it('roda no fuso de São Paulo quando TZ é configurado', () => {
    expect(process.env.TZ).toBe('America/Sao_Paulo'); // definido no vitest.config (env)
  });

  it('aplica o fuso de São Paulo às datas locais', () => {
    // 2026-11-01T02:30Z é 31/10 23:30 em São Paulo (vetor D6 de docs/KPIS.md).
    expect(new Date('2026-11-01T02:30:00Z').getDate()).toBe(31);
  });
});
