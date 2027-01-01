import { attributes, escapeHtml } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    // A link preview is a card from GitHub, Slack and the like. Notion only shares its address.
    types: ['bookmark', 'link_preview'],
    normalize: (data, n) => ({ ...n.link(data.url), caption: n.richText(data.caption) }),
    render(block, r) {
        const href = block.dropped ? null : r.href(block);
        const target = block.page && r.page(block.page);
        if (href === null) {
            r.warn('This bookmark points at a page that is not published or a link that is not allowed, so it was left out.', block);
            return '';
        }
        const path = block.type === 'link_preview' && /^https?:/.test(href) ? decodePath(new URL(href).pathname) : '';
        const label = r.plainText(block.caption) || target?.title || path || href.replace(/^https?:\/\/(www\.)?|\/$/g, '');
        const detail = /^https?:/.test(href) ? `<small>${escapeHtml(new URL(href).hostname)}</small>` : '';
        return `<p class="bookmark"><a${attributes({ href })}><span>${escapeHtml(label)}</span>${detail}</a></p>`;
    },
};

/** @param {string} path Such as "/owner/project" */
function decodePath(path) {
    const text = path.replace(/^\/+|\/+$/g, '');
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
}
