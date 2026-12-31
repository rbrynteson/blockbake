import { slugFromTitle } from '../content/slugs.js';
import { idFromPath, notionLink } from '../util/ids.js';
import { blockTypes } from './blocks/index.js';
import { escapeHtml } from './html.js';
import { plainText, renderRichText } from './richtext.js';

/**
 * A block as saved in content/. Other fields depend on the type.
 * @typedef {{ id: string, type: string, children?: Block[], [field: string]: any }} Block
 */

/**
 * @typedef {object} SavedPage
 * @property {string} id
 * @property {string} title
 * @property {string | null} parent
 * @property {string} lastEdited
 * @property {{ emoji: string } | { media: string }} [icon]
 * @property {{ media: string, width?: number, height?: number } | { url: string }} [cover]
 * @property {Block[]} blocks
 */

/**
 * @typedef {object} RenderSite
 * @property {string} language
 * @property {string} domain
 * @property {Map<string, SavedPage>} pages Published pages only.
 * @property {Map<string, string>} paths
 * @property {Set<string>} excluded
 * @property {import('../util/warnings.js').Warnings} warnings
 */

/** Turns one page's blocks into HTML, and gives block files what they need. */
export class Renderer {
    /**
     * @param {RenderSite} site
     * @param {SavedPage} page
     */
    constructor(site, page) {
        this.site = site;
        this.current = page;
        this.language = site.language;
        this.imageCount = 0;
        /** @type {Set<string>} Media files this page needs. */
        this.mediaUsed = new Set();
        /** @type {Map<string, string>} Path in dist/ to media file, for downloads. */
        this.filesUsed = new Map();
    }

    /**
     * A page on this site, or undefined when it is not published.
     * @param {string} id
     */
    page(id) {
        return this.site.pages.get(id);
    }

    /**
     * Address for a link target, or null when the reader could not open it.
     * @param {import('../util/links.js').LinkTarget} target
     * @returns {string | null}
     */
    href(target) {
        if (target.page) {
            const path = this.site.paths.get(target.page);
            if (path !== undefined) {
                const anchor = target.anchor && anchorsFor(this.site, target.page).get(target.anchor);
                if (target.page === this.current.id && anchor) return `#${anchor}`;
                return anchor ? `${path}#${anchor}` : path;
            }
            return target.url && !this.site.excluded.has(target.page) ? target.url : null;
        }
        return target.url ? this.ownDomain(target.url) : null;
    }

    /**
     * Turns full links to this site into short ones, so "check" can follow them.
     * @param {string} url
     */
    ownDomain(url) {
        const { domain } = this.site;
        if (!domain || !/^https?:/i.test(url)) return url;
        const { hostname, pathname, search, hash } = new URL(url);
        if (hostname !== domain && hostname !== `www.${domain}`) return url;
        const id = idFromPath(pathname);
        const path = id && this.site.paths.get(id);
        return path ? `${path}${hash}` : `${pathname}${search}${hash}`;
    }

    /**
     * @param {string} name
     */
    media(name) {
        this.mediaUsed.add(name);
        return `/media/${name}`;
    }

    /**
     * Address for a download. It ends in the file's own name, so that is what readers save it as.
     * @param {string} media
     * @param {string} name
     */
    file(media, name) {
        const path = `files/${media.split('.')[0]}/${safeFileName(name)}`;
        this.filesUsed.set(path, media);
        return encodeURI(`/${path}`);
    }

    /**
     * @param {import('./richtext.js').Span[] | undefined} spans
     * @param {Block} [block]
     */
    richText(spans, block) {
        return renderRichText(spans ?? [], this, block);
    }

    /** @param {import('./richtext.js').Span[] | undefined} spans */
    plainText(spans) {
        return plainText(spans, this);
    }

    /**
     * ID for a heading, so other pages can link to it.
     * @param {Block} block
     */
    anchor(block) {
        return anchorsFor(this.site, this.current.id).get(block.id);
    }

    /**
     * @param {{ emoji: string } | { media: string } | undefined} icon
     * @param {string} className
     */
    icon(icon, className) {
        if (!icon) return '';
        if ('emoji' in icon) return `<span class="${className}" aria-hidden="true">${escapeHtml(icon.emoji)}</span>`;
        return `<img class="${className}" src="${escapeHtml(this.media(icon.media))}" alt="" width="24" height="24">`;
    }

    /**
     * @param {string} message
     * @param {{ id?: string }} [block]
     */
    warn(message, block) {
        this.site.warnings.add({ message, page: this.current.title, link: notionLink(this.current.id, block?.id) });
    }

    /**
     * Notion returns every list item as its own block. Put neighbors in one list.
     * @param {Block[] | undefined} blocks
     * @returns {string}
     */
    blocks(blocks = []) {
        let html = '';
        for (let i = 0; i < blocks.length; ) {
            const type = blockTypes.get(blocks[i].type);
            if (!type) {
                this.warn(`"${blocks[i].was ?? blocks[i].type}" blocks are not supported yet, so this one is missing from the page.`, blocks[i]);
                i++;
                continue;
            }
            if (!type.wrap) {
                html += type.render(blocks[i], this);
                i++;
                continue;
            }
            const first = i;
            let items = '';
            while (i < blocks.length && blocks[i].type === blocks[first].type && (i === first || !type.startsNew?.(blocks[i]))) {
                items += type.render(blocks[i], this);
                i++;
            }
            html += type.wrap(items, blocks[first], this);
        }
        return html;
    }
}

/**
 * A name that works in web addresses and on every computer.
 * @param {string} name
 */
function safeFileName(name) {
    const extension = name.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? '';
    const base = name
        .slice(0, name.length - extension.length)
        .normalize('NFC')
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
    const short = [...base].slice(0, 60).join('') || 'file';
    // Windows does not allow these names.
    const reserved = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(short);
    return `${reserved ? 'file-' : ''}${short}${extension.toLowerCase()}`;
}

/** @type {WeakMap<RenderSite, Map<string, Map<string, string>>>} */
const anchorCache = new WeakMap();

/**
 * Heading IDs for a page, keyed by block ID.
 * @param {RenderSite} site
 * @param {string} pageId
 * @returns {Map<string, string>}
 */
function anchorsFor(site, pageId) {
    if (!anchorCache.has(site)) anchorCache.set(site, new Map());
    const cache = /** @type {Map<string, Map<string, string>>} */ (anchorCache.get(site));
    const saved = cache.get(pageId);
    if (saved) return saved;

    const page = /** @type {SavedPage} */ (site.pages.get(pageId));
    const renderer = new Renderer(site, page);
    const anchors = new Map();
    const used = new Set(['content']);
    const visit = (blocks = []) => {
        for (const block of blocks) {
            if (/^heading_\d$/.test(block.type)) {
                const base = slugFromTitle(renderer.plainText(block.text), block.id).slice(1);
                let anchor = base;
                for (let n = 2; used.has(anchor); n++) anchor = `${base}-${n}`;
                used.add(anchor);
                anchors.set(block.id, anchor);
            }
            visit(block.children);
        }
    };
    visit(page.blocks);
    cache.set(pageId, anchors);
    return anchors;
}
