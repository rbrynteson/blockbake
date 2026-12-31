import { attributes, classes, colorClass } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['to_do'],
    normalize: (data, n) => ({
        text: n.richText(data.rich_text),
        color: n.color(data.color),
        checked: data.checked || undefined,
    }),
    render(block, r) {
        const box = `<input type="checkbox" disabled${block.checked ? ' checked' : ''}>`;
        const text = `<label>${box} <span>${r.richText(block.text, block)}</span></label>`;
        const name = classes(block.checked && 'done', colorClass(block.color));
        return `<li${attributes({ class: name })}>${text}${r.blocks(block.children)}</li>`;
    },
    wrap: (items) => `<ul class="todo">${items}</ul>`,
};
