import { UserError } from '../util/errors.js';
import { NotFoundError } from './client.js';

/** Blocks that are pages of their own, or hold things that must stay private. */
const DO_NOT_OPEN = new Set(['child_page', 'child_database', 'meeting_notes', 'transcription', 'template', 'unsupported']);

/**
 * @typedef {object} FoundPage
 * @property {string} id
 * @property {string} title
 * @property {string | null} parent
 * @property {any} page
 * @property {any[]} blocks
 */

/**
 * Finds every page from the home page down, in the order they appear in Notion.
 * @param {import('./client.js').NotionClient} client
 * @param {{ home: string, include: string[], exclude: string[] }} config
 * @param {(message: string) => void} [warn]
 * @returns {Promise<FoundPage[]>}
 */
export async function walkPages(client, { home, include, exclude }, warn = () => {}) {
    const hidden = new Set(exclude);
    /** @type {Map<string, Promise<{ page: any, title: string, blocks: any[], children: string[] } | null>>} */
    const found = new Map();

    const visit = (id, title, required) => {
        if (hidden.has(id) || found.has(id)) return;
        const loading = load(id, title, required);
        // The error is reported below. This only stops Node from treating it as unhandled meanwhile.
        loading.catch(() => {});
        found.set(id, loading);
    };
    const load = async (id, linkTitle, required) => {
        let page;
        try {
            page = await client.page(id);
        } catch (error) {
            if (!(error instanceof NotFoundError)) throw error;
            if (required) {
                throw new UserError(
                    `Notion could not find the ${required} (${id}).`,
                    'This usually means it is not shared with your connection. Open the page in Notion, choose ••• then Connections, and add yours.',
                );
            }
            warn(`"${linkTitle}" is not shared with your Notion connection, so it will not be published.`);
            return null;
        }
        if (page.in_trash) {
            if (id === home) throw new UserError('The home page is in the Notion trash.', 'Restore it, or choose another home page in the config.');
            return null;
        }
        const title = pageTitle(page);
        const blocks = await loadBlocks(client, id);
        /** @type {string[]} */
        const children = [];
        for (const child of childPages(blocks)) {
            const childId = child.id.replaceAll('-', '');
            children.push(childId);
            visit(childId, child.child_page.title, null);
        }
        return { page: { ...page, title }, title, blocks, children };
    };

    visit(home, 'Home', 'home page');
    for (const id of include) visit(id, id, 'page listed in "include"');
    // Each finished page may add more, so keep going until no new ones appear.
    for (let done = 0; done < found.size; ) {
        const batch = [...found.values()].slice(done);
        done += batch.length;
        await Promise.all(batch);
    }

    // Requests finish in any order. Walk the finished tree again, so the result is the same every time.
    /** @type {FoundPage[]} */
    const pages = [];
    const listed = new Set();
    const list = async (id, parent) => {
        const entry = await found.get(id);
        if (!entry || listed.has(id)) return;
        listed.add(id);
        pages.push({ id, title: entry.title, parent, page: entry.page, blocks: entry.blocks });
        for (const child of entry.children) await list(child, id);
    };
    for (const id of [home, ...include]) await list(id, null);
    return pages;
}

/**
 * @param {import('./client.js').NotionClient} client
 * @param {string} id
 * @returns {Promise<any[]>} Blocks with nested blocks under "children".
 */
async function loadBlocks(client, id) {
    const blocks = await client.children(id);
    await Promise.all(
        blocks.map(async (block) => {
            if (!block.has_children || block.in_trash || DO_NOT_OPEN.has(block.type)) return;
            try {
                block.children = await loadBlocks(client, block.id);
            } catch (error) {
                // A synced block can come from a page this connection cannot see.
                if (!(error instanceof NotFoundError) || block.type !== 'synced_block') throw error;
                block.type = 'unsupported';
                block.unsupported = { block_type: 'synced_block from a page that is not shared' };
            }
        }),
    );
    return blocks;
}

/**
 * @param {any[]} blocks
 * @returns {any[]}
 */
function childPages(blocks) {
    return blocks.flatMap((block) => {
        if (block.in_trash) return [];
        return block.type === 'child_page' ? [block] : childPages(block.children ?? []);
    });
}

/** @param {any} page */
function pageTitle(page) {
    const property = Object.values(page.properties ?? {}).find((/** @type {any} */ value) => value.type === 'title');
    const text = /** @type {any} */ (property)?.title.map((item) => item.plain_text).join('').trim();
    return text || 'Untitled';
}
