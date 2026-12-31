import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CONFIG_FILE } from '../config/load.js';
import { slugFromTitle } from '../content/slugs.js';
import { UserError } from '../util/errors.js';
import { readText, writeFileSafely } from '../util/files.js';
import { parseNotionId } from '../util/ids.js';
import { openPrompt } from './ask.js';

export const options = {
    name: { type: 'string' },
    home: { type: 'string' },
};
export const usage = [
    ['--name <text>', 'Name of the site'],
    ['--home <link>', 'Notion link to the home page'],
];

const IGNORED = ['node_modules/', 'dist/', '.blockbake/', '.wrangler/', '.env'];
const SCRIPTS = {
    pull: 'blockbake pull',
    dev: 'blockbake dev',
    deploy: 'blockbake pull && blockbake build && blockbake check && wrangler deploy',
};
const WRANGLER = '^4.177.0';

/** @param {import('./main.js').CommandContext} context */
export default async function init({ siteDir, options: flags, print, stdin, stdout }) {
    if (flags.home && !parseNotionId(flags.home)) throw badLink(flags.home);
    const packageFile = path.join(siteDir, 'package.json');
    const packageText = await readText(packageFile);
    const manifest = packageText === null ? { private: true } : parsePackage(packageText);

    let name = flags.name?.trim() ?? '';
    let home = flags.home ?? '';
    const hasConfig = (await readText(path.join(siteDir, CONFIG_FILE))) !== null;
    if (stdin.isTTY && !hasConfig && (!name || !home)) {
        const prompt = openPrompt({ stdin, stdout });
        try {
            name ||= await prompt.text('What is the site called?');
            while (!home) {
                home = await prompt.text('Notion link to the home page (Enter to add it later):');
                if (!home) break;
                if (!parseNotionId(home)) {
                    print(`${badLink(home).message} Copy it from Share, then Copy link, in Notion.`);
                    home = '';
                }
            }
        } finally {
            prompt.close();
        }
    }

    await mkdir(siteDir, { recursive: true });
    const worker = slugFromTitle(path.basename(siteDir), '').slice(1, 55).replace(/-+$/, '') || 'my-site';
    // Ignore .env before anything else, so the token cannot be committed by accident.
    await mergeGitignore(siteDir, print);

    const config = (await template('config.mjs'))
        .replace('__SITE_NAME__', () => quote(name || 'My Site'))
        .replace('__HOME__', () => quote(home ? /** @type {string} */ (parseNotionId(home)) : 'YOUR_HOME_PAGE_ID'));
    await create(siteDir, CONFIG_FILE, config, print);
    await create(siteDir, '.env.example', await template('env.example'), print);
    await create(siteDir, 'wrangler.jsonc', wranglerConfig(worker), print);
    await create(siteDir, '.github/workflows/blockbake.yml', await template('workflow.yml'), print);
    await mergePackage(packageFile, packageText, manifest, print);

    print(`
Every page under your Notion home page will be public, including drafts.
Move private pages somewhere else, or list them under exclude in ${CONFIG_FILE}.

Next steps:
  1. Create a Notion token that can only read:
     - Open https://app.notion.com/developers/connections as a workspace owner.
     - Check that the sidebar shows the workspace that holds your pages.
     - On the "Developer connections" tab, select "New connection" and name it.
     - Under "Authentication method", choose "API token". Then "Create connection".
     - On its "Configuration" tab, keep "Read content" and turn the rest off.
  2. On its "Content access" tab, select "Edit access" and pick your home page.
     Pages under it are included.
  3. Copy .env.example to .env. Paste the "API token" from the "Configuration"
     tab after NOTION_TOKEN=
  4. Run "npm install", then "npx blockbake pull", then "npx blockbake dev".
  5. To put it online, add a domain and turn on nightly updates, follow the guide:
     https://github.com/rbrynteson/blockbake#readme

The site will be published to Cloudflare as "${worker}". If your account already
has a Worker with that name, change it in wrangler.jsonc, or it will be replaced.`);
}

/** @param {string} value */
function badLink(value) {
    return new UserError(`"${value}" is not a Notion link or page ID.`, 'In Notion, open the page, choose Share, then Copy link.');
}

/** @param {string} text */
function parsePackage(text) {
    try {
        return JSON.parse(text);
    } catch {
        throw new UserError('package.json is not valid JSON, so nothing was changed.', 'Fix it first, then run this again.');
    }
}

/** @param {string} name */
function template(name) {
    return readFile(new URL(`../../templates/${name}`, import.meta.url), 'utf8');
}

/** @param {string} text */
function quote(text) {
    return `'${text.replace(/[\\']/g, '\\$&').replace(/\s+/g, ' ')}'`;
}

/**
 * Creates a file, but never replaces one.
 * @param {string} siteDir
 * @param {string} name
 * @param {string} text
 * @param {(line: string) => void} print
 */
async function create(siteDir, name, text, print) {
    const file = path.join(siteDir, name);
    await mkdir(path.dirname(file), { recursive: true });
    try {
        await writeFile(file, text, { flag: 'wx' });
        print(`Created ${name}`);
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        print(`Kept your ${name}`);
    }
}

/**
 * @param {string} siteDir
 * @param {(line: string) => void} print
 */
async function mergeGitignore(siteDir, print) {
    const file = path.join(siteDir, '.gitignore');
    const text = await readText(file);
    const existing = new Set((text ?? '').split(/\r?\n/).map((line) => line.trim().replace(/^\/|\/$/g, '')));
    const missing = IGNORED.filter((line) => !existing.has(line.replace(/\/$/, '')));
    if (!missing.length) return;
    const start = text ? `${text.replace(/\s*$/, '')}\n` : '';
    await writeFileSafely(file, `${start}${missing.join('\n')}\n`);
    print(text === null ? 'Created .gitignore' : `Added ${missing.join(', ')} to .gitignore`);
}

/**
 * Adds what is missing and leaves everything else alone.
 * @param {string} file
 * @param {string | null} text
 * @param {any} manifest
 * @param {(line: string) => void} print
 */
async function mergePackage(file, text, manifest, print) {
    const added = [];
    for (const [name, command] of Object.entries(SCRIPTS)) {
        if (manifest.scripts?.[name] === command) continue;
        if (manifest.scripts?.[name]) {
            print(`Kept your "${name}" script. Blockbake's version is: ${command}`);
            continue;
        }
        manifest.scripts = { ...manifest.scripts, [name]: command };
        added.push(`the "${name}" script`);
    }
    if (!manifest.dependencies?.wrangler && !manifest.devDependencies?.wrangler) {
        manifest.devDependencies = { ...manifest.devDependencies, wrangler: WRANGLER };
        added.push('wrangler');
    }
    if (!added.length) return;
    const indent = text?.match(/^[ \t]+(?=")/m)?.[0] ?? '  ';
    await writeFileSafely(file, `${JSON.stringify(manifest, null, indent)}\n`);
    print(`${text === null ? 'Created package.json with' : 'Added to package.json:'} ${added.join(', ')}`);
}

/** @param {string} name */
function wranglerConfig(name) {
    return `{
    // The name of the Worker in your Cloudflare account, and part of its test address.
    "name": "${name}",
    "compatibility_date": "${new Date().toISOString().slice(0, 10)}",
    "assets": {
        "directory": "./dist",
        "html_handling": "auto-trailing-slash",
        "not_found_handling": "404-page"
    }
}
`;
}
