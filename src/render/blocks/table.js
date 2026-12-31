import { attributes } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['table'],
    normalize: (data) => ({
        columnHeader: data.has_column_header || undefined,
        rowHeader: data.has_row_header || undefined,
        merged: data.merged_cells?.length
            ? data.merged_cells.map((cell) => ({
                  row: cell.row_index,
                  column: cell.column_index,
                  rows: cell.row_span,
                  columns: cell.column_span,
              }))
            : undefined,
    }),
    render(block, r) {
        const spans = new Map();
        const covered = new Set();
        for (const { row, column, rows, columns } of block.merged ?? []) {
            spans.set(`${row},${column}`, { rows, columns });
            for (let y = row; y < row + rows; y++) {
                for (let x = column; x < column + columns; x++) {
                    if (y !== row || x !== column) covered.add(`${y},${x}`);
                }
            }
        }
        const rows = (block.children ?? []).map((row, y) => {
            const cells = row.cells.map((cell, x) => {
                const key = `${y},${x}`;
                if (covered.has(key)) return '';
                const span = spans.get(key);
                const top = block.columnHeader && y === 0;
                const side = block.rowHeader && x === 0;
                const tag = top || side ? 'th' : 'td';
                const values = attributes({
                    scope: top ? 'col' : side ? 'row' : undefined,
                    rowspan: span?.rows > 1 ? span.rows : undefined,
                    colspan: span?.columns > 1 ? span.columns : undefined,
                });
                return `<${tag}${values}>${r.richText(cell, row)}</${tag}>`;
            });
            return `<tr>${cells.join('')}</tr>`;
        });
        // A cell merged from the header into the body would be cut off by thead.
        const split = block.columnHeader && !(block.merged ?? []).some(({ row, rows: count }) => row === 0 && count > 1);
        const body = split
            ? `<thead>${rows[0] ?? ''}</thead><tbody>${rows.slice(1).join('')}</tbody>`
            : `<tbody>${rows.join('')}</tbody>`;
        return `<div class="table" tabindex="0"><table>${body}</table></div>`;
    },
};
