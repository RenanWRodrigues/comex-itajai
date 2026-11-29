import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('BOM, ponto e vírgula, vírgula decimal e CRLF', () => {
    expect(toCsv(['Contêiner', 'Custo'], [['ABCU1234567', 150.5], ['X', null]])).toBe('﻿Contêiner;Custo\r\nABCU1234567;150,5\r\nX;\r\n');
  });
  it('aspas em campos com separador, aspas ou quebra de linha', () => {
    expect(toCsv(['a'], [['Terminal; Norte'], ['diz "oi"'], ['linha\nnova']])).toBe('﻿a\r\n"Terminal; Norte"\r\n"diz ""oi"""\r\n"linha\nnova"\r\n');
  });
});
