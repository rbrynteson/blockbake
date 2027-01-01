import { attributes, escapeHtml } from '../render/html.js';
import { parseLink } from '../util/links.js';

/**
 * Choices for "social", each with an icon. The icons are part of the page, so nothing loads from these sites.
 * @type {Record<string, { label: string, icon: string }>}
 */
export const NETWORKS = {
    email: {
        label: 'Email',
        icon: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="2.5" y="4.5" width="19" height="15" rx="2"/><path d="m3 6.5 9 6.5 9-6.5"/></g>',
    },
    facebook: {
        label: 'Facebook',
        icon: '<path fill="currentColor" d="M14 22v-8.2h2.8l.5-3.4H14V8.2c0-1 .5-1.8 1.9-1.8h1.5V3.5s-1.3-.3-2.6-.3c-2.7 0-4.3 1.6-4.3 4.5v2.7h-3v3.4h3V22z"/>',
    },
    github: {
        label: 'GitHub',
        icon: '<path fill="currentColor" transform="translate(2 2) scale(1.25)" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>',
    },
    instagram: {
        label: 'Instagram',
        icon: '<g fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/></g><circle cx="17.2" cy="6.8" r="1.2" fill="currentColor"/>',
    },
    linkedin: {
        label: 'LinkedIn',
        icon: '<path fill="currentColor" d="M3.5 9h3.8v12H3.5zM5.4 3a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM9.7 9h3.6v1.7c.6-1.1 1.9-2 3.7-2 3.3 0 4.5 2 4.5 5.2V21h-3.8v-6.4c0-1.6-.4-2.7-2-2.7-1.5 0-2.2 1.1-2.2 2.7V21H9.7z"/>',
    },
    x: {
        label: 'X',
        icon: '<path fill="none" stroke="currentColor" stroke-width="1.6" d="M3.8 3.8h4l12.4 16.4h-4z"/><path stroke="currentColor" stroke-width="1.8" d="m20 3.5-7.2 7.9M10.9 13.4 4 20.5"/>',
    },
    youtube: {
        label: 'YouTube',
        icon: '<path fill="currentColor" fill-rule="evenodd" d="M5 5h14a3.5 3.5 0 0 1 3.5 3.5v7A3.5 3.5 0 0 1 19 19H5a3.5 3.5 0 0 1-3.5-3.5v-7A3.5 3.5 0 0 1 5 5zm5 3.8v6.4l5.5-3.2z"/>',
    },
};

/**
 * @typedef {object} MenuItem
 * @property {string} label
 * @property {string} href
 */

/**
 * Finds the address of every link in a menu. One whose page is not on the site is left out,
 * so deleting a page in Notion does not stop updates.
 * @param {Record<string, string>} menu Label to page or web address.
 * @param {import('../config/validate.js').LoadedConfig} config
 * @param {Map<string, string>} paths Page ID to address.
 * @param {import('../content/slugs.js').LockFile} lock
 * @param {import('../util/warnings.js').Warnings} warnings
 * @returns {MenuItem[]}
 */
export function resolveMenu(menu, config, paths, lock, warnings) {
    /** @type {Map<string, string>} Lowercase path to address. */
    const known = new Map([...paths.values()].map((path) => [path.toLowerCase(), path]));
    for (const [old, id] of Object.entries(lock.redirects)) {
        const path = paths.get(id);
        if (path && !known.has(old.toLowerCase())) known.set(old.toLowerCase(), path);
    }
    for (const from of Object.keys(config.redirects)) {
        if (!known.has(from.toLowerCase())) known.set(from.toLowerCase(), from);
    }

    /** @param {string} target */
    const find = (target) => {
        const link = parseLink(target);
        if (link?.page) return paths.get(link.page) ?? (config.exclude.includes(link.page) ? undefined : link.url);
        if (!link?.url) return undefined;
        const url = new URL(link.url, 'https://site.invalid');
        const own = url.host === 'site.invalid' || (config.domain && [config.domain, `www.${config.domain}`].includes(url.host));
        if (!own) return link.url;
        const path = url.pathname;
        const rest = url.search + url.hash;
        const address = known.get(path.toLowerCase().replace(/(.)\/+$/, '$1'));
        return address && address + rest;
    };
    const items = [];
    for (const [label, target] of Object.entries(menu)) {
        const href = find(target);
        if (href) items.push({ label, href });
        else warnings.add({ message: `The link "${label}" was left out, because its page is not on the site.` });
    }
    return items;
}

/**
 * @param {string} siteName
 * @param {MenuItem[]} menu
 * @param {string} [current] Address of the page being built.
 */
export function renderHeader(siteName, menu, current) {
    const name = `<a class="site-name" href="/">${escapeHtml(siteName)}</a>`;
    if (!menu.length) return current === '/' ? '' : `<header class="site-header">${name}</header>`;
    const items = menu.map(({ label, href }) => {
        const here = href === current ? 'page' : undefined;
        return `<li><a${attributes({ href, 'aria-current': here })}>${escapeHtml(label)}</a></li>`;
    });
    return `<header class="site-header">${name}<nav><ul>${items.join('')}</ul></nav></header>`;
}

/** @param {MenuItem[]} links */
export function renderLinks(links) {
    return links.map(({ label, href }) => `<a${attributes({ href })}>${escapeHtml(label)}</a>`).join(' ');
}

/** @param {import('../config/validate.js').LoadedConfig['social']} social */
export function renderFooter({ text, links }) {
    const icons = Object.entries(links).map(([network, href]) => {
        const { label, icon } = NETWORKS[network];
        return `<li><a${attributes({ href, 'aria-label': label, title: label })}><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></a></li>`;
    });
    if (!icons.length) return '';
    return `<footer class="site-footer"><div>${text ? `<p>${escapeHtml(text)}</p>` : ''}<ul>${icons.join('')}</ul></div></footer>`;
}
