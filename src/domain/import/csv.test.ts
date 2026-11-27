import { describe, expect, it } from 'vitest';
import { decodeCsvBytes, parseCsv } from './csv';

describe('parseCsv', () => {
  it('detecta ; ou , pelo cabeçalho e numera as linhas do arquivo', () => {
    expect(parseCsv('a;b\n1;2\n')).toEqual({ delimiter: ';', header: ['a', 'b'], records: [{ line: 2, cells: ['1', '2'] }] });
    expect(parseCsv('a,b\r\n1,2\r\n3,4').records).toEqual([
      { line: 2, cells: ['1', '2'] },
      { line: 3, cells: ['3', '4'] },
    ]);
  });
  it('vírgula dentro de aspas no cabeçalho não confunde a detecção', () => {
    expect(parseCsv('"a,b";c\n1;2').delimiter).toBe(';');
  });
  it('aspas: delimitador, quebra de linha e "" dentro do campo', () => {
    const r = parseCsv('nota;x\n"berço 2; lado ""B""\nfim";1\n');
    expect(r.records).toEqual([{ line: 2, cells: ['berço 2; lado "B"\nfim', '1'] }]);
  });
  it('aspas no meio do campo ficam como estão', () => {
    expect(parseCsv('a;b\n=HYPERLINK("x");import').records[0]!.cells).toEqual(['=HYPERLINK("x")', 'import']);
  });
  it('remove BOM, ignora linhas em branco e mantém campos vazios', () => {
    const r = parseCsv('﻿a;b;c\n\n1;;3\n   \n');
    expect(r.header).toEqual(['a', 'b', 'c']);
    expect(r.records).toEqual([{ line: 3, cells: ['1', '', '3'] }]);
  });
  it('última linha sem quebra e campo entre aspas vazio', () => {
    expect(parseCsv('a;b\n"";x').records).toEqual([{ line: 2, cells: ['', 'x'] }]);
    expect(parseCsv('').header).toEqual([]);
  });
});

describe('decodeCsvBytes', () => {
  it('UTF-8 quando válido; Windows-1252 (Excel em português) quando não', () => {
    expect(decodeCsvBytes(new TextEncoder().encode('Itajaí;São Paulo'))).toBe('Itajaí;São Paulo');
    const cp1252 = new Uint8Array([0x49, 0x74, 0x61, 0x6a, 0x61, 0xed, 0x3b, 0x53, 0xe3, 0x6f]); // "Itajaí;São"
    expect(decodeCsvBytes(cp1252)).toBe('Itajaí;São');
  });
});
