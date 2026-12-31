import { attributes, escapeHtml } from '../html.js';

/**
 * Files and PDFs, shown as a link the reader can open or download.
 * @type {import('./index.js').BlockType}
 */
export default {
    types: ['file', 'pdf'],
    async normalize(data, n, block) {
        const caption = n.richText(data.caption);
        if (data.type !== 'external') return { ...(await n.file(data, block)), caption };
        return { ...n.link(data.external?.url), name: data.name || undefined, caption };
    },
    render(block, r) {
        const href = block.media ? r.file(block.media, block.name) : block.dropped || block.problem ? null : r.href(block);
        if (!href) {
            r.warn(block.problem ?? 'This file has a link that is not allowed, so it was left out.', block);
            return '';
        }
        const label = block.name || href.replace(/^https?:\/\/(www\.)?|\/$/g, '');
        const kind = block.media?.split('.')[1]?.toUpperCase();
        const detail = [kind, block.bytes && size(block.bytes)].filter(Boolean).join(', ');
        const link = `<p class="bookmark"><a${attributes({ href })}><span>${escapeHtml(label)}</span>${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</a></p>`;
        const caption = r.richText(block.caption, block);
        return caption ? `<figure class="file">${link}<figcaption>${caption}</figcaption></figure>` : link;
    },
};

/** @param {number} bytes */
function size(bytes) {
    return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
