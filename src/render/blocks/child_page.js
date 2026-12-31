import { attributes, escapeHtml } from '../html.js';

/**
 * A link to another page on this site, with its icon.
 * @param {import('../renderer.js').Block} block
 * @param {import('../renderer.js').Renderer} r
 */
export function pageLink(block, r) {
    const page = r.page(block.page);
    if (!page) return null;
    const href = r.href({ page: block.page });
    return `<p class="page-link"><a${attributes({ href })}>${r.icon(page.icon, 'page-link-icon')}<span>${escapeHtml(page.title)}</span></a></p>`;
}

/** @type {import('./index.js').BlockType} */
export default {
    types: ['child_page'],
    // The title is not saved here, so an unpublished page cannot leak through its parent.
    normalize: (_data, n, block) => {
        const page = block.id.replaceAll('-', '');
        return n.isPublished(page) ? { page } : null;
    },
    // Empty when the page was excluded after the last pull. That is on purpose, so no warning.
    render: (block, r) => pageLink(block, r) ?? '',
};
