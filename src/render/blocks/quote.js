import { attributes, colorClass } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['quote'],
    normalize: (data, n) => ({ text: n.richText(data.rich_text), color: n.color(data.color) }),
    render(block, r) {
        const text = r.richText(block.text, block);
        const first = text ? `<p>${text}</p>` : '';
        return `<blockquote${attributes({ class: colorClass(block.color) })}>${first}${r.blocks(block.children)}</blockquote>`;
    },
};
