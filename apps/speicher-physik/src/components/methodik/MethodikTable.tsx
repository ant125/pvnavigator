import type { ReactNode } from "react";

export type MethodikTableColumn = {
  key: string;
  header: string;
  numeric?: boolean;
};

export function MethodikTable({
  caption,
  columns,
  rows,
  rowHeaders = false,
  fitNarrow = false,
}: {
  caption?: string;
  columns: readonly MethodikTableColumn[];
  rows: readonly (readonly ReactNode[])[];
  rowHeaders?: boolean;
  /** Below `sm`, fit the table into the text column instead of scrolling it. */
  fitNarrow?: boolean;
}) {
  const isKeyValue = columns.length === 2;

  return (
    <div
      className={`my-6 min-w-0 overflow-x-auto ${
        fitNarrow ? "max-sm:[--methodik-kv-label-width:50%]" : ""
      }`}
    >
      <table
        className={`w-full border-collapse text-sm ${
          fitNarrow ? "break-words sm:min-w-[28rem]" : "min-w-[28rem]"
        } ${
          isKeyValue ? "table-fixed" : ""
        }`}
      >
        {isKeyValue ? (
          <colgroup>
            <col style={{ width: "var(--methodik-kv-label-width, 18rem)" }} />
            <col />
          </colgroup>
        ) : null}
        {caption ? (
          <caption className="methodik-kicker-muted mb-2 text-left">
            {caption}
          </caption>
        ) : null}
        <thead>
          <tr className="border-b border-line">
            {columns.map((column, columnIndex) => {
              const valueCol = isKeyValue && columnIndex === 1;
              return (
                <th
                  key={column.key}
                  scope="col"
                  className={`bg-surface-muted px-3 py-2.5 text-xs font-semibold tracking-wide text-ink ${
                    valueCol
                      ? "text-left"
                      : column.numeric
                        ? "text-right"
                        : "text-left"
                  }`}
                >
                  {column.header}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-line-soft">
              {row.map((cell, cellIndex) => {
                const isHeader = rowHeaders && cellIndex === 0;
                const valueCol = isKeyValue && cellIndex === 1;
                const numeric =
                  !valueCol && columns[cellIndex]?.numeric === true;
                const Cell = isHeader ? "th" : "td";
                return (
                  <Cell
                    key={`${rowIndex}-${cellIndex}`}
                    scope={isHeader ? "row" : undefined}
                    className={`px-3 py-2.5 align-top ${
                      isHeader
                        ? "text-left font-medium text-ink"
                        : numeric || (valueCol && columns[cellIndex]?.numeric)
                          ? "text-right font-mono tabular-nums text-ink-secondary"
                          : valueCol
                            ? "text-left text-ink"
                            : "text-left text-ink-secondary"
                    }`}
                  >
                    {cell}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MethodikCsvPreview({
  caption,
  headers,
  rows,
}: {
  caption?: string;
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}) {
  return (
    <MethodikTable
      caption={caption}
      columns={headers.map((header, index) => ({
        key: `${header}-${index}`,
        header,
        numeric: index === headers.length - 1,
      }))}
      rows={rows}
    />
  );
}
