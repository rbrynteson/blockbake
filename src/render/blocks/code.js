import { attributes, escapeHtml } from '../html.js';

/** @type {import('./index.js').BlockType} */
export default {
    types: ['code'],
    normalize: (data, n) => ({
        text: n.richText(data.rich_text),
        caption: n.richText(data.caption),
        language: data.language,
    }),
    render(block, r) {
        const source = block.text.map((span) => span.text ?? '').join('');
        const language = String(block.language ?? '').toLowerCase().replace(/[^a-z0-9+#]+/g, '-');
        const name = language && language !== 'plain-text' ? `language-${language}` : '';
        const caption = r.richText(block.caption, block);
        // tabindex lets keyboard users scroll long lines.
        const code = `<pre tabindex="0"><code${attributes({ class: name })}>${escapeHtml(source)}</code></pre>`;
        return caption ? `<figure>${code}<figcaption>${caption}</figcaption></figure>` : code;
    },
};
