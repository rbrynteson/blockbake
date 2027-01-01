import { attributes, escapeHtml } from '../render/html.js';
import { renderFooter, renderHeader } from './navigation.js';

/**
 * @typedef {object} Shell
 * @property {import('../config/validate.js').LoadedConfig} config
 * @property {string} stylesheet
 * @property {string} head HTML added at the end of the page's head.
 * @property {string} header HTML that replaces the built-in header.
 * @property {string} footer HTML that replaces the built-in footer.
 * @property {string} cookies Cookie banner, or nothing.
 * @property {import('./navigation.js').MenuItem[]} menu
 * @property {string} [favicon]
 */

/**
 * Wraps page content in a full HTML document.
 * @param {Shell} shell
 * @param {{ title: string, description?: string, author?: string, path?: string, image?: string, cover?: string, body: string, noindex?: boolean }} page
 */
export function renderDocument({ config, stylesheet, head: extraHead, header, footer, cookies, menu, favicon }, page) {
    const isHome = page.path === '/';
    const title = isHome || page.title === config.siteName ? page.title : `${page.title} · ${config.siteName}`;
    const base = config.domain ? `https://${config.domain}` : '';
    const hidden = page.noindex || !config.seo.indexing;
    // A test site should not claim to be the real one, so it gets no canonical address.
    const url = !hidden && base && page.path ? new URL(page.path, base).href : undefined;
    const meta = (values) => (Object.values(values).every(Boolean) ? `<meta${attributes(values)}>` : '');
    const head = [
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        `<title>${escapeHtml(title)}</title>`,
        meta({ name: 'description', content: page.description }),
        meta({ name: 'author', content: page.author }),
        hidden ? '<meta name="robots" content="noindex">' : '',
        url ? `<link rel="canonical" href="${escapeHtml(url)}">` : '',
        meta({ property: 'og:title', content: page.title }),
        meta({ property: 'og:description', content: page.description }),
        '<meta property="og:type" content="website">',
        meta({ property: 'og:site_name', content: config.siteName }),
        meta({ property: 'og:url', content: url }),
        base && page.image ? meta({ property: 'og:image', content: new URL(page.image, base).href }) : '',
        meta({ name: 'twitter:card', content: base && page.image ? 'summary_large_image' : 'summary' }),
        '<meta name="color-scheme" content="light dark">',
        favicon ? `<link rel="icon" href="${escapeHtml(favicon)}">` : '',
        `<link rel="stylesheet" href="${stylesheet}">`,
        extraHead.trim(),
    ].filter(Boolean);
    return `<!doctype html>
<html lang="${escapeHtml(config.language)}">
<head>
${head.join('\n')}
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
${header || renderHeader(config.siteName, menu, page.path)}
${page.cover ?? ''}
<main id="content">
${page.body}
</main>
${footer || renderFooter(config.social)}
${cookies}
</body>
</html>
`;
}
