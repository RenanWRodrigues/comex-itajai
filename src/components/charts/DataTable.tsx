'use client';

import { useMemo, useState, type ReactNode } from 'react';
import tableStyles from '../ui/Table.module.css';
import styles from './charts.module.css';

export type SortValue = number | string | null | undefined;

export type DataColumn<Row> = {
  key: string;
  header: string;
  /** Numbers align right with tabular figures. */
  numeric?: boolean;
  render?: (row: Row) => ReactNode;
  /** What the column sorts by (default: the row's `key` field). */
  sortValue?: (row: Row) => SortValue;
  sortable?: boolean;
};

type Sort = { key: string; dir: 'asc' | 'desc' };

type Props<Row> = {
  caption: string;
  captionHidden?: boolean;
  columns: readonly DataColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  initialSort?: Sort;
  emptyMessage?: string;
};

const valueOf = <Row,>(row: Row, col: DataColumn<Row>): SortValue => (col.sortValue ? col.sortValue(row) : ((row as Record<string, unknown>)[col.key] as SortValue));

/** Stable sort; empty values always last; strings in pt-BR order. */
export function sortRows<Row>(rows: readonly Row[], col: DataColumn<Row>, dir: Sort['dir']): Row[] {
  const sign = dir === 'asc' ? 1 : -1;
  return rows
    .map((row, i) => ({ row, i, v: valueOf(row, col) }))
    .sort((a, b) => {
      const ea = a.v === null || a.v === undefined || (typeof a.v === 'number' && Number.isNaN(a.v));
      const eb = b.v === null || b.v === undefined || (typeof b.v === 'number' && Number.isNaN(b.v));
      if (ea || eb) return ea === eb ? a.i - b.i : ea ? 1 : -1;
      const c = typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : String(a.v).localeCompare(String(b.v), 'pt-BR', { numeric: true });
      return c * sign || a.i - b.i;
    })
    .map((x) => x.row);
}

function cell<Row>(row: Row, col: DataColumn<Row>): ReactNode {
  if (col.render) return col.render(row);
  const v = (row as Record<string, unknown>)[col.key];
  return v == null ? '—' : String(v);
}

/**
 * Sortable data table: click (or Enter/Space on) a header to sort; numeric columns start largest first. Numbers right
 * aligned; below 600 px each row is a stacked block (same CSS as ui/Table) and the headers stay visible as a row of
 * sort buttons, so sorting still works by touch and keyboard focus is never on a hidden control.
 */
export function DataTable<Row>({ caption, captionHidden, columns, rows, rowKey, initialSort, emptyMessage = 'Sem dados para os filtros escolhidos.' }: Props<Row>) {
  const [sort, setSort] = useState<Sort | null>(initialSort ?? null);
  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    return col ? sortRows(rows, col, sort.dir) : rows;
  }, [rows, columns, sort]);

  const toggle = (col: DataColumn<Row>) =>
    setSort((s) => (s?.key === col.key ? { key: col.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: col.key, dir: col.numeric ? 'desc' : 'asc' }));

  return (
    <div className={tableStyles.scroll} role="region" aria-label={caption} tabIndex={0}>
      <table className={`${tableStyles.table} ${styles.dataTable}`}>
        <caption className={captionHidden ? 'sr-only' : tableStyles.caption}>
          {caption}
          {sort ? <span className="sr-only">, ordenada por {columns.find((c) => c.key === sort.key)?.header} {sort.dir === 'asc' ? 'crescente' : 'decrescente'}</span> : null}
        </caption>
        <thead>
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              const ariaSort = active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined;
              return (
                <th key={c.key} scope="col" className={c.numeric ? tableStyles.num : undefined} aria-sort={ariaSort}>
                  {c.sortable === false ? (
                    c.header
                  ) : (
                    <button type="button" className={styles.sortBtn} onClick={() => toggle(c)}>
                      {c.header}
                      <span className={styles.sortIcon} aria-hidden="true">
                        {active ? (sort!.dir === 'asc' ? '▲' : '▼') : '↕'}
                      </span>
                    </button>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className={tableStyles.empty}>
                {emptyMessage}
              </td>
            </tr>
          ) : (
            sorted.map((r) => (
              <tr key={rowKey(r)}>
                {columns.map((c) => (
                  <td key={c.key} data-label={c.header} className={c.numeric ? tableStyles.num : undefined}>
                    {cell(r, c)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
