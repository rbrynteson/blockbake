import { loadConfig } from '../config/load.js';
import { readLock } from '../content/lock.js';
import { assignSlugs } from '../content/slugs.js';
import { NotionClient } from '../notion/client.js';
import { sortByApproval } from '../notion/pull.js';
import { walkPages } from '../notion/walk.js';
import { notionLink } from '../util/ids.js';
import { requireToken } from './env.js';

export const options = {};

/** @param {import('./main.js').CommandContext} context */
export default async function pages({ siteDir, print, env, notionUrl }) {
    const config = await loadConfig(siteDir);
    const client = new NotionClient({ token: await requireToken(siteDir, env), baseUrl: notionUrl });
    const lock = await readLock(siteDir);
    /** @type {string[]} */
    const notes = [];
    const found = await walkPages(client, config, (message) => notes.push(message));
    const { approved } = sortByApproval(found, config, lock);
    // Known pages come first, so a page that is only waiting cannot change their addresses here.
    const ordered = [...found.filter((page) => approved.has(page.id)), ...found.filter((page) => !approved.has(page.id))];
    const { paths } = assignSlugs(ordered, config, lock);

    const width = Math.max(...[...paths.values()].map((path) => path.length));
    for (const page of found) {
        const status = approved.has(page.id) ? '' : '  (new, needs approval)';
        print(`${/** @type {string} */ (paths.get(page.id)).padEnd(width)}  ${page.title}${status}`);
    }
    const waiting = found.length - approved.size;
    print(`\n${approved.size} page${approved.size === 1 ? '' : 's'} approved, ${waiting} waiting for approval.`);
    if (config.exclude.length) {
        print(`Excluded, along with everything under them:`);
        for (const id of config.exclude) print(`  ${notionLink(id)}`);
    }
    for (const note of notes) print(`  ! ${note}`);
    print('Nothing was changed.');
}
