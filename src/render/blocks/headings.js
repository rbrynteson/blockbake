import { attributes, colorClass } from '../html.js';

/** The page title is the only h1, so Notion's headings move down one level. */
const TAGS = { heading_1: 'h2', heading_2: 'h3', heading_3: 'h4', heading_4: 'h5' };

/** @type {import('./index.js').BlockType} */
export default {
    types: Object.keys(TAGS),
    normalize: (data, n) => ({
        text: n.richText(data.rich_text),
        color: n.color(data.color),
        toggle: data.is_toggleable || undefined,
    }),
    render(block, r) {
        const text = r.richText(block.text, block);
        if (!text) return r.blocks(block.children);
        const tag = TAGS[block.type];
        const heading = `<${tag}${attributes({ id: r.anchor(block), class: colorClass(block.color) })}>${text}</${tag}>`;
        if (!block.toggle) return heading + r.blocks(block.children);
        return `<details><summary>${heading}</summary><div class="indent">${r.blocks(block.children)}</div></details>`;
    },
};
