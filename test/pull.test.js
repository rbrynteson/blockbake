import assert from 'node:assert/strict';
import { readdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { pdf, png } from './fixtures/images.js';
import { makeSite } from './fixtures/helpers.js';
import { block, childPage, dashed, hosted, image, p, page } from './fixtures/notion.js';
import { IDS, samplePages } from './fixtures/sample-site.js';

const everything = async (site) => ({ content: await site.snapshot('content'), lock: await site.read('blockbake.lock.json').catch(() => null) });
const titles = async (site) => {
    const { pages } = JSON.parse(await site.read('content/site.json'));
    return Promise.all(pages.map(async (id) => JSON.parse(await site.read(`content/pages/${id}.json`)).title));
};
const small = (blocks) => [page(IDS.home, 'Home', blocks)];

test('two pulls with no edits give identical files', async (t) => {
    const site = await makeSite(t);
    assert.equal((await site.run('pull', '--yes')).code, 0);
    const first = await everything(site);
    assert.equal(Object.keys(first.content).filter((name) => name.startsWith('media/')).length, 3);
    assert.equal((await site.run('pull')).code, 0);
    assert.deepEqual(await everything(site), first);
    const text = Object.entries(first.content).filter(([name]) => name.endsWith('.json')).map(([, data]) => Buffer.from(data, 'base64').toString()).join('');
    assert.doesNotMatch(text, /Amz|expiry|person-id|request-|created_/);
    assert.deepEqual(await readdir(path.join(site.dir, '.blockbake')), []);
});

test('pages come out in Notion order whatever order requests finish in', async (t) => {
    const site = await makeSite(t);
    await site.run('pull', '--yes');
    assert.deepEqual(await titles(site), ['Maple Street Garden', 'Plots & Fees', 'Garden Calendar', 'Questions', 'Volunteer', 'Secret Budget Draft', 'Secret Numbers']);
});

test('the first pull lists the pages and needs a clear yes', async (t) => {
    const site = await makeSite(t);
    const { code, error } = await site.run('pull');
    assert.equal(code, 1);
    assert.match(error, /- Maple Street Garden\n    - Plots & Fees\n[\s\S]*- Secret Budget Draft\n      - Secret Numbers[\s\S]*pull --yes/);
    assert.deepEqual(await everything(site), { content: {}, lock: null });
});

test('new pages wait for approval, and their titles are not saved', async (t) => {
    const pages = samplePages();
    const home = pages[0];
    const draftLink = home.blocks.find((block) => block.child_page?.title.startsWith('Secret'));
    home.blocks = home.blocks.filter((block) => block !== draftLink);
    const site = await makeSite(t, { pages });
    await site.run('pull', '--yes');
    const before = await everything(site);

    home.blocks.push(draftLink);
    const held = await site.run('pull');
    assert.equal(held.code, 0);
    assert.match(held.out, /waiting for approval:\n  Secret Budget Draft/);
    assert.deepEqual(await everything(site), before);

    // Approving one page does not approve the pages under it.
    assert.equal((await site.run('pull', '--approve', `https://app.notion.com/p/Secret-${IDS.draft}`)).code, 0);
    assert.ok((await titles(site)).includes('Secret Budget Draft'));
    assert.ok(!(await titles(site)).includes('Secret Numbers'));
    assert.doesNotMatch(JSON.stringify(Object.values((await site.snapshot('content'))).map((data) => Buffer.from(data, 'base64').toString())), /Secret Numbers/);
    // An approved page stays approved.
    await site.run('pull');
    assert.ok((await titles(site)).includes('Secret Budget Draft'));
});

test('a page can be given an address when it is approved, or later', async (t) => {
    const site = await makeSite(t, { config: { exclude: [IDS.draft] } });
    await site.run('pull', '--yes');
    await site.configure({});
    const lock = async () => JSON.parse(await site.read('blockbake.lock.json'));
    const before = await everything(site);
    const taken = (await lock()).pages[IDS.volunteer].slug;
    const refused = [
        [['--address', '/budget'], /exactly one page/],
        [['--approve', IDS.draft, '--approve', IDS.volunteer, '--address', '/budget'], /exactly one page/],
        [['--approve', IDS.draft, '--address', 'https://example.com/budget'], /letters, numbers and single dashes/],
        [['--approve', IDS.draft, '--address', '/media/x'], /reserved/],
        [['--approve', IDS.draft, '--address', taken.toUpperCase()], /already uses/],
        [['--approve', IDS.home, '--address', '/start'], /home page is always/],
        [['--approve', '9'.repeat(32), '--address', '/budget'], /not under your home page/],
    ];
    for (const [flags, message] of refused) {
        const { code, error } = await site.run('pull', ...flags);
        assert.equal(code, 1, flags.join(' '));
        assert.match(error, message);
        assert.deepEqual(await everything(site), before);
    }

    // The slash is optional, and an empty box on GitHub means no address.
    assert.equal((await site.run('pull', '--approve', IDS.draft, '--address= budget/ ')).code, 0);
    assert.equal((await lock()).pages[IDS.draft].slug, '/budget');
    assert.equal((await site.run('pull', '--address=')).code, 0);
    assert.equal((await lock()).pages[IDS.draft].slug, '/budget');

    // A page that is already online can move. Its old address redirects.
    assert.equal((await site.run('pull', '--approve', IDS.draft, '--address', '/money')).code, 0);
    assert.equal((await lock()).pages[IDS.draft].slug, '/money');
    assert.equal((await lock()).redirects['/budget'], IDS.draft);

    await site.configure({ slugs: { '/finances': IDS.draft }, redirects: { '/old': '/money' } });
    assert.match((await site.run('pull', '--approve', IDS.draft, '--address', '/cash')).error, /already gives this page the address \/finances/);
    assert.match((await site.run('pull', '--approve', IDS.volunteer, '--address', '/old')).error, /listed under redirects/);
});

test('newPages: publish skips approval', async (t) => {
    const site = await makeSite(t, { config: { newPages: 'publish' } });
    assert.equal((await site.run('pull')).code, 0);
    assert.equal((await titles(site)).length, 7);
});

test('excluded pages are never requested or saved, nor is anything under them', async (t) => {
    const site = await makeSite(t, { config: { exclude: [IDS.draft] } });
    await site.run('pull', '--yes');
    assert.doesNotMatch(site.notion.requests.join('\n'), new RegExp(`${IDS.draft}|${dashed(IDS.draft)}`));
    const all = Object.entries(await site.snapshot('content')).map(([name, data]) => name + Buffer.from(data, 'base64')).join('');
    assert.doesNotMatch(all, /Secret/);
});

test('include publishes a page from elsewhere', async (t) => {
    const other = '9'.repeat(32);
    const site = await makeSite(t, { config: { include: [other], exclude: [IDS.draft] }, pages: [...samplePages(), page(other, 'Elsewhere', [p('Hi')])] });
    await site.run('pull', '--yes');
    assert.ok((await titles(site)).includes('Elsewhere'));
});

test('a failed sync leaves the last good copy alone', async (t) => {
    const site = await makeSite(t);
    await site.run('pull', '--yes');
    const before = await everything(site);
    site.notion.pages[1].blocks.push(p('An edit that should not arrive'));

    const failures = {
        'bad token': [() => 401, /did not accept the token/],
        'no permission': [() => 403, /Read content/],
        'page fails halfway': [(url) => url.includes(IDS.volunteer) && url.endsWith('children') && 400, /rejected the request/],
        'image fails': [(url) => url.startsWith('/files/garden') && 404, /garden\.png on "Maple Street Garden"/],
    };
    for (const [name, [fail, message]] of Object.entries(failures)) {
        site.notion.fail = fail;
        const { code, error } = await site.run('pull');
        assert.equal(code, 1, name);
        assert.match(error, message, name);
        assert.doesNotMatch(error, /ntn_/, name);
        assert.deepEqual(await everything(site), before, name);
        assert.deepEqual(await readdir(path.join(site.dir, '.blockbake')), [], name);
    }
});

test('a home page that was not shared gets a helpful message', async (t) => {
    const site = await makeSite(t, { pages: [] });
    const { error } = await site.run('pull', '--yes');
    assert.match(error, /could not find the home page/);
    assert.match(error, /Connections/);
});

test('an empty or trashed home page changes nothing', async (t) => {
    const site = await makeSite(t);
    await site.run('pull', '--yes');
    const before = await everything(site);
    const [home] = site.notion.pages;
    const { blocks } = home;
    home.blocks = [];
    assert.match((await site.run('pull')).error, /home page in Notion is empty/);
    Object.assign(home, { blocks, in_trash: true });
    assert.match((await site.run('pull')).error, /trash/);
    assert.deepEqual(await everything(site), before);
});

test('a sudden page drop stops the pull unless allowed', async (t) => {
    const site = await makeSite(t);
    await site.run('pull', '--yes');
    const before = await everything(site);
    const [home] = site.notion.pages;
    home.blocks = home.blocks.filter((block) => !/Secret|Questions/.test(block.child_page?.title));
    const { code, error } = await site.run('pull');
    assert.equal(code, 1);
    assert.match(error, /from 7 pages to 3[\s\S]*- Volunteer/);
    assert.deepEqual(await everything(site), before);
    assert.equal((await site.run('pull', '--allow-page-drop')).code, 0);
    assert.equal((await titles(site)).length, 3);
    assert.equal(Object.keys(JSON.parse(await site.read('blockbake.lock.json')).pages).length, 3);
});

test('a subpage that is trashed or not shared is left out', async (t) => {
    const site = await makeSite(t);
    const pages = site.notion.pages;
    pages.find((item) => item.id === dashed(IDS.calendar)).in_trash = true;
    site.notion.pages = pages.filter((item) => item.id !== dashed(IDS.volunteer));
    const { code, out } = await site.run('pull', '--yes');
    assert.equal(code, 0);
    assert.match(out, /"Volunteer" is not shared/);
    assert.equal((await titles(site)).length, 5);
});

test('duplicate images are stored once, under a name based on their content', async (t) => {
    const files = { 'a.png': png(4, 4), 'b.png': png(4, 4) };
    const site = await makeSite(t, { pages: small([image('a.png', 'A'), image('b.png', 'B')]), files });
    await site.run('pull', '--yes');
    assert.equal(Object.keys(await site.snapshot('content/media')).length, 1);
});

test('problem images: too large, wrong type, expired link', async (t) => {
    const site = await makeSite(t, { pages: small([image('big.png', 'Big')]), files: { 'big.png': Buffer.alloc(26 * 1024 * 1024) } });
    assert.match((await site.run('pull', '--yes')).error, /big\.png on "Home": The file is larger than 25 MB/);

    site.notion.pages = small([image('photo.heic', 'Phone photo'), p('x')]);
    site.notion.files = { 'photo.heic': Buffer.from('....ftypheic....') };
    assert.equal((await site.run('pull', '--yes')).code, 0);
    assert.match((await site.run('build')).out, /photo\.heic is not an image that browsers can show/);

    site.notion.files = { 'ok.png': png(3, 3) };
    site.notion.pages = small([image('ok.png', 'OK')]);
    site.notion.fail = (url, count) => url.startsWith('/files/') && count === 1 && 403;
    assert.equal((await site.run('pull')).code, 0);
    assert.equal(Object.keys(await site.snapshot('content/media')).length, 1);
});

const attachment = (file, name, type = 'file') => block(type, { ...hosted(file), name, caption: [] });

test('files keep a readable name, and never a temporary link', async (t) => {
    const site = await makeSite(t, {
        pages: small([attachment('a.pdf', '2025 Fall: Général #1.PDF'), attachment('a.pdf', 'con.pdf', 'pdf'), attachment('b', 'no extension')]),
        files: { 'a.pdf': pdf('Minutes'), b: Buffer.from('plain') },
    });
    assert.equal((await site.run('pull', '--yes')).code, 0);
    assert.equal(Object.keys(await site.snapshot('content/media')).length, 2);
    assert.equal((await site.run('build')).code, 0);
    assert.equal((await site.run('check')).code, 0);
    const files = Object.entries(await site.snapshot('dist')).filter(([name]) => name.startsWith('files/'));
    assert.deepEqual(files.map(([name]) => name.split('/')[2]).sort(), ['2025-Fall-Général-1.pdf', 'file-con.pdf', 'no-extension']);
    assert.equal(files.find(([name]) => name.endsWith('con.pdf'))?.[1], pdf('Minutes').toString('base64'));
    const html = await site.read('dist/index.html');
    assert.match(html, /<a href="\/files\/[0-9a-f]{20}\/2025-Fall-G%C3%A9n%C3%A9ral-1\.pdf"><span>2025 Fall: Général #1\.PDF<\/span><small>PDF, 1 KB<\/small>/);
    assert.doesNotMatch(html, /X-Amz/);
});

test('problem files: too large, missing, able to run code, expired link', async (t) => {
    const site = await makeSite(t, { pages: small([attachment('big.zip', 'Big.zip')]), files: { 'big.zip': Buffer.alloc(26 * 1024 * 1024) } });
    assert.match((await site.run('pull', '--yes')).error, /Big\.zip on "Home": The file is larger than 25 MB/);
    site.notion.pages = small([attachment('gone.pdf', 'Gone.pdf')]);
    assert.match((await site.run('pull', '--yes')).error, /Could not download Gone\.pdf on "Home"/);
    assert.deepEqual(await site.snapshot('content'), {});

    site.notion.pages = small([attachment('x.html', 'Page.HTML'), p('x')]);
    assert.equal((await site.run('pull', '--yes')).code, 0);
    assert.match((await site.run('build')).out, /Page\.HTML is a type of file that could run code/);

    site.notion.files = { 'ok.pdf': pdf('OK') };
    site.notion.pages = small([attachment('ok.pdf', 'OK.pdf')]);
    site.notion.fail = (url, count) => url.startsWith('/files/') && count === 1 && 403;
    assert.equal((await site.run('pull')).code, 0);
    assert.equal(Object.keys(await site.snapshot('content/media')).length, 1);
});

test('an interrupted swap is repaired on the next run', async (t) => {
    const site = await makeSite(t);
    await site.run('pull', '--yes');
    // The state left behind if the computer stops between the two renames.
    await rename(path.join(site.dir, 'content'), path.join(site.dir, '.blockbake', 'content-previous'));
    assert.equal((await site.run('build')).code, 0);
});

test('pages lists addresses and changes nothing', async (t) => {
    const site = await makeSite(t, { config: { slugs: { '/calendar': IDS.calendar }, exclude: [IDS.draft] } });
    const { code, out } = await site.run('pages');
    assert.equal(code, 0);
    assert.match(out, /^\/ +Maple Street Garden$/m);
    assert.match(out, /^\/calendar +Garden Calendar$/m);
    assert.match(out, /^\/plots-and-fees +Plots & Fees {2}\(new, needs approval\)$/m);
    assert.doesNotMatch(out, /Secret/);
    assert.deepEqual(await everything(site), { content: {}, lock: null });
});

test('a page that contains a link to itself or its parent does not loop', async (t) => {
    const site = await makeSite(t, { pages: small([p('x'), childPage(IDS.home, 'Home')]) });
    assert.equal((await site.run('pull', '--yes')).code, 0);
    assert.deepEqual(await titles(site), ['Home']);
});
