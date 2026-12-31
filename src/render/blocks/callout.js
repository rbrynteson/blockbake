import { attributes, classes, colorClass } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['callout'],
    normalize: async (data, n, block) => ({
        text: n.richText(data.rich_text),
        color: n.color(data.color),
        icon: await n.icon(data.icon, block),
    }),
    render(block, r) {
        const text = r.richText(block.text, block);
        const first = text ? `<p>${text}</p>` : '';
        const name = classes('callout', colorClass(block.color) || 'bg-gray');
        return (
            `<div${attributes({ class: name, role: 'note' })}>${r.icon(block.icon, 'callout-icon')}` +
            `<div class="callout-body">${first}${r.blocks(block.children)}</div></div>`
        );
    },
};
