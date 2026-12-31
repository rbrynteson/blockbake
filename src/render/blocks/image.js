import { attributes } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['image'],
    normalize: async (data, n, block) => ({ ...(await n.image(data, block)), caption: n.richText(data.caption) }),
    render(block, r) {
        if (!block.media && !block.url) {
            r.warn(block.problem ?? 'This image could not be used, so it was left out.', block);
            return '';
        }
        const alt = r.plainText(block.caption);
        if (!alt) r.warn('An image has no caption. Add one in Notion, so people using screen readers know what it shows.', block);
        // The first image is often visible right away, so it should not wait.
        const lazy = r.imageCount++ > 0;
        const image = `<img${attributes({
            src: block.media ? r.media(block.media) : block.url,
            alt,
            width: block.width,
            height: block.height,
            loading: lazy ? 'lazy' : undefined,
            decoding: 'async',
        })}>`;
        const caption = r.richText(block.caption, block);
        return `<figure>${image}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
    },
};
