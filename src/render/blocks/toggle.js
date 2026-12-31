import { attributes, colorClass } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['toggle'],
    normalize: (data, n) => ({ text: n.richText(data.rich_text), color: n.color(data.color) }),
    render: (block, r) =>
        `<details${attributes({ class: colorClass(block.color) })}><summary>${r.richText(block.text, block)}</summary>` +
        `<div class="indent">${r.blocks(block.children)}</div></details>`,
};
