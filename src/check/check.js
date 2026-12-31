import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { readLock } from '../content/lock.js';
import { listFiles, readContent, withoutExcluded } from '../content/store.js';
import { OUTPUT_DIR } from '../site/build.js';
import { UserError } from '../util/errors.js';
import { dashedId } from '../util/ids.js';
import { SIGNED_URL } from '../util/links.js';

const TOKEN = /\b(?:ntn|secret)_[A-Za-z0-9]{20,}/;
const TEXT_FILE = /(\.(html|css|xml|txt|svg|js|json)|^_[a-z]+)$/;

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 20_000;

/**
 * Looks for anything that should stop dist/ from going online.
 * @param {string} siteDir
 * @param {import('../config/validate.js').LoadedConfig} config
 * @param {string} [token] The user's Notion token, to make sure it is not in the output.
 * @returns {Promise<{ problems: string[], pages: number, files: number }>}
 */
export async function checkSite(siteDir, config, token) {
    const dist = path.join(siteDir, OUTPUT_DIR);
    if (!existsSync(dist)) throw new UserError('There is no dist/ folder to check.', 'Run "npx blockbake build" first.');

    /** @type {string[]} */
    const problems = [];
    const saved = await readContent(siteDir);
    const pages = withoutExcluded(saved, config.exclude);
    const home = pages.find((page) => page.id === config.home);
    if (!pages.length) problems.push('No pages were downloaded from Notion.');
    else if (!home?.blocks.length) problems.push('The home page is empty.');

    const lock = await readLock(siteDir);
    /** @type {Map<string, string>} */
    const owners = new Map();
    const files = await listFiles(dist);
    const known = new Set(files);
    for (const page of pages) {
        const slug = lock.pages[page.id]?.slug;
        if (!slug) {
            problems.push(`"${page.title}" has no address yet. Run "npx blockbake build" again.`);
            continue;
        }
        const other = owners.get(slug.toLowerCase());
        if (other) problems.push(`"${page.title}" and "${other}" share the address ${slug}.`);
        owners.set(slug.toLowerCase(), page.title);
        if (!resolves(slug, known)) problems.push(`"${page.title}" is missing from dist/. Run "npx blockbake build" again.`);
    }

    const htmlPages = files.filter((file) => file.endsWith('.html') && file !== '404.html').length;
    if (htmlPages > pages.length) {
        problems.push(`dist/ has ${htmlPages} pages but the content has ${pages.length}. Run "npx blockbake build" again.`);
    }
    if (files.length > MAX_FILES) problems.push(`There are ${files.length} files. Cloudflare's free plan allows ${MAX_FILES}.`);

    const redirectText = known.has('_redirects') ? await readFile(path.join(dist, '_redirects'), 'utf8') : '';
    const redirected = new Set(redirectText.split('\n').map((line) => line.split(' ')[0]).filter(Boolean));
    const secret = token && token.length >= 10 ? token : null;

    for (const file of files) {
        const full = path.join(dist, file);
        if ((await stat(full)).size > MAX_FILE_BYTES) problems.push(`${file} is larger than 25 MB, which Cloudflare does not accept.`);
        if (!TEXT_FILE.test(file)) continue;
        const text = await readFile(full, 'utf8');
        if (TOKEN.test(text) || (secret && text.includes(secret))) problems.push(`${file} contains a Notion token.`);
        if (SIGNED_URL.test(text)) problems.push(`${file} contains a private, temporary Notion file link.`);
        for (const id of config.exclude) {
            if (text.includes(id) || text.includes(dashedId(id))) problems.push(`${file} mentions the excluded page ${id}.`);
        }
        if (!file.endsWith('.html')) continue;
        for (const target of new Set(localLinks(text, file))) {
            if (!resolves(target, known) && !redirected.has(encodeURI(target))) {
                problems.push(`${file} points at ${target}, which does not exist.`);
            }
        }
    }
    return { problems, pages: pages.length, files: files.length };
}

/**
 * Would the web server find something at this path?
 * @param {string} urlPath Decoded path, starting with /.
 * @param {Set<string>} files
 */
export function resolves(urlPath, files) {
    return findFile(urlPath, files) !== null;
}

/**
 * Follows Cloudflare's "auto-trailing-slash" rules closely enough for links and previews.
 * @param {string} urlPath
 * @param {Set<string>} files
 * @returns {string | null}
 */
export function findFile(urlPath, files) {
    const name = urlPath.replace(/^\/+|\/+$/g, '');
    const choices = name ? [name, `${name}.html`, `${name}/index.html`] : ['index.html'];
    return choices.find((choice) => files.has(choice)) ?? null;
}

/**
 * Paths on this site that a page links to or loads.
 * @param {string} html
 * @param {string} file
 */
function* localLinks(html, file) {
    const base = `https://site.invalid/${file}`;
    const visible = html.replace(/<!--[\s\S]*?-->/g, '');
    for (const [, , double, single] of visible.matchAll(/<[a-z][^>]*?\s(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
        const value = (double ?? single).replaceAll('&amp;', '&').replaceAll('&#39;', "'");
        if (value.startsWith('#')) continue;
        const url = URL.canParse(value, base) ? new URL(value, base) : null;
        if (url?.host !== 'site.invalid') continue;
        try {
            yield decodeURI(url.pathname);
        } catch {
            yield url.pathname;
        }
    }
}
