import { loadConfig } from '../config/load.js';
import { slugProblem, tidySlug } from '../content/slugs.js';
import { NotionClient } from '../notion/client.js';
import { pullSite } from '../notion/pull.js';
import { UserError } from '../util/errors.js';
import { notionLink, parseNotionId } from '../util/ids.js';
import { openPrompt } from './ask.js';
import { requireToken } from './env.js';

export const options = {
    yes: { type: 'boolean', short: 'y' },
    approve: { type: 'string', multiple: true },
    address: { type: 'string' },
    'allow-page-drop': { type: 'boolean' },
};
export const usage = [
    ['--yes', 'Publish every page found, without asking'],
    ['--approve <link>', 'Publish this new page (can be used more than once)'],
    ['--address <path>', 'Address for the page in --approve, such as /summer-camp'],
    ['--allow-page-drop', 'Continue even if many pages have disappeared'],
];

/** @param {import('./main.js').CommandContext} context */
export default async function pull(context) {
    const { siteDir, options: flags, print } = context;
    const config = await loadConfig(siteDir);
    const chosen = (flags.approve ?? []).map((value) => {
        const id = parseNotionId(value);
        if (!id) throw new UserError(`"${value}" is not a Notion link or page ID.`, 'Copy the link from Share, then Copy link, in Notion.');
        return id;
    });
    const address = chooseAddress(flags.address, chosen);
    const client = new NotionClient({ token: await requireToken(siteDir, context.env), baseUrl: context.notionUrl });
    print('Reading pages from Notion...');
    const result = await pullSite({
        siteDir,
        config,
        client,
        allowPageDrop: flags['allow-page-drop'],
        address,
        approve: (request) => approve(request, chosen, context),
    });
    print(`Downloaded ${result.pages.length} page${result.pages.length === 1 ? '' : 's'}.`);
    if (result.held.length) {
        print(`\nNot published, waiting for approval:`);
        if (context.env.GITHUB_ACTIONS) {
            // Anyone can read the logs of a public repository, so leave out the titles.
            for (const page of result.held) print(`::warning title=New page waiting for approval::${notionLink(page.id)}`);
            print('To publish one, choose "Run workflow" and paste its link into the first box.');
        } else {
            for (const page of result.held) print(`  ${page.title}\n    ${notionLink(page.id)}`);
            print('To publish one, run "npx blockbake pull" in a terminal, or add it to slugs in the config.');
        }
        print('To hide one for good, add it to exclude.\n');
    }
    result.warnings.print(print);
}

/**
 * @param {string | undefined} typed
 * @param {string[]} chosen IDs from --approve.
 */
function chooseAddress(typed, chosen) {
    if (!typed?.trim()) return undefined;
    if (new Set(chosen).size !== 1) {
        throw new UserError('An address needs exactly one page to go with it.', 'Give one Notion link and its address, and do other pages separately.');
    }
    const slug = tidySlug(typed);
    const problem = slugProblem(slug);
    if (problem) throw new UserError(`The address "${typed.trim()}" ${problem}`, 'Use something like /summer-camp.');
    return { page: chosen[0], slug };
}

/**
 * @param {import('../notion/pull.js').ApprovalRequest} request
 * @param {string[]} chosen IDs from --approve.
 * @param {import('./main.js').CommandContext} context
 * @returns {Promise<string[]>}
 */
async function approve({ first, pages, waiting }, chosen, { options: flags, print, env, stdin, stdout }) {
    if (flags.yes) return waiting.map((page) => page.id);
    const missing = chosen.find((id) => !pages.some((page) => page.id === id));
    if (missing) throw new UserError(`The page ${missing} from --approve is not under your home page.`, 'Check the link, or add the page to include in the config.');

    if (!stdin.isTTY) {
        if (!first || chosen.length) return chosen;
        if (env.GITHUB_ACTIONS) {
            throw new UserError(
                'Nobody has chosen which pages to publish yet.',
                'Run "npx blockbake pull" on your computer first, then commit content/ and blockbake.lock.json.',
            );
        }
        throw new UserError(
            `This would publish these pages for the first time:\n${tree(pages)}`,
            'Check the list, then run "npx blockbake pull --yes" to publish them all.',
        );
    }
    const prompt = openPrompt({ stdin, stdout });
    try {
        if (first && !chosen.length) {
            print(`\nThese pages will be public on your website:\n${tree(pages)}\n`);
            if (await prompt.yes('Publish all of them?')) return waiting.map((page) => page.id);
            throw new UserError('Nothing was downloaded.', 'Add the pages you want to keep private to exclude in the config, then run this again.');
        }
        const approved = new Set(chosen);
        for (const page of waiting) {
            // Pages under one that stays private stay private too, unless approved by name.
            const parentWaits = page.parent && waiting.some((other) => other.id === page.parent) && !approved.has(page.parent);
            if (approved.has(page.id) || parentWaits) continue;
            if (await prompt.yes(`New page "${page.title}". Publish it?`)) approved.add(page.id);
        }
        return [...approved];
    } finally {
        prompt.close();
    }
}

/**
 * Page titles, indented to show which page each one is under.
 * @param {import('../notion/walk.js').FoundPage[]} pages
 */
export function tree(pages) {
    /** @type {Map<string, number>} */
    const depths = new Map();
    return pages
        .map((page) => {
            const depth = page.parent ? (depths.get(page.parent) ?? 0) + 1 : 0;
            depths.set(page.id, depth);
            return `  ${'  '.repeat(depth)}- ${page.title}`;
        })
        .join('\n');
}
