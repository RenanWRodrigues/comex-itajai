/**
 * CSV for spreadsheets in pt-BR (pure): `;` separator (Excel in Portuguese uses the comma as decimal mark),
 * CRLF line ends and a UTF-8 BOM so accents open correctly. Fields with `;`, quotes or line breaks are quoted.
 */
export type CsvValue = string | number | null | undefined;

const field = (v: CsvValue): string => {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'number' ? String(v).replace('.', ',') : v;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(headers: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  return `﻿${[headers, ...rows].map((r) => r.map(field).join(';')).join('\r\n')}\r\n`;
}
