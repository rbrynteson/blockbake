import { idFromPath } from './ids.js';

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);
const APP_HOSTS = new Set(['notion.so', 'www.notion.so', 'app.notion.com', 'notion.com', 'www.notion.com']);

/** Query keys and hosts that only appear on temporary, private file links. */
export const SIGNED_URL = /x-amz-signature|x-amz-credential|secure\.notion-static\.com|prod-files-secure|file\.notion\.so\/f/i;

/**
 * @typedef {object} LinkTarget
 * @property {string} [page] Notion page ID.
 * @property {string} [anchor] ID of a block on that page.
 * @property {string} [url] Where to go when the page is not part of this site.
 */

/**
 * Works out what a link written in Notion points to.
 * @param {string | null | undefined} url
 * @returns {LinkTarget | null} null when the link must not be used.
 */
export function parseLink(url) {
    if (!url || SIGNED_URL.test(url)) return null;
    // Notion writes links to other pages as "/<id>" or "/<id>#<block>".
    if (url.startsWith('/') && !url.startsWith('//')) {
        const page = idFromPath(url.split(/[?#]/)[0]);
        return page ? withAnchor(page, url.split('#')[1]) : { url };
    }
    if (url.startsWith('#')) return { url };
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }
    if (!SAFE_PROTOCOLS.has(parsed.protocol)) return null;
    const publicSite = parsed.hostname.endsWith('.notion.site');
    if (publicSite || APP_HOSTS.has(parsed.hostname)) {
        const page = idFromPath(parsed.pathname) ?? idFromPath(parsed.searchParams.get('p') ?? '');
        if (page) {
            const target = withAnchor(page, parsed.hash.slice(1));
            // A public Notion site may belong to anyone, so its link still works without us.
            return publicSite ? { ...target, url: parsed.href } : target;
        }
    }
    return { url: parsed.href };
}

/**
 * @param {string} page
 * @param {string | undefined} hash
 * @returns {LinkTarget}
 */
function withAnchor(page, hash) {
    const anchor = idFromPath(hash ?? '');
    return anchor ? { page, anchor } : { page };
}
