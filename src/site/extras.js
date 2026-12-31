import { escapeHtml } from '../render/html.js';
import { UserError } from '../util/errors.js';

/** Cloudflare's limits for plain redirects and for ones with a wildcard. */
const MAX_REDIRECTS = 2000;
const MAX_WILDCARDS = 100;

/**
 * @param {string} domain
 * @param {{ path: string, lastEdited: string }[]} pages
 */
export function sitemap(domain, pages) {
    const rows = pages.map(({ path, lastEdited }) => {
        const url = new URL(path, `https://${domain}`).href;
        return `<url><loc>${escapeHtml(url)}</loc><lastmod>${escapeHtml(lastEdited.slice(0, 10))}</lastmod></url>`;
    });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}

/**
 * Crawling stays allowed even when indexing is off. A search engine has to
 * open a page to see its "noindex".
 * @param {{ domain: string, seo: { indexing: boolean } }} config
 */
export function robots({ domain, seo }) {
    const map = seo.indexing ? `\nSitemap: https://${domain}/sitemap.xml\n` : '';
    return `User-agent: *\nAllow: /\n${map}`;
}

/** @param {boolean} indexing */
export function headers(indexing) {
    return `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
${indexing ? '' : '  X-Robots-Tag: noindex\n'}
/assets/*
  Cache-Control: public, max-age=31556952, immutable

/files/*
  Cache-Control: public, max-age=31556952, immutable

/media/*
  Cache-Control: public, max-age=31556952, immutable
  Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox
${
    indexing
        ? `
https://:worker.:account.workers.dev/*
  X-Robots-Tag: noindex
`
        : ''
}`;
}

/**
 * The end of a Notion address, such as "Tournament-Calendar" in /Tournament-Calendar-1b3b...
 * @param {string} title
 */
function notionTitle(title) {
    return title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
}

/**
 * @param {object} input
 * @param {Record<string, string>} input.configured
 * @param {import('../content/slugs.js').LockFile} input.lock
 * @param {{ id: string, title: string, path: string }[]} input.pages
 * @returns {{ text: string, dropped: number }}
 */
export function redirects({ configured, lock, pages }) {
    const paths = new Map(pages.map((page) => [page.id, page.path]));
    const live = new Set(pages.map((page) => page.path.toLowerCase()));
    /** @type {Map<string, string>} */
    const rules = new Map();
    const add = (from, to) => {
        const key = encodePath(from);
        if (!rules.has(key) && !live.has(from.toLowerCase())) rules.set(key, encodePath(to));
    };
    for (const [from, to] of Object.entries(configured)) {
        if (live.has(from.toLowerCase())) {
            throw new UserError(
                `The config redirects ${from}, but a page already lives there.`,
                'Remove that redirect, or give the page another address in slugs.',
            );
        }
        add(from, to);
    }
    for (const [from, id] of Object.entries(lock.redirects)) add(from, /** @type {string} */ (paths.get(id)));
    // People have bookmarks from when the site was served by Notion itself.
    // The wildcard also covers titles the page had before. Past the limit, only the current title works.
    for (const { id } of pages) add(`/${id}`, /** @type {string} */ (paths.get(id)));
    for (const { id, title, path } of pages.slice(MAX_WILDCARDS)) {
        const name = notionTitle(title);
        if (name) add(`/${name}-${id}`, path);
    }
    const lines = [...rules].map(([from, to]) => `${from} ${to} 301`);
    const kept = lines.slice(0, MAX_REDIRECTS);
    // Cloudflare wants these after the plain ones.
    const wildcards = pages.slice(0, MAX_WILDCARDS).map(({ id, path }) => `/*-${id} ${encodePath(path)} 301`);
    return { text: `${[...kept, ...wildcards].join('\n')}\n`, dropped: lines.length - kept.length };
}

/**
 * Percent-encodes an address, whether or not it already was.
 * @param {string} address
 */
function encodePath(address) {
    try {
        return encodeURI(decodeURI(address));
    } catch {
        return encodeURI(address);
    }
}

/** @param {string} emoji */
export function emojiFavicon(emoji) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="54" font-size="84" text-anchor="middle" dominant-baseline="middle">${escapeHtml(emoji)}</text></svg>\n`;
}
