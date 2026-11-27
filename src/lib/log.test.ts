import { describe, expect, it } from 'vitest';
import { createLogger, isSensitiveKey, redact, redactString, REDACTED, type LogLevel } from './log';

it('mascara documentos e tokens', () => {
  const s = redact({ cnpj: '12.345.678/0001-90', duimp: '26BR00001234567', headers: { Authorization: 'abc', 'X-CSRF-Token': 'def' } });
  expect(JSON.stringify(s)).not.toMatch(/12\.345|26BR0000|abc|def/);
});

describe('redactString', () => {
  it.each([
    ['CNPJ formatado', 'empresa 12.345.678/0001-90 ok', 'empresa [cnpj] ok'],
    ['CNPJ só dígitos', 'cnpj=12345678000190', 'cnpj=[cnpj]'],
    ['CPF formatado', 'cpf 123.456.789-09', 'cpf [cpf]'],
    ['CPF só dígitos', 'cpf 12345678909.', 'cpf [cpf].'],
    ['DUIMP', 'DUIMP 26BR00001234567 registrada', 'DUIMP [declaração] registrada'],
    ['DU-E', 'due 26br0000123456', 'due [declaração]'],
    ['DUIMP em URL, com dígito alfanumérico', '/duimp/26BR9000000001X/2', '/duimp/[declaração]/2'],
    ['DI', 'DI 26/1234567-8', 'DI [declaração]'],
    ['Bearer', 'Authorization: Bearer abc.def-ghi', 'Authorization: Bearer [redacted]'],
    ['JWT', 'token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJh', 'token [jwt]'],
    ['senha em URL', 'postgres://app:s3nh4@db.neon.tech/comex', 'postgres://app:[redacted]@db.neon.tech/comex'],
  ])('%s', (_, input, out) => expect(redactString(input)).toBe(out));

  it('não mexe em números comuns, datas e valores', () => {
    const s = 'TEU 4, US$ 82000.50, 2026-11-24T12:00:00Z, 1.234.567 kg, contêiner YLMU1234565, ano 2026, 12345678909.5 t, 123456789012345';
    expect(redactString(s)).toBe(s);
  });
});

describe('redact', () => {
  it('esconde chaves sensíveis em qualquer nível, sem diferenciar maiúsculas', () => {
    const out = redact({
      a: { b: [{ 'SET-TOKEN': 'x' }] },
      'Set-Token': 'tok',
      cookie: 'c',
      Senha: 's',
      access_token: 't',
      dbPassword: 'p',
      ok: 'visível',
    });
    expect(out).toEqual({
      a: { b: [{ 'SET-TOKEN': REDACTED }] },
      'Set-Token': REDACTED,
      cookie: REDACTED,
      Senha: REDACTED,
      access_token: REDACTED,
      dbPassword: REDACTED,
      ok: 'visível',
    });
    expect(isSensitiveKey('flow')).toBe(false);
  });

  it('trata Error (com causa), Headers, Map, Date, números de documento e ciclos', () => {
    const cause = new Error('falha no CNPJ 12.345.678/0001-90');
    const err = Object.assign(new Error('consulta 26BR00001234567', { cause }), { status: 422 });
    const cyclic: Record<string, unknown> = { nome: 'x' };
    cyclic.self = cyclic;
    expect(
      redact({
        err,
        headers: new Headers({ authorization: 'a', 'content-type': 'json' }),
        map: new Map([['x-csrf-token', 'b']]),
        when: new Date('2026-11-24T12:00:00Z'),
        cnpjNum: 12345678000190,
        n: 42,
        big: 10n,
        cyclic,
        nada: null,
        indef: undefined,
      }),
    ).toEqual({
      err: { name: 'Error', message: 'consulta [declaração]', status: 422, cause: { name: 'Error', message: 'falha no CNPJ [cnpj]' } },
      headers: { authorization: REDACTED, 'content-type': 'json' },
      map: { 'x-csrf-token': REDACTED },
      when: '2026-11-24T12:00:00.000Z',
      cnpjNum: '[cnpj]',
      n: 42,
      big: 10n,
      cyclic: { nome: 'x', self: '[circular]' },
      nada: null,
      indef: undefined,
    });
  });
});

describe('logger', () => {
  const capture = (level: LogLevel) => {
    const lines: { line: string; level: string }[] = [];
    const log = createLogger({ level, sink: (line, l) => lines.push({ line, level: l }), now: () => new Date('2026-11-24T12:00:00Z') });
    return { log, lines };
  };

  it('nenhum header sensível aparece no log (snapshot)', () => {
    const { log, lines } = capture('debug');
    log.child({ source: 'siscomex' }).info('autenticado no Portal Único para 12.345.678/0001-90', {
      request: { url: 'https://portalunico.siscomex.gov.br/portal/api/autenticar', headers: { 'Role-Type': 'IMPEXP', Authorization: 'Bearer abc' } },
      response: { status: 200, headers: { 'Set-Token': 'Bearer xyz', 'X-CSRF-Token': 'csrf123' } },
      duimp: '26BR00001234567',
    });
    expect(lines[0]!.line).not.toMatch(/abc|xyz|csrf123|12\.345|26BR0000/);
    expect(JSON.parse(lines[0]!.line)).toMatchInlineSnapshot(`
      {
        "duimp": "[declaração]",
        "level": "info",
        "msg": "autenticado no Portal Único para [cnpj]",
        "request": {
          "headers": {
            "Authorization": "[redacted]",
            "Role-Type": "IMPEXP",
          },
          "url": "https://portalunico.siscomex.gov.br/portal/api/autenticar",
        },
        "response": {
          "headers": {
            "Set-Token": "[redacted]",
            "X-CSRF-Token": "[redacted]",
          },
          "status": 200,
        },
        "source": "siscomex",
        "ts": "2026-11-24T12:00:00.000Z",
      }
    `);
  });

  it('respeita o nível e manda cada nível para o destino', () => {
    const { log, lines } = capture('warn');
    log.debug('d');
    log.info('i');
    log.warn('w');
    log.error('e');
    expect(lines.map((l) => [JSON.parse(l.line).msg, l.level])).toEqual([
      ['w', 'warn'],
      ['e', 'error'],
    ]);
    const silent = capture('silent');
    silent.log.error('nada');
    expect(silent.lines).toEqual([]);
  });

  it('usa LOG_LEVEL e fica em silêncio nos testes por padrão', () => {
    const out: string[] = [];
    const original = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((s: string) => (out.push(s), true)) as typeof process.stdout.write;
    try {
      createLogger().info('em teste não aparece');
      const prev = process.env.LOG_LEVEL;
      process.env.LOG_LEVEL = 'info';
      createLogger().info('agora aparece', { n: 1 });
      if (prev === undefined) delete process.env.LOG_LEVEL;
      else process.env.LOG_LEVEL = prev;
    } finally {
      process.stdout.write = original;
    }
    expect(out).toHaveLength(1);
    expect(JSON.parse(out[0]!)).toMatchObject({ level: 'info', msg: 'agora aparece', n: 1 });
  });
});
