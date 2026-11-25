import type { ReactNode } from 'react';
import styles from './Table.module.css';

export type Column<Row> = {
  key: string;
  header: string;
  /** Numbers align right with tabular figures. */
  numeric?: boolean;
  render?: (row: Row) => ReactNode;
};

type Props<Row> = {
  /** Accessible name; visible unless captionHidden (e.g. when the card title already says it). */
  caption: string;
  captionHidden?: boolean;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  emptyMessage?: string;
};

function cell<Row>(row: Row, col: Column<Row>): ReactNode {
  if (col.render) return col.render(row);
  const v = (row as Record<string, unknown>)[col.key];
  return v == null ? '—' : String(v);
}

/** Data table; below 600 px each row becomes a stacked block with the column name beside each value. */
export function Table<Row>({
  caption,
  captionHidden,
  columns,
  rows,
  rowKey,
  emptyMessage = 'Sem dados para os filtros escolhidos.',
}: Props<Row>) {
  return (
    // Focusable, named region so keyboard users can scroll wide tables (axe: scrollable-region-focusable).
    <div className={styles.scroll} role="region" aria-label={caption} tabIndex={0}>
      <table className={styles.table}>
        <caption className={captionHidden ? 'sr-only' : styles.caption}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.numeric ? styles.num : undefined}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className={styles.empty}>
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={rowKey(r)}>
                {columns.map((c) => (
                  <td key={c.key} data-label={c.header} className={c.numeric ? styles.num : undefined}>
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
