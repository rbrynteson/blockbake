import { blockTypes } from '../render/blocks/index.js';
import { parseLink } from '../util/links.js';

/**
 * @typedef {object} NormalizeOptions
 * @property {(id: string) => boolean} isPublished
 * @property {(id: string) => boolean} isHidden Excluded, or waiting for approval.
 * @property {(file: any, source: { kind: 'block' | 'icon' | 'cover', id: string, page: any }) => Promise<any>} saveImage
 * @property {(file: any, source: { kind: 'block', id: string, page: any }) => Promise<any>} saveFile
 * @property {(message: string, page: any, blockId?: string) => void} warn
 */

/** Turns Notion's API objects into the small, stable form kept in content/. */
export class Normalizer {
    /**
     * @param {any} page Notion page object with its title added.
     * @param {NormalizeOptions} options
     */
    constructor(page, options) {
        this.page = page;
        this.options = options;
    }

    /** @param {string} id */
    isPublished(id) {
        return this.options.isPublished(id);
    }

    /** @param {string | undefined} color */
    color(color) {
        return color && color !== 'default' ? color : undefined;
    }

    /** @param {string | null | undefined} url */
    link(url) {
        const target = parseLink(url);
        if (!target) return { dropped: true };
        // The address of a public Notion page contains its title.
        if (target.page && this.options.isHidden(target.page)) return { page: target.page };
        return target;
    }

    /**
     * @param {any[] | undefined} items Notion rich text.
     * @returns {import('../render/richtext.js').Span[]}
     */
    richText(items = []) {
        return items.map((item) => {
            const span = this.span(item);
            for (const [name, on] of Object.entries(item.annotations ?? {})) {
                if (on === true) span[name] = true;
            }
            const color = this.color(item.annotations?.color);
            if (color) span.color = color;
            return span;
        });
    }

    /** @param {any} item */
    span(item) {
        const mention = item.type === 'mention' ? item.mention : null;
        // Titles of mentioned pages are looked up when building, so a private one is never saved.
        if (mention?.type === 'page') return { mention: 'page', page: mention.page.id.replaceAll('-', '') };
        if (mention?.type === 'database' || mention?.type === 'data_source') return { mention: 'database' };
        if (mention?.type === 'date' && mention.date) {
            return { date: { start: mention.date.start, end: mention.date.end ?? undefined } };
        }
        /** @type {any} */
        const span = { text: item.plain_text ?? '' };
        if (item.type === 'equation') span.equation = true;
        // Links on a person's name lead to their Notion profile, so those are not kept.
        const url = mention?.type === 'user' ? null : (item.text?.link?.url ?? item.href);
        if (url) Object.assign(span, this.link(url));
        return span;
    }

    /**
     * @param {any} data
     * @param {any} block
     */
    image(data, block) {
        return this.options.saveImage(data, { kind: 'block', id: block.id, page: this.page });
    }

    /**
     * @param {any} data
     * @param {any} block
     */
    file(data, block) {
        return this.options.saveFile(data, { kind: 'block', id: block.id, page: this.page });
    }

    /**
     * @param {any} icon
     * @param {any} [block] The callout the icon belongs to. Leave out for the page's own icon.
     */
    async icon(icon, block) {
        if (!icon) return undefined;
        if (icon.emoji) return { emoji: icon.emoji };
        if (icon.type === 'icon') {
            this.options.warn("Uses one of Notion's own icons, which cannot be downloaded. Use an emoji or image instead.", this.page, block?.id);
            return undefined;
        }
        const file = icon.type === 'custom_emoji' ? { type: 'external', external: icon.custom_emoji } : icon;
        const saved = await this.options.saveImage(file, {
            kind: block ? 'block' : 'icon',
            id: block?.id ?? this.page.id,
            page: this.page,
        });
        return saved.media ? { media: saved.media } : undefined;
    }

    /**
     * @param {any[]} blocks Notion blocks, with nested blocks under "children".
     * @returns {Promise<any[]>}
     */
    async blocks(blocks) {
        const saved = await Promise.all(blocks.filter((block) => !block.in_trash).map((block) => this.block(block)));
        return saved.filter((block) => block !== null);
    }

    /** @param {any} block */
    async block(block) {
        const id = block.id.replaceAll('-', '');
        const type = blockTypes.get(block.type);
        if (!type) {
            return { id, type: 'unsupported', was: block.unsupported?.block_type ?? block.type };
        }
        const fields = await type.normalize(block[block.type] ?? {}, this, block);
        if (fields === null) return null;
        const children = block.children?.length ? await this.blocks(block.children) : [];
        return { id, type: block.type, ...fields, ...(children.length ? { children } : {}) };
    }

    /**
     * @param {string | null} parent
     * @param {any[]} blocks
     * @returns {Promise<import('../render/renderer.js').SavedPage>}
     */
    async savePage(parent, blocks) {
        const { page } = this;
        return {
            id: page.id.replaceAll('-', ''),
            title: page.title,
            parent,
            lastEdited: page.last_edited_time,
            icon: await this.icon(page.icon),
            cover: page.cover ? await this.options.saveImage(page.cover, { kind: 'cover', id: page.id, page }) : undefined,
            blocks: await this.blocks(blocks),
        };
    }
}
