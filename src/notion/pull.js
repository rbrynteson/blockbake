import path from 'node:path';
import { readLock, writeLock } from '../content/lock.js';
import { assignSlugs } from '../content/slugs.js';
import { readContent, withoutExcluded, writeContent } from '../content/store.js';
import { UserError } from '../util/errors.js';
import { discardDir, makeTempDir } from '../util/files.js';
import { notionLink } from '../util/ids.js';
import { Warnings } from '../util/warnings.js';
import { MediaSaver } from './media.js';
import { Normalizer } from './normalize.js';
import { walkPages } from './walk.js';

/**
 * Splits pages into those that may be published and those nobody has approved.
 * Naming a page in the config counts as approving it.
 * @param {import('./walk.js').FoundPage[]} pages
 * @param {import('../config/validate.js').LoadedConfig} config
 * @param {import('../content/slugs.js').LockFile} lock
 */
export function sortByApproval(pages, config, lock) {
    const named = new Set([config.home, ...config.include, ...Object.values(config.slugs)]);
    const approved = new Set();
    const waiting = [];
    for (const page of pages) {
        const ok = config.newPages === 'publish' || lock.pages[page.id] || named.has(page.id);
        if (ok) approved.add(page.id);
        else waiting.push(page);
    }
    return { approved, waiting };
}

/**
 * Downloads the site from Notion. Changes nothing unless everything succeeds.
 * @param {object} input
 * @param {string} input.siteDir
 * @param {import('../config/validate.js').LoadedConfig} input.config
 * @param {import('./client.js').NotionClient} input.client
 * @param {boolean} [input.allowPageDrop]
 * @param {(request: ApprovalRequest) => Promise<string[]>} input.approve Returns the IDs to publish.
 */
export async function pullSite({ siteDir, config, client, allowPageDrop = false, approve }) {
    const lock = await readLock(siteDir);
    const before = withoutExcluded(await readContent(siteDir), config.exclude);
    const warnings = new Warnings();
    const pages = await walkPages(client, config, (message) => warnings.add({ message }));

    const home = pages.find((page) => page.id === config.home);
    if (!home?.blocks.length) {
        throw new UserError('The home page in Notion is empty, so nothing was changed.', 'Add some content to it, or check "home" in the config.');
    }

    const { approved, waiting } = sortByApproval(pages, config, lock);
    const first = Object.keys(lock.pages).length === 0;
    if (waiting.length || (first && config.newPages !== 'publish')) {
        for (const id of await approve({ first, pages, waiting })) approved.add(id);
    }
    const published = pages.filter((page) => approved.has(page.id));
    const held = pages.filter((page) => !approved.has(page.id));

    const drop = before.length ? (before.length - published.length) / before.length : 0;
    if (drop > config.checks.maxPageDrop && !allowPageDrop) {
        const now = new Set(published.map((page) => page.id));
        const lost = before.filter((page) => !now.has(page.id)).map((page) => `  - ${page.title}`);
        throw new UserError(
            `The site would go from ${before.length} pages to ${published.length}, so nothing was changed. Missing now:\n${lost.join('\n')}`,
            'If you removed these on purpose, run "npx blockbake pull --allow-page-drop".',
        );
    }

    const hidden = new Set([...config.exclude, ...held.map((page) => page.id)]);
    const temp = await makeTempDir(siteDir, 'content');
    try {
        const warn = (message, page, blockId) =>
            warnings.add({ message, page: page.title, link: notionLink(page.id.replaceAll('-', ''), blockId?.replaceAll('-', '')) });
        const media = new MediaSaver({ dir: path.join(temp, 'media'), client, warn });
        const options = {
            isPublished: (id) => approved.has(id),
            isHidden: (id) => hidden.has(id),
            saveImage: (file, source) => media.saveImage(file, source),
            saveFile: (file, source) => media.saveFile(file, source),
            warn,
        };
        const results = await Promise.allSettled(
            published.map((page) => {
                // A page can move under one that is still published. Its old parent may be hidden.
                const parent = page.parent && approved.has(page.parent) ? page.parent : null;
                return new Normalizer(page.page, options).savePage(parent, page.blocks);
            }),
        );
        // Wait for every download before cleaning up, or a late one would write into a deleted folder.
        const saved = results.map((result) => {
            if (result.status === 'rejected') throw result.reason;
            return result.value;
        });
        const { paths, lock: nextLock } = assignSlugs(saved, config, lock);
        await writeContent(siteDir, temp, saved);
        await writeLock(siteDir, nextLock);
        return { pages: saved.map((page) => ({ id: page.id, title: page.title, path: paths.get(page.id) })), held, warnings, requests: client.requests };
    } catch (error) {
        await discardDir(temp);
        throw error;
    }
}

/**
 * @typedef {object} ApprovalRequest
 * @property {boolean} first True for the first pull, when nothing has been published yet.
 * @property {import('./walk.js').FoundPage[]} pages
 * @property {import('./walk.js').FoundPage[]} waiting
 */
