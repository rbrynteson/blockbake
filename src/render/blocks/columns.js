import { attributes } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['column_list', 'column'],
    normalize: (data) => {
        const width = Number(data.width_ratio);
        return width > 0 && width < 1 ? { width: Math.round(width * 1000) / 1000 } : {};
    },
    render(block, r) {
        // A column outside a list has nothing to sit beside.
        if (block.type === 'column') return r.blocks(block.children);
        const columns = block.children ?? [];
        const even = 1 / columns.length;
        const widths = columns.map((column) => column.width ?? even);
        const same = widths.every((width) => Math.abs(width - widths[0]) < 0.01);
        const html = columns.map((column, i) => {
            // Side by side on wide screens only. The stylesheet stacks them on phones.
            const style = same ? undefined : `--width:${Math.round(widths[i] * 1000) / 1000}`;
            return `<div${attributes({ class: 'column', style })}>${r.blocks(column.children)}</div>`;
        });
        return html.length ? `<div class="columns">${html.join('')}</div>` : '';
    },
};
