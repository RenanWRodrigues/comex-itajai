import { describe, expect, it } from 'vitest';
import dados from '../../../tests/fixtures/siscomex/duimp-dados-gerais.json';
import { readSiscomexConfig, loadCertificate, VALIDATION_URL, PRODUCTION_URL } from './config';
import { mapDuimp, portalInstant, RELEASED } from './map';
import { DuimpConsulta } from './schema';

const OBS = '2026-11-12T15:00:00.000Z';

describe('mapDuimp', () => {
  it('converte a consulta: registro, canal e desembaraço observado agora', () => {
    expect(mapDuimp(DuimpConsulta.parse(dados), null, OBS)).toEqual({
      number: '26BR90000000013',
      kind: 'DUIMP',
      registered_at: '2026-11-10T12:30:00.000Z',
      channel: 'verde',
      channel_at: OBS,
      released_at: OBS,
    });
  });

  it('não move datas já vistas e não inventa as que ainda não aconteceram', () => {
    const prev = { registered_at: '2026-11-10T12:30:00.000Z', channel_at: '2026-11-10T15:00:00.000Z', released_at: null };
    const waiting = DuimpConsulta.parse({ identificacao: { numero: 'X', versao: 1 }, situacao: { situacaoDuimp: 'EM_CONFERENCIA_SELECIONADA' }, resultadoAnaliseRisco: { canalConsolidado: 'AMARELO' } });
    expect(mapDuimp(waiting, prev, OBS)).toMatchObject({ channel: 'amarelo', channel_at: prev.channel_at, released_at: null, registered_at: prev.registered_at });
    const none = DuimpConsulta.parse({ identificacao: { numero: 'X', versao: '1' } });
    expect(mapDuimp(none, null, OBS)).toMatchObject({ channel: null, channel_at: null, released_at: null, registered_at: null });
  });

  it('entrega antecipada não é desembaraço', () => {
    expect(RELEASED.has('ENTREGA_ANTECIPADA_CARGA_ENTREGUE')).toBe(false);
    expect(RELEASED.has('DESEMBARACADA_CARGA_ENTREGUE')).toBe(true);
  });

  it('data do Portal com fuso sem dois-pontos', () => {
    expect(portalInstant('2026-11-10T09:30:00-0300')).toBe('2026-11-10T12:30:00.000Z');
    expect(portalInstant('2026-11-10T09:30:00-03:00')).toBe('2026-11-10T12:30:00.000Z');
    expect(portalInstant('ontem')).toBeNull();
    expect(portalInstant(null)).toBeNull();
  });
});

describe('configuração', () => {
  it('desligado por padrão, validação, IMPEXP e 10/min', () => {
    expect(readSiscomexConfig({})).toEqual({ enabled: false, baseUrl: VALIDATION_URL, roleType: 'IMPEXP', maxRpm: 10, refreshHours: 72 });
    expect(readSiscomexConfig({ SISCOMEX_ENABLED: 'true', SISCOMEX_MAX_RPM: '4', SISCOMEX_BASE_URL: `${VALIDATION_URL}/` })).toMatchObject({
      enabled: true,
      maxRpm: 4,
      baseUrl: VALIDATION_URL,
    });
  });
  it('produção só com confirmação explícita; nada de http', () => {
    expect(() => readSiscomexConfig({ SISCOMEX_BASE_URL: PRODUCTION_URL })).toThrow(/SISCOMEX_ALLOW_PRODUCTION/);
    expect(readSiscomexConfig({ SISCOMEX_BASE_URL: PRODUCTION_URL, SISCOMEX_ALLOW_PRODUCTION: 'true' }).baseUrl).toBe(PRODUCTION_URL);
    expect(() => readSiscomexConfig({ SISCOMEX_BASE_URL: 'http://val.portalunico.siscomex.gov.br' })).toThrow(/https/);
    expect(() => readSiscomexConfig({ SISCOMEX_MAX_RPM: '0' })).toThrow(/SISCOMEX_MAX_RPM/);
  });
  it('certificado: erro claro quando falta, sem ecoar valores', () => {
    expect(() => loadCertificate({})).toThrow(/SISCOMEX_PFX_BASE64 e SISCOMEX_PFX_PASSWORD/);
    expect(() => loadCertificate({ SISCOMEX_PFX_BASE64: 'não-é-base64!', SISCOMEX_PFX_PASSWORD: 'senha-secreta' })).toThrow(/não é base64/);
    try {
      loadCertificate({ SISCOMEX_PFX_BASE64: 'QUJD', SISCOMEX_PFX_PASSWORD: 'senha-secreta' });
    } catch (e) {
      expect((e as Error).message).toMatch(/curto demais/);
      expect((e as Error).message).not.toContain('senha-secreta');
    }
    const fakePfx = Buffer.alloc(200, 1).toString('base64');
    expect(loadCertificate({ SISCOMEX_PFX_BASE64: fakePfx, SISCOMEX_PFX_PASSWORD: 'x' }).pfx).toHaveLength(200);
  });
});
