import React from 'react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  className?: string;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  emptyState?: React.ReactNode;
  compact?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  emptyState,
  compact = false,
}: DataTableProps<T>) {
  const cellPad = compact ? 'px-gutter-sm py-gutter-sm' : 'px-gutter-md py-gutter-sm';

  if (rows.length === 0 && emptyState) {
    return (
      <div className="w-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-lg">
        {emptyState}
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container/40 dark:bg-dark-surface-container/40">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`${cellPad} font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                } ${col.className ?? ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-light-outline dark:divide-dark-outline">
          {rows.map((row) => (
            <tr
              key={getRowKey(row)}
              className="hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change"
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`${cellPad} ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  } ${col.className ?? ''}`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
