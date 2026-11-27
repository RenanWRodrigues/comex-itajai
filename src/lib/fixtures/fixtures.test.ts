import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { REDACTED } from '../log';
import { anonymize, anonymizeString, leftoverSecrets, NAME_PLACEHOLDER } from './anonymize';
import { recordFixtures, REAL_DATA_FLAG, type RecordPlan } from './recorder';

describe('anonymize', () => {
  it('preserva o formato dos documentos, troca os dígitos e é determinístico', () => {
    const out = anonymizeString('CNPJ 12.345.678/0001-90, CPF 123.456.789-09, DUIMP 26BR00001234567, DI 26/1234567-8');
    expect(out).toMatch(/^CNPJ \d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}, CPF \d{3}\.\d{3}\.\d{3}-\d{2}, DUIMP 26BR\d{11}, DI 26\/\d{7}-\d$/);
    expect(out).not.toMatch(/12\.345\.678|123\.456\.789|00001234567|1234567-8/);
    expect(anonymizeString('12.345.678/0001-90')).toBe(anonymizeString('12.345.678/0001-90'));
    expect(anonymizeString('12.345.678/0001-90')).not.toBe(anonymizeString('98.765.432/0001-10'));
  });

  it('troca e-mails, nomes indicados e documentos numéricos; remove credenciais', () => {
    const out = anonymize(
      {
        contato: 'fulano@empresa.com.br',
        razaoSocial: 'Empresa Real Ltda',
        cnpjNumero: 12345678000190,
        token: 'abc',
        itens: [{ nomeImportador: 'Fulano', valor: 10.5, quantidade: 3 }],
        situacao: 'DESEMBARACADA',
      },
      { nameKeys: ['razaoSocial', 'NOMEIMPORTADOR'] },
    );
    expect(out.contato).toMatch(/^usuario\d+@exemplo\.com$/);
    expect(out.razaoSocial).toBe(NAME_PLACEHOLDER);
    expect(out.itens[0]).toEqual({ nomeImportador: NAME_PLACEHOLDER, valor: 10.5, quantidade: 3 });
    expect(String(out.cnpjNumero)).toMatch(/^\d{14}$/);
    expect(out.cnpjNumero).not.toBe(12345678000190);
    expect(out.token).toBe(REDACTED);
    expect(out.situacao).toBe('DESEMBARACADA');
  });

  it('aponta credenciais que sobraram', () => {
    expect(leftoverSecrets('{"a":"Bearer abc"}')).toEqual(['token Bearer']);
    expect(leftoverSecrets('{"t":"eyJa.eyJb.c"}')).toEqual(['JWT']);
    expect(leftoverSecrets('{"X-CSRF-Token":"x","senha":"","Set-Token":"[redacted]"}')).toEqual(['campo X-CSRF-Token']);
    expect(leftoverSecrets('{"ok":"Bearer [redacted]"}')).toEqual([]);
  });
});

describe('recordFixtures', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'fixtures-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const plan = (over: Partial<RecordPlan> = {}): RecordPlan => ({
    source: 'teste',
    cases: [
      { name: 'paises', fetch: async () => ({ data: [{ id: 'CHN', cnpj: '12.345.678/0001-90' }] }) },
      { name: 'meses', fetch: async () => [1, 2, 3] },
    ],
    ...over,
  });

  it('grava cada caso anonimizado em JSON legível', async () => {
    const { written } = await recordFixtures(plan(), { outDir: join(dir, 'teste') });
    expect(written.map((f) => basename(f))).toEqual(['paises.json', 'meses.json']);
    const paises = await readFile(join(dir, 'teste', 'paises.json'), 'utf8');
    expect(paises.endsWith('\n')).toBe(true);
    expect(paises).toContain('\n  "data": [');
    expect(paises).not.toContain('12.345.678');
    expect(JSON.parse(await readFile(join(dir, 'teste', 'meses.json'), 'utf8'))).toEqual([1, 2, 3]);
  });

  it('grava só os casos pedidos e aplica o pós-processamento da fonte', async () => {
    await recordFixtures(plan({ postProcess: (d, name) => ({ name, d }) }), { outDir: dir, only: ['meses'] });
    expect(await readdir(dir)).toEqual(['meses.json']);
    expect(JSON.parse(await readFile(join(dir, 'meses.json'), 'utf8'))).toEqual({ name: 'meses', d: [1, 2, 3] });
    await expect(recordFixtures(plan(), { outDir: dir, only: ['nada'] })).rejects.toThrow(/Nenhum caso/);
  });

  it('fonte pública pode gravar sem anonimizar, mas a checagem de credenciais continua', async () => {
    const pub = plan({ anonymize: false, cases: [{ name: 'fob', fetch: async () => ({ fob: '13372940061' }) }] });
    await recordFixtures(pub, { outDir: dir });
    expect(JSON.parse(await readFile(join(dir, 'fob.json'), 'utf8'))).toEqual({ fob: '13372940061' });
    const leaky = plan({ anonymize: false, cases: [{ name: 'x', fetch: async () => ({ token: 'abc' }) }] });
    await expect(recordFixtures(leaky, { outDir: dir })).rejects.toThrow(/campo token/);
  });

  it('recusa dados reais da empresa sem a confirmação explícita', async () => {
    const real = plan({ source: 'siscomex', realData: true });
    await expect(recordFixtures(real, { outDir: dir })).rejects.toThrow(REAL_DATA_FLAG);
    expect(await readdir(dir)).toEqual([]);
    await expect(recordFixtures(real, { outDir: dir, confirmRealData: true })).resolves.toMatchObject({ written: expect.any(Array) });
  });

  it('não grava fixture com credencial e recusa nome de arquivo perigoso', async () => {
    const leaky = plan({ cases: [{ name: 'auth', fetch: async () => ({ header: 'Bearer abc.def' }) }] });
    await expect(recordFixtures(leaky, { outDir: dir })).rejects.toThrow(/não foi gravada: ainda contém token Bearer/);
    const evil = plan({ cases: [{ name: '../fora', fetch: async () => ({}) }] });
    await expect(recordFixtures(evil, { outDir: dir })).rejects.toThrow(/Nome de caso inválido/);
    expect(await readdir(dir)).toEqual([]);
  });
});
