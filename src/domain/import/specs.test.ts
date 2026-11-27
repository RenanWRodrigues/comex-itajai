import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { columnsOf, IMPORT_KINDS, validateCsv, type ImportContext, type ImportKind } from './specs';

const template = (k: ImportKind) => readFileSync(`data/templates/${k}.csv`, 'utf8');
const ctx: ImportContext = {
  ports: new Set(['CNSHA', 'CNNGB', 'BRITJ', 'NLRTM']),
  carriers: new Set(['A', 'B', 'C']),
  terminals: new Set(['NORTE', 'SUL']),
  bookings: new Set(['BK-0001', 'BK-0002', 'BK-0003']),
  containers: new Set(['YLMU1234565', 'YLMU2345671']),
};

describe('modelos de data/templates', () => {
  it.each(IMPORT_KINDS)('%s passa sem erro, com e sem o contexto do banco', (k) => {
    for (const c of [undefined, ctx]) {
      const r = validateCsv(k, template(k), c);
      expect(r.errors).toEqual([]);
      expect(r.valid).toHaveLength(r.total);
      expect(r.ignoredColumns).toEqual([]);
    }
  });

  it('embarques: datas em Brasília, data prometida, quantidades e booleanos', () => {
    const [bk1, , bk3] = validateCsv('embarques', template('embarques')).valid.map((v) => v.item);
    expect(bk1).toMatchObject({
      booking_ref: 'BK-0001',
      flow: 'import',
      etd: '2026-10-02T21:00:00.000Z',
      promised_date: '2026-11-20',
      teus: 2,
      rolled: false,
      terminal_id: null,
    });
    expect(bk3).toMatchObject({ flow: 'export', ata: null, delivered_at: null, rolled: true });
  });

  it('contêineres: tarifas em centavos, modo combinado e moeda padrão USD', () => {
    const items = validateCsv('conteineres', template('conteineres')).valid.map((v) => v.item);
    expect(items[0]).toMatchObject({ container_no: 'YLMU1234565', booking_ref: 'BK-0001', currency: 'USD', free_mode: 'separate' });
    expect(items[2]).toMatchObject({ free_mode: 'combined', free_days_detention: 0, tariff_tiers: [{ from: 1, to: null, rate_cents: 9000 }] });
  });

  it('faturas: valor com vírgula em centavos', () => {
    expect(validateCsv('faturas', template('faturas')).valid[1]!.item).toMatchObject({ amount_cents: 42000, invoice_date: '2026-11-24', status: 'aberta' });
  });
});

describe('erros por linha', () => {
  const head = 'booking_ref;flow;carrier_id;origin_locode;dest_locode;atd;ata';
  it('regras cruzadas do domínio com a coluna certa', () => {
    const r = validateCsv('embarques', `${head}\nBK1;import;A;CNSHA;BRITJ;10/11/2026 08:00;01/11/2026 08:00\n`);
    expect(r.errors).toEqual([{ line: 2, column: 'ata', message: 'ATA anterior ao ATD' }]);
    expect(r.valid).toEqual([]);
  });

  it('valores inválidos dizem a coluna e o valor digitado', () => {
    const r = validateCsv('embarques', `${head}\nBK1;transito;A;CNSHA;BRITJ;31/02/2026 08:00;\n`);
    expect(r.errors).toEqual([
      { line: 2, column: 'flow', value: 'transito', message: 'fluxo "transito" inválido (use import, export)' },
      { line: 2, column: 'atd', value: '31/02/2026 08:00', message: 'data e hora inválida "31/02/2026 08:00" (use dd/mm/aaaa hh:mm)' },
    ]);
    expect(r.rows[0]).toMatchObject({ _line: 2, flow: 'transito', booking_ref: 'BK1' });
  });

  it('obrigatório vazio, linha repetida e cadastros que não existem', () => {
    const csv = `${head}\n;import;A;CNSHA;BRITJ;;\nBK1;import;Z;XXXXX;BRITJ;;\nBK2;export;A;BRITJ;NLRTM;;\nBK2;export;A;BRITJ;NLRTM;;\n`;
    const r = validateCsv('embarques', csv, ctx);
    expect(r.errors).toEqual([
      { line: 2, column: 'booking_ref', message: 'booking_ref é obrigatório' },
      { line: 3, column: 'origin_locode', message: 'porto XXXXX não cadastrado' },
      { line: 3, column: 'carrier_id', message: 'armador Z não cadastrado' },
      { line: 5, message: 'linha repetida: mesma chave da linha 4' },
    ]);
    expect(r.valid.map((v) => v.line)).toEqual([4]);
  });

  it('coluna obrigatória ausente invalida o arquivo; coluna a mais é só ignorada', () => {
    const r = validateCsv('embarques', 'booking_ref;flow;observacao\nBK1;import;x\n');
    expect(r.errors.filter((e) => e.line === 1).map((e) => e.message)).toEqual([
      'coluna obrigatória ausente: origin_locode',
      'coluna obrigatória ausente: dest_locode',
    ]);
    expect(r.valid).toEqual([]);
    expect(r.ignoredColumns).toEqual(['observacao']);
  });

  it('arquivo sem dados', () => {
    expect(validateCsv('eventos', 'booking_ref;event;occurred_at\n').errors).toEqual([{ line: 1, message: 'o arquivo não tem linhas de dados' }]);
  });

  it('contêiner: ISO 6346, embarque existente, terminal, ordem das datas e faixas', () => {
    const h = 'container_no;booking_ref;type;terminal_id;discharged_at;gate_out_at;free_days_demurrage;free_days_detention;tariff_tiers';
    const csv = [
      h,
      'YLMU1234566;BK-0001;40HC;NORTE;11/11/2026 14:00;;7;7;1+:100',
      'YLMU2345671;BK-9999;40HC;LESTE;;;7;7;1+:100',
      'YLMU3456788;BK-0001;20DC;SUL;16/11/2026 08:00;10/11/2026 08:00;7;7;1-5:100|7+:150',
    ].join('\n');
    const msgs = validateCsv('conteineres', csv, ctx).errors.map((e) => `${e.line}:${e.message}`);
    expect(msgs).toEqual([
      '2:número de contêiner YLMU1234566 inválido (ISO 6346: 4 letras, 7 dígitos e dígito verificador)',
      '3:embarque BK-9999 não encontrado (importe os embarques antes)',
      '3:terminal LESTE não cadastrado',
      '4:faixas de tarifa inválidas: Faixa 2 deveria começar no dia 6',
      '4:saída do terminal anterior à descarga',
    ]);
  });

  it('eventos: nome do evento e embarque', () => {
    const r = validateCsv('eventos', 'booking_ref;event;occurred_at\nBK-0001;atracou;11/11/2026 10:00\nBK-7;berthed;11/11/2026 10:00\n', ctx);
    expect(r.errors.map((e) => e.message)).toEqual([expect.stringMatching(/evento "atracou" inválido/), 'embarque BK-7 não encontrado']);
  });

  it('faturas: contêiner precisa existir e ser válido; moeda e status da lista', () => {
    const h = 'invoice_no;container_no;kind;days;amount;currency;invoice_date;status';
    const csv = [h, 'I1;YLMU3456788;demurrage;1;10,00;USD;20/11/2026;paga', 'I2;ABC1234567;demurrage;1;10,00;GBP;20/11/2026;quitada'].join('\n');
    const msgs = validateCsv('faturas', csv, ctx).errors.map((e) => `${e.line}:${e.message}`);
    expect(msgs).toEqual([
      '2:contêiner YLMU3456788 não encontrado (importe os contêineres antes)',
      expect.stringMatching(/^3:moeda "GBP" inválido/),
      expect.stringMatching(/^3:status "quitada" inválido/),
    ]);
  });
});

it('colunas de cada modelo com as obrigatórias marcadas', () => {
  expect(columnsOf('faturas').filter((c) => c.required).map((c) => c.name)).toEqual([
    'invoice_no',
    'container_no',
    'kind',
    'days',
    'amount',
    'currency',
    'invoice_date',
    'status',
  ]);
  const header = template('embarques').split(/\r?\n/)[0]!.split(';'); // the checkout may have CRLF
  expect(columnsOf('embarques').map((c) => c.name)).toEqual(expect.arrayContaining(header));
});
