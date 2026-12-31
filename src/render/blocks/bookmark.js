import { attributes, escapeHtml } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['bookmark'],
    normalize: (data, n) => ({ ...n.link(data.url), caption: n.richText(data.caption) }),
    render(block, r) {
        const href = block.dropped ? null : r.href(block);
        const target = block.page && r.page(block.page);
        if (href === null) {
            r.warn('This bookmark points at a page that is not published or a link that is not allowed, so it was left out.', block);
            return '';
        }
        const label = r.plainText(block.caption) || target?.title || href.replace(/^https?:\/\/(www\.)?|\/$/g, '');
        const detail = /^https?:/.test(href) ? `<small>${escapeHtml(new URL(href).hostname)}</small>` : '';
        return `<p class="bookmark"><a${attributes({ href })}><span>${escapeHtml(label)}</span>${detail}</a></p>`;
    },
};
