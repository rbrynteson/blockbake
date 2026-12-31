import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { UserError } from '../util/errors.js';
import { readText, recoverDir, replaceDir, stableJson } from '../util/files.js';

export const CONTENT_DIR = 'content';

/**
 * Reads the pages saved by the last pull.
 * @param {string} siteDir
 * @returns {Promise<import('../render/renderer.js').SavedPage[]>} In site order. Empty before the first pull.
 */
export async function readContent(siteDir) {
    await recoverDir(siteDir, CONTENT_DIR);
    const dir = path.join(siteDir, CONTENT_DIR);
    const index = await readText(path.join(dir, 'site.json'));
    if (index === null) return [];
    try {
        const { pages } = JSON.parse(index);
        return await Promise.all(
            pages.map(async (id) => {
                const text = await readText(path.join(dir, 'pages', `${id}.json`));
                if (text === null) throw new Error(`pages/${id}.json is missing`);
                return JSON.parse(text);
            }),
        );
    } catch (error) {
        throw new UserError(
            `The saved content is damaged: ${error.message}.`,
            'Run "npx blockbake pull" to download it again.',
        );
    }
}

/**
 * Replaces the saved content in one step. Images must already be in tempDir/media.
 * @param {string} siteDir
 * @param {string} tempDir
 * @param {import('../render/renderer.js').SavedPage[]} pages
 */
export async function writeContent(siteDir, tempDir, pages) {
    await mkdir(path.join(tempDir, 'pages'), { recursive: true });
    await writeFile(path.join(tempDir, 'site.json'), stableJson({ pages: pages.map((page) => page.id) }));
    for (const page of pages) {
        await writeFile(path.join(tempDir, 'pages', `${page.id}.json`), stableJson(page));
    }
    await replaceDir(siteDir, tempDir, CONTENT_DIR);
}

/**
 * Leaves out excluded pages and everything under them.
 * @template {{ id: string, parent: string | null }} T
 * @param {T[]} pages
 * @param {string[]} exclude
 * @returns {T[]}
 */
export function withoutExcluded(pages, exclude) {
    if (!exclude.length) return pages;
    const byId = new Map(pages.map((page) => [page.id, page]));
    const hidden = new Set(exclude);
    return pages.filter((page) => {
        const visited = new Set();
        for (let at = /** @type {T | undefined} */ (page); at && !visited.has(at.id); at = byId.get(at.parent ?? '')) {
            if (hidden.has(at.id)) return false;
            visited.add(at.id);
        }
        return true;
    });
}

/** @param {string} dir */
export async function listFiles(dir) {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return entries
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, '/'))
        .sort();
}
