/**
 * CSV reading for the ERP/TMS uploads (prompt 11). Pure: no I/O.
 * - delimiter `;` or `,`, detected from the header line (outside quotes);
 * - RFC 4180 quotes: a field that STARTS with `"` may contain the delimiter, line breaks and `""`; a quote in the
 *   middle of a field is kept literally (`=HYPERLINK("x")` stays as typed);
 * - UTF-8 BOM removed, CRLF/LF, blank lines skipped;
 * - bytes in UTF-8, or Windows-1252 (Excel "CSV" in Portuguese) when they are not valid UTF-8.
 */

export type ParsedCsv = {
  delimiter: ';' | ',';
  header: string[];
  /** One entry per data line, with the 1-based line number of the file where the record starts. */
  records: { line: number; cells: string[] }[];
};

/** Bytes → text: UTF-8 when valid, otherwise Windows-1252. */
export function decodeCsvBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function detectDelimiter(firstLine: string): ';' | ',' {
  let semi = 0;
  let comma = 0;
  let quoted = false;
  for (const ch of firstLine) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === ';') semi++;
    else if (!quoted && ch === ',') comma++;
  }
  return comma > semi ? ',' : ';';
}

export function parseCsv(input: string): ParsedCsv {
  const text = input.replace(/^﻿/, '');
  const firstBreak = text.search(/\r?\n/);
  const delimiter = detectDelimiter(firstBreak === -1 ? text : text.slice(0, firstBreak));

  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false; // something (even "") was read for the current field
  let line = 1;
  let rowLine = 1;

  const endField = () => {
    cells.push(field);
    field = '';
    fieldStarted = false;
  };
  const endRow = () => {
    endField();
    if (!(cells.length === 1 && cells[0]!.trim() === '')) rows.push({ line: rowLine, cells });
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else {
        if (ch === '\n') line++;
        field += ch;
      }
      continue;
    }
    if (ch === '"' && !fieldStarted && field === '') {
      inQuotes = true;
      fieldStarted = true;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
      line++;
      rowLine = line;
    } else {
      field += ch;
      fieldStarted = true;
    }
  }
  if (field !== '' || fieldStarted || cells.length) endRow();

  const [head, ...records] = rows;
  return { delimiter, header: (head?.cells ?? []).map((h) => h.trim()), records };
}
