import { pageLink } from './child_page.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['link_to_page'],
    normalize: (data) => ({ page: data.page_id?.replaceAll('-', '') }),
    render(block, r) {
        const html = block.page ? pageLink(block, r) : null;
        if (html === null) r.warn('Links to a page or database that is not published, so the link was left out.', block);
        return html ?? '';
    },
};
