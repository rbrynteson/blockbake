import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { test } from 'node:test';
import { run } from '../src/cli/main.js';
import { loadConfig } from '../src/config/load.js';
import { makeSite } from './fixtures/helpers.js';
import { IDS } from './fixtures/sample-site.js';

const ID = '1b'.repeat(16);

async function folder(t) {
    const dir = await mkdtemp(path.join(tmpdir(), 'blockbake-init-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const out = [];
    return {
        dir,
        out,
        read: (name) => readFile(path.join(dir, name), 'utf8'),
        init: (...args) => run(['init', ...args], {
            cwd: dir,
            stdin: Object.assign(Readable.from([]), { isTTY: false }),
            print: (line = '') => out.push(line),
            printError: (line) => out.push(line),
        }),
    };
}

/** Answers questions the way a person at a keyboard would. */
function keyboard(answers) {
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const stdout = new PassThrough();
    const questions = [];
    stdout.on('data', (data) => {
        const question = data.toString();
        questions.push(question);
        if (answers.length) stdin.write(`${answers.shift()}\n`);
    });
    return { stdin, stdout, questions };
}

test('init creates a working setup in an empty folder', async (t) => {
    const site = await folder(t);
    assert.equal(await site.init('--site', 'My New Site', '--name', "Sam's \\ Club", '--home', `https://app.notion.com/p/Home-${ID}`), 0);
    const dir = path.join(site.dir, 'My New Site');
    assert.deepEqual((await readdir(dir)).sort(), ['.env.example', '.github', '.gitignore', 'blockbake.config.mjs', 'package.json', 'wrangler.jsonc']);
    const config = await loadConfig(dir);
    assert.equal(config.siteName, "Sam's \\ Club");
    assert.equal(config.home, ID);
    assert.equal(config.seo.indexing, false);
    assert.match(await readFile(path.join(dir, 'wrangler.jsonc'), 'utf8'), /"name": "my-new-site"/);
    assert.match(await readFile(path.join(dir, '.gitignore'), 'utf8'), /^\.env$/m);
    assert.match(await readFile(path.join(dir, '.github', 'workflows', 'blockbake.yml'), 'utf8'), /cron:[\s\S]*wrangler deploy/);
    assert.match(site.out.join('\n'), /will be public, including drafts[\s\S]*it will be replaced/);
});

test('init adds to existing files without changing what is there', async (t) => {
    const site = await folder(t);
    await writeFile(path.join(site.dir, '.gitignore'), 'secret.txt\r\n/node_modules');
    await writeFile(path.join(site.dir, 'package.json'), '\uFEFF{\n    "name": "x",\n    "type": "commonjs",\n    "scripts": { "deploy": "my own" }\n}');
    await writeFile(path.join(site.dir, 'wrangler.jsonc'), 'mine');
    await site.init();
    assert.equal(await site.read('.gitignore'), 'secret.txt\r\n/node_modules\ndist/\n.blockbake/\n.wrangler/\n.env\n');
    const manifest = JSON.parse(await site.read('package.json'));
    assert.equal(manifest.scripts.deploy, 'my own');
    assert.equal(manifest.scripts.dev, 'blockbake dev');
    assert.ok(manifest.devDependencies.wrangler);
    assert.equal(await site.read('wrangler.jsonc'), 'mine');
    assert.match(site.out.join('\n'), /Kept your "deploy" script/);
    // The config loads even when npm marked the project as CommonJS.
    await assert.rejects(loadConfig(site.dir), /home: is missing/);

    const names = (await readdir(site.dir)).filter((name) => name !== '.github');
    const before = await Promise.all(names.map(site.read));
    await site.init('--name', 'Other');
    assert.deepEqual(await Promise.all(names.map(site.read)), before);
});

test('init stops before changing anything when package.json is broken', async (t) => {
    const site = await folder(t);
    await writeFile(path.join(site.dir, 'package.json'), '{ nope');
    assert.equal(await site.init(), 1);
    assert.deepEqual(await readdir(site.dir), ['package.json']);
});

test('init asks for the name and home page', async (t) => {
    const { dir } = await folder(t);
    const io = keyboard(['Garden', 'not a link', `https://app.notion.com/p/Home-${ID}`]);
    assert.equal(await run(['init'], { cwd: dir, ...io, print: () => {} }), 0);
    const config = await loadConfig(dir);
    assert.deepEqual([config.siteName, config.home], ['Garden', ID]);
});

test('pull asks before publishing, and once for each new page', async (t) => {
    const site = await makeSite(t);
    const pull = async (answers) => {
        const io = keyboard(answers);
        const out = [];
        const code = await run(['pull'], { cwd: site.dir, ...io, env: { NOTION_TOKEN: site.notion.token }, notionUrl: site.notion.url, print: (line = '') => out.push(line), printError: (line) => out.push(line) });
        return { code, out: out.join('\n'), questions: io.questions };
    };
    const no = await pull(['']);
    assert.equal(no.code, 1);
    assert.match(no.out, /will be public[\s\S]*Secret Budget Draft/);

    const [home] = site.notion.pages;
    const draft = home.blocks.find((block) => block.child_page?.title.startsWith('Secret'));
    home.blocks = home.blocks.filter((block) => block !== draft);
    assert.equal((await pull(['y'])).code, 0);

    home.blocks.push(draft);
    const held = await pull(['n']);
    assert.equal(held.code, 0);
    // The page under it is not asked about, because it stays private too.
    assert.equal(held.questions.filter((question) => question.includes('Publish it?')).length, 1);
    assert.match(held.out, /waiting for approval/);
    assert.equal((await pull(['y', 'y'])).code, 0);
    assert.ok(JSON.parse(await site.read('blockbake.lock.json')).pages[IDS.draftChild]);
});

test('draft titles stay out of GitHub logs', async (t) => {
    const site = await makeSite(t);
    const pull = async (...args) => {
        const out = [];
        const print = (line = '') => out.push(line);
        const code = await run(['pull', ...args], {
            cwd: site.dir, stdin: Object.assign(Readable.from([]), { isTTY: false }), notionUrl: site.notion.url,
            env: { NOTION_TOKEN: site.notion.token, GITHUB_ACTIONS: 'true' }, print, printError: print,
        });
        return { code, out: out.join('\n') };
    };
    const first = await pull();
    assert.equal(first.code, 1);
    assert.match(first.out, /on your computer first/);
    assert.doesNotMatch(first.out, /Secret/);

    const later = await pull('--approve', IDS.home);
    assert.equal(later.code, 0);
    assert.match(later.out, new RegExp(`::warning [^\n]*${IDS.draft}`));
    assert.doesNotMatch(later.out, /Secret/);
});

test('the token comes from .env, and a missing one is explained', async (t) => {
    const site = await makeSite(t);
    const pull = async () => {
        const errors = [];
        const code = await run(['pull', '--yes'], { cwd: site.dir, env: {}, notionUrl: site.notion.url, print: () => {}, printError: (line) => errors.push(line) });
        return { code, error: errors.join('\n') };
    };
    assert.match((await pull()).error, /no Notion token[\s\S]*\.env/);
    await site.write('.env', `NOTION_TOKEN="${site.notion.token}"\r\n`);
    assert.equal((await pull()).code, 0);
});

test('unknown commands, options and folders are explained', async (t) => {
    const site = await makeSite(t);
    assert.match((await site.run('publish')).error, /no "publish" command/);
    assert.match((await site.run('build', '--fast')).error, /--fast/);
    assert.match((await site.run('build', '--site', 'nope')).error, /no folder/);
    assert.match((await site.run('--version')).out, /^\d+\.\d+\.\d+$/);
});
