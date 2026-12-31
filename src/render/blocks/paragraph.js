import { attributes, colorClass } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['paragraph'],
    normalize: (data, n) => ({ text: n.richText(data.rich_text), color: n.color(data.color) }),
    render(block, r) {
        const text = r.richText(block.text, block);
        const children = r.blocks(block.children);
        // People use blank lines in Notion to space things out.
        if (!text && !children) return '<p class="blank"></p>';
        const html = text ? `<p${attributes({ class: colorClass(block.color) })}>${text}</p>` : '';
        return children ? `${html}<div class="indent">${children}</div>` : html;
    },
};
