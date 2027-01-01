import { UserError } from '../util/errors.js';

/** Paths the build writes itself. */
const RESERVED = new Set(['404', 'index', 'assets', 'media', 'favicon']);

/** Names Windows refuses to use for files. */
const WINDOWS_NAMES = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/;

/**
 * @typedef {object} LockFile
 * @property {1} version
 * @property {Record<string, { slug: string }>} pages Approved pages and their paths.
 * @property {Record<string, string>} redirects Old path to page ID.
 */

/** @param {string} segment */
function isUnusable(segment) {
    return RESERVED.has(segment) || WINDOWS_NAMES.test(segment);
}

/**
 * Says what is wrong with a path the user wrote, or null when it is fine.
 * @param {string} slug
 */
export function slugProblem(slug) {
    if (slug === '/') return 'is the home page, which is set by "home".';
    if (!/^(\/[a-z0-9]+([-_][a-z0-9]+)*)+$/i.test(slug)) {
        return 'should start with / and use only letters, numbers and single dashes.';
    }
    const segments = slug.toLowerCase().slice(1).split('/');
    if (RESERVED.has(segments[0]) || segments.some((part) => WINDOWS_NAMES.test(part) || part === 'index')) {
        return 'is a reserved name.';
    }
    return null;
}

/**
 * Tidies an address someone typed, so "summer-camp/" works as well as "/summer-camp".
 * @param {string} text
 */
export function tidySlug(text) {
    return `/${text.trim().replace(/^\/+|\/+$/g, '')}`;
}

/**
 * Makes a path from a page title, such as "FAQ & Rules" to "/faq-and-rules".
 * @param {string} title
 * @param {string} id Used when the title has no Latin letters or numbers.
 */
export function slugFromTitle(title, id) {
    const slug = title
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/['’]/g, '')
        .replaceAll('&', ' and ')
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 80)
        .replace(/^-+|-+$/g, '');
    if (!slug) return `/page-${id.slice(0, 8)}`;
    return isUnusable(slug) ? `/${slug}-page` : `/${slug}`;
}

/**
 * Decides the path of every page: config first, then an address chosen just now, then the lock file, then the title.
 * @param {{ id: string, title: string }[]} pages In site order, so duplicates number the same way each time.
 * @param {{ home: string, slugs: Record<string, string> }} config
 * @param {LockFile} lock
 * @param {{ page: string, slug: string }} [chosen]
 * @returns {{ paths: Map<string, string>, lock: LockFile }}
 */
export function assignSlugs(pages, config, lock, chosen) {
    /** @type {Map<string, string>} */
    const paths = new Map();
    /** @type {Map<string, string>} Lowercase path to page, because Windows ignores case. */
    const taken = new Map();
    const take = (id, slug) => {
        paths.set(id, slug);
        taken.set(slug.toLowerCase(), id);
    };
    const published = new Set(pages.map((page) => page.id));

    if (published.has(config.home)) take(config.home, '/');
    for (const [slug, id] of Object.entries(config.slugs)) {
        if (published.has(id)) take(id, slug);
    }
    if (chosen && published.has(chosen.page) && !paths.has(chosen.page)) take(chosen.page, chosen.slug);
    for (const { id } of pages) {
        const saved = lock.pages[id]?.slug;
        if (saved && saved !== '/' && !paths.has(id) && !taken.has(saved.toLowerCase())) take(id, saved);
    }
    // An old address still redirects somewhere, so a new page should not claim it.
    const retired = new Set(
        Object.entries(lock.redirects).filter(([, id]) => published.has(id)).map(([slug]) => slug.toLowerCase()),
    );
    for (const { id, title } of pages) {
        if (paths.has(id)) continue;
        const base = slugFromTitle(title, id);
        let slug = base;
        for (let n = 2; taken.has(slug) || (retired.has(slug) && lock.redirects[slug] !== id); n++) slug = `${base}-${n}`;
        take(id, slug);
    }

    /** @type {LockFile} */
    const next = { version: 1, pages: {}, redirects: {} };
    for (const { id } of pages) next.pages[id] = { slug: /** @type {string} */ (paths.get(id)) };
    const old = { ...lock.redirects };
    for (const [id, { slug }] of Object.entries(lock.pages)) {
        if (published.has(id) && slug !== '/' && slug !== paths.get(id)) old[slug] = id;
    }
    for (const [slug, id] of Object.entries(old)) {
        if (published.has(id) && !taken.has(slug.toLowerCase())) next.redirects[slug] = id;
    }
    return { paths, lock: next };
}

/**
 * @param {any} data
 * @returns {LockFile}
 */
export function parseLock(data) {
    if (data?.version !== 1 || typeof data.pages !== 'object' || typeof data.redirects !== 'object') {
        throw new UserError(
            'blockbake.lock.json is not in a format this version understands.',
            'Restore the last good copy from Git, or update Blockbake.',
        );
    }
    return data;
}
