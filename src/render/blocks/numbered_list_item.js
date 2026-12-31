import { attributes, colorClass } from '../html.js';

const FORMATS = { letters: 'a', roman: 'i' };

/** @type {import('./index.js').BlockType} */
export default {
    types: ['numbered_list_item'],
    normalize: (data, n) => ({
        text: n.richText(data.rich_text),
        color: n.color(data.color),
        // Notion only sends these on the first item of a list.
        start: data.list_start_index,
        format: data.list_format,
    }),
    render: (block, r) =>
        `<li${attributes({ class: colorClass(block.color) })}>${r.richText(block.text, block)}${r.blocks(block.children)}</li>`,
    startsNew: (block) => block.start !== undefined,
    wrap: (items, first) =>
        `<ol${attributes({ start: first.start > 1 ? first.start : undefined, type: FORMATS[first.format] })}>${items}</ol>`,
};
