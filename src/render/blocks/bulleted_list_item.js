import { attributes, colorClass } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['bulleted_list_item'],
    normalize: (data, n) => ({ text: n.richText(data.rich_text), color: n.color(data.color) }),
    render: (block, r) =>
        `<li${attributes({ class: colorClass(block.color) })}>${r.richText(block.text, block)}${r.blocks(block.children)}</li>`,
    wrap: (items) => `<ul>${items}</ul>`,
};
