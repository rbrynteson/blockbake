import assert from 'node:assert/strict';
import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { run } from '../src/cli/main.js';
import { redirects } from '../src/site/extras.js';
import { makeSite } from './fixtures/helpers.js';
import { png } from './fixtures/images.js';
import { childPage, dashed, p, page, text } from './fixtures/notion.js';
import { IDS } from './fixtures/sample-site.js';

const LIVE = { domain: 'garden.example', seo: { indexing: true }, exclude: [IDS.draft] };

async function built(t, config = {}) {
    const site = await makeSite(t, { config: { exclude: [IDS.draft], ...config } });
    assert.equal((await site.run('pull', '--yes')).code, 0);
    const result = await site.run('build');
    assert.equal(result.code, 0, result.error);
    return { site, result };
}

test('builds one small page per Notion page, with no scripts', async (t) => {
    const { site, result } = await built(t);
    const files = Object.keys(await site.snapshot('dist'));
    assert.deepEqual(files.filter((file) => file.endsWith('.html')), ['404.html', 'garden-calendar.html', 'index.html', 'plots-and-fees.html', 'questions.html', 'volunteer.html']);
    assert.equal(files.filter((file) => file.endsWith('.css')).length, 1);
    for (const file of files.filter((name) => name.endsWith('.html'))) {
        const html = await site.read(`dist/${file}`);
        assert.doesNotMatch(html, /<script|\son\w+=|undefined|\[object/);
        assert.equal(html.match(/<h1/g)?.length, 1);
    }
    assert.ok(Number(result.out.match(/([\d.]+) KB/)?.[1]) < 50);
    assert.equal((await site.run('check')).code, 0);
});

test('test sites stay out of search engines', async (t) => {
    const { site } = await built(t);
    const html = await site.read('dist/index.html');
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.doesNotMatch(html, /canonical/);
    assert.match(await site.read('dist/_headers'), /\/\*\n(  .*\n)*  X-Robots-Tag: noindex/);
    assert.equal(await site.read('dist/robots.txt'), 'User-agent: *\nAllow: /\n');
    await assert.rejects(site.read('dist/sitemap.xml'));
});

test('live sites get search engine details', async (t) => {
    const { site } = await built(t, { ...LIVE, seo: { indexing: true, description: 'Grow food "together"', pages: { [IDS.plots]: { title: 'Prices' } } } });
    const html = await site.read('dist/index.html');
    assert.doesNotMatch(html, /noindex/);
    assert.match(html, /<link rel="canonical" href="https:\/\/garden\.example\/">/);
    assert.match(html, /<meta name="description" content="Grow food &quot;together&quot;">/);
    assert.match(html, /<meta property="og:image" content="https:\/\/garden\.example\/media\/[0-9a-f]+\.png">/);
    assert.match(await site.read('dist/plots-and-fees.html'), /<title>Prices · Maple Street Garden<\/title>/);
    assert.match(await site.read('dist/404.html'), /noindex/);
    const map = await site.read('dist/sitemap.xml');
    assert.equal(map.match(/<url>/g)?.length, 5);
    assert.match(map, /<loc>https:\/\/garden\.example\/plots-and-fees<\/loc><lastmod>2026-09-01<\/lastmod>/);
    assert.match(await site.read('dist/_headers'), /workers\.dev\/\*\n  X-Robots-Tag: noindex/);
});

test('old addresses redirect: config, moved pages and Notion links', async (t) => {
    const { site } = await built(t, { redirects: { '/old': '/questions' } });
    await site.configure({ exclude: [IDS.draft], redirects: { '/old': '/questions' }, slugs: { '/calendar': IDS.calendar } });
    await site.run('build');
    const rules = (await site.read('dist/_redirects')).split('\n');
    for (const rule of [
        '/old /questions 301',
        '/garden-calendar /calendar 301',
        `/${IDS.calendar} /calendar 301`,
        `/*-${IDS.calendar} /calendar 301`,
    ]) {
        assert.ok(rules.includes(rule), rule);
    }
    assert.match(await site.read('dist/index.html'), /href="\/calendar"/);
    assert.equal((await site.run('check')).code, 0);
    await site.configure({ redirects: { '/questions': '/' } });
    assert.match((await site.run('build')).error, /a page already lives there/);
});

test('large sites stay within the wildcard limit', () => {
    const pages = Array.from({ length: 130 }, (_, n) => ({ id: n.toString(16).padStart(32, '0'), title: `Page ${n}`, path: `/page-${n}` }));
    const lines = redirects({ configured: {}, lock: { version: 1, pages: {}, redirects: {} }, pages }).text.trim().split('\n');
    assert.equal(lines.filter((line) => line.startsWith('/*')).length, 100);
    assert.ok(lines.findIndex((line) => line.startsWith('/*')) === 160);
    assert.ok(lines.includes(`/Page-120-${pages[120].id} /page-120 301`));
});

test('theme files are used as written', async (t) => {
    const { site } = await built(t);
    await site.write('header.html', '<nav><a href="/">Home</a></nav>');
    await site.write('footer.html', '<footer>Bye</footer>');
    await site.write('custom.css', 'h1 { color: rebeccapurple }');
    await site.write('icon.png', 'x');
    await site.configure({ exclude: [IDS.draft], theme: { header: './header.html', footer: './footer.html', css: './custom.css', favicon: './icon.png' } });
    await site.run('build');
    const html = await site.read('dist/index.html');
    assert.match(html, /<nav><a href="\/">Home<\/a><\/nav>/);
    assert.match(html, /<footer>Bye<\/footer>/);
    assert.match(html, /rel="icon" href="\/favicon\.png"/);
    const css = await site.read(`dist${html.match(/\/assets\/[^"]+\.css/)?.[0]}`);
    assert.match(css, /rebeccapurple/);
});

test('a menu and social links appear on every page', async (t) => {
    const menu = {
        'Plots & Fees': '/Plots-And-Fees/',
        Help: `https://app.notion.com/p/Volunteer-${IDS.volunteer}`,
        Old: '/old#top',
        Ours: 'https://www.garden.example/questions',
        Else: `https://other.example/${'d'.repeat(32)}`,
        Gone: '/gone',
        Secret: IDS.draft,
    };
    const social = { text: 'Say hi & <wave>', email: 'hi@garden.example', youtube: 'https://youtube.com/@garden', instagram: 'https://www.instagram.com/garden/?a=1&b=2' };
    const { site, result } = await built(t, { ...LIVE, menu, social, redirects: { '/old': '/volunteer' } });
    const header = (html) => html.match(/<header.*<\/header>/)?.[0] ?? '';
    const home = await site.read('dist/index.html');
    assert.deepEqual([...header(home).matchAll(/href="([^"]*)"/g)].map((match) => match[1]), [
        '/', '/plots-and-fees', '/volunteer', '/old#top', '/questions', `https://other.example/${'d'.repeat(32)}`,
    ]);
    assert.match(header(home), />Plots &amp; Fees</);
    assert.doesNotMatch(header(home), /aria-current/);
    assert.match(result.out, /link "Gone" was left out/);
    assert.match(result.out, /link "Secret" was left out/);

    const plots = await site.read('dist/plots-and-fees.html');
    assert.equal(plots.match(/aria-current="page"/g)?.length, 1);
    assert.match(plots, /<a href="\/plots-and-fees" aria-current="page">/);
    for (const html of [home, plots, await site.read('dist/404.html')]) {
        assert.match(html, /<footer.*<p>Say hi &amp; &lt;wave&gt;<\/p>.*href="mailto:hi@garden\.example" aria-label="Email".*youtube.*href="https:\/\/www\.instagram\.com\/garden\/\?a=1&amp;b=2" aria-label="Instagram"/);
        assert.doesNotMatch(html, /<script|<h1[^]*<h1/);
    }
    assert.equal((await site.run('check')).code, 0);
});

test('without a menu or social links, pages stay as they were', async (t) => {
    const { site } = await built(t);
    assert.doesNotMatch(await site.read('dist/index.html'), /<header|<footer|<nav/);
    assert.match(await site.read('dist/volunteer.html'), /<header class="site-header"><a class="site-name" href="\/">Maple Street Garden<\/a><\/header>/);
});

test('theme files replace the menu and social links', async (t) => {
    const { site } = await built(t);
    await site.write('header.html', '<p>Top</p>');
    await site.write('footer.html', '<p>Bottom</p>');
    await site.configure({ exclude: [IDS.draft], menu: { Help: '/volunteer' }, social: { x: 'https://x.com/garden' }, theme: { header: './header.html', footer: './footer.html' } });
    const { out } = await site.run('build');
    assert.match(out, /"menu" is not shown, because theme\.header/);
    assert.match(out, /"social" is not shown, because theme\.footer/);
    assert.doesNotMatch(await site.read('dist/index.html'), /<nav|site-footer/);
});

test('pages can have an author and a share image', async (t) => {
    const { site } = await built(t, LIVE);
    await site.write('share.png', png(40, 20));
    await site.write('notes.txt', 'not an image');
    const seo = (values) => site.configure({ ...LIVE, seo: { indexing: true, author: 'Ann "A" Lee', image: './share.png', ...values } });
    const tags = async (name) => {
        const html = await site.read(`dist/${name}.html`);
        return [html.match(/name="author" content="([^"]*)"/)?.[1], html.match(/og:image" content="([^"]*)"/)?.[1]];
    };
    await seo({ pages: { [IDS.plots]: { author: 'Bo', image: 'https://img.example/a.png' }, [IDS.home]: { image: 'share.png' } } });
    assert.equal((await site.run('build')).code, 0);
    const shared = /^https:\/\/garden\.example(\/media\/share-[0-9a-f]{16}\.png)$/;
    assert.deepEqual(await tags('plots-and-fees'), ['Bo', 'https://img.example/a.png']);
    const [author, image] = await tags('index');
    assert.equal(author, 'Ann &quot;A&quot; Lee');
    assert.match(image, shared);
    assert.equal((await tags('volunteer'))[1], image);
    assert.ok(Object.keys(await site.snapshot('dist')).includes(image.match(shared)[1].slice(1)));
    assert.equal((await site.run('check')).code, 0);

    // The site's image does not replace one the page already has.
    await seo({});
    await site.run('build');
    assert.doesNotMatch((await tags('index'))[1], /share-/);

    await seo({ image: './notes.txt' });
    assert.match((await site.run('build')).error, /notes\.txt can't be used as a share image/);
});

test('a byline is not used as the description when there is real text', async (t) => {
    const post = (id, title, ...lines) => page(id, title, lines.map((line) => p(line)));
    const [HOME, LONG, SHORT] = ['1', '2', '3'].map((digit) => digit.repeat(32));
    const intro = 'We planted forty tomato seedlings this spring, and every one of them survived.';
    const pages = [
        page(HOME, 'Home', [p('Welcome to the garden blog.'), childPage(LONG, 'Long'), childPage(SHORT, 'Short')]),
        post(LONG, 'Long', 'Ann Lee, September 15th, 2026', 'Hi!', intro),
        post(SHORT, 'Short', 'Hi!', 'Ann Lee, September 15th, 2026'),
    ];
    const site = await makeSite(t, { config: { home: HOME }, pages });
    assert.equal((await site.run('pull', '--yes')).code, 0);
    assert.equal((await site.run('build')).code, 0);
    const description = async (name) => (await site.read(`dist/${name}.html`)).match(/name="description" content="([^"]*)"/)?.[1];
    assert.equal(await description('long'), intro);
    assert.equal(await description('short'), 'Ann Lee, September 15th, 2026');
});

test('code for the head is added as written', async (t) => {
    const { site } = await built(t);
    await site.write('head.html', '<meta name="verify" content="$& 1">\n');
    await site.configure({ exclude: [IDS.draft], theme: { head: './head.html' } });
    await site.run('build');
    for (const page of ['index', 'volunteer', '404']) assert.match(await site.read(`dist/${page}.html`), /<meta name="verify" content="\$& 1">\n<\/head>/);
});

test('Google Analytics only runs on the real domain', async (t) => {
    const { site } = await built(t, { ...LIVE, analytics: { google: 'G-ABC1234567' } });
    const code = (await site.read('dist/volunteer.html')).match(/<script>([^]*?)<\/script>/)?.[1] ?? '';
    const visit = (hostname) => {
        const added = [];
        const window = { location: { hostname }, document: { createElement: () => ({}), head: { append: (item) => added.push(item) } } };
        window.window = window;
        runInNewContext(code, window);
        return { added, sent: (window.dataLayer ?? []).map((item) => [...item].slice(0, 2).map(String)) };
    };
    for (const host of ['garden.example', 'www.garden.example']) {
        const { added, sent } = visit(host);
        assert.equal(added.length, 1);
        assert.equal(added[0].src, 'https://www.googletagmanager.com/gtag/js?id=G-ABC1234567');
        assert.equal(sent[0][0], 'js');
        assert.deepEqual(sent[1], ['config', 'G-ABC1234567']);
    }
    for (const host of ['localhost', 'garden.someone.workers.dev', 'notgarden.example']) assert.deepEqual(visit(host), { added: [], sent: [] });
    assert.equal((await site.run('check')).code, 0);

    await site.configure({ exclude: [IDS.draft], analytics: { google: 'G-ABC1234567' } });
    assert.match((await site.run('build')).out, /Google Analytics is off until you add your domain/);
    assert.doesNotMatch(await site.read('dist/index.html'), /<script/);
});

test('the cookie banner is optional, and holds back Google Analytics', async (t) => {
    const google = 'G-ABC1234567';
    const links = { 'Privacy policy': '/questions', Gone: '/gone' };
    const { site, result } = await built(t, { ...LIVE, analytics: { google, cookieBanner: { text: 'Cookies & <us>?', accept: 'Yes', links } } });
    assert.match(result.out, /link "Gone" was left out/);
    const html = await site.read('dist/volunteer.html');
    const [head, body] = html.split('</head>');
    assert.doesNotMatch(head, /<script|googletagmanager/);
    assert.doesNotMatch(html, /<script[^>]*\ssrc/);
    assert.match(body, /<section class="cookie-banner"[^>]* hidden>/);
    assert.match(body, /Cookies &amp; &lt;us&gt;\? <a href="\/questions">Privacy policy<\/a><\/p>/);
    assert.match(body, />Decline<\/button> <button type="button" value="yes">Yes</);
    assert.equal((await site.run('check')).code, 0);

    await site.configure({ ...LIVE, analytics: { google, cookieBanner: false } });
    await site.run('build');
    assert.doesNotMatch(await site.read('dist/index.html'), /cookie/);

    await site.configure({ ...LIVE, analytics: { cookieBanner: true } });
    assert.match((await site.run('build')).out, /cookie banner is not shown, because Google Analytics is not set up/);
    assert.doesNotMatch(await site.read('dist/index.html'), /cookie|<script/);
});

test('a page excluded after the pull is gone from the next build', async (t) => {
    const site = await makeSite(t);
    await site.run('pull', '--yes');
    await site.run('build');
    assert.match(await site.read('dist/index.html'), /Secret Budget Draft/);
    await site.configure({ exclude: [IDS.draft] });
    await site.run('build');
    const all = Object.entries(await site.snapshot('dist')).map(([name, data]) => name + Buffer.from(data, 'base64')).join('');
    assert.doesNotMatch(all, /Secret/i);
    assert.doesNotMatch(all, new RegExp(IDS.draft));
    assert.equal((await site.run('check')).code, 0);
});

test('build needs content, and check needs a build', async (t) => {
    const site = await makeSite(t);
    assert.match((await site.run('build')).error, /no content[\s\S]*pull/);
    assert.match((await site.run('check')).error, /no dist[\s\S]*build/);
});

test('check stops anything that should not go online', async (t) => {
    const { site } = await built(t);
    const page = path.join('dist', 'questions.html');
    const good = await site.read(page);
    const cases = {
        '<a href="/nowhere">x</a>': /questions\.html points at \/nowhere/,
        "<img src='/media/none.png'>": /points at \/media\/none\.png/,
        '<a href="nested/page">x</a>': /points at \/nested\/page/,
        ntn_abcdefghijklmnopqrstuvwxyz: /contains a Notion token/,
        [site.notion.token]: /contains a Notion token/,
        '<img src="https://s3.example/a.png?X-Amz-Signature=1">': /temporary Notion file link/,
        [IDS.draft]: /mentions the excluded page/,
        [dashed(IDS.draft)]: /mentions the excluded page/,
    };
    for (const [bad, message] of Object.entries(cases)) {
        await site.write(page, good + bad);
        const { code, error } = await site.run('check');
        assert.equal(code, 1, bad);
        assert.match(error, message);
        assert.doesNotMatch(error, /ntn_/);
    }
    // Links that are fine.
    await site.write(page, `${good}<a href="/plots-and-fees#prices">a</a><a href="/${IDS.plots}">b</a><a href="https://example.org/x">c</a><a href="mailto:a@b.c">d</a><!-- <a href="/x"> -->`);
    assert.equal((await site.run('check')).code, 0);

    await rm(path.join(site.dir, page));
    assert.match((await site.run('check')).error, /"Questions" is missing from dist/);
    await site.run('build');
    const lock = JSON.parse(await site.read('blockbake.lock.json'));
    lock.pages[IDS.plots].slug = '/Questions';
    await site.write('blockbake.lock.json', JSON.stringify(lock));
    assert.match((await site.run('check')).error, /share the address/);
});

test('a broken link to our own domain is caught', async (t) => {
    const site = await makeSite(t, { config: LIVE });
    site.notion.pages[0].blocks.push(p([text('x', { link: 'https://www.garden.example/typo' })]));
    await site.run('pull', '--yes');
    await site.run('build');
    assert.match((await site.run('check')).error, /index\.html points at \/typo/);
});

test('dev serves the site like the real host, and rebuilds on changes', async (t) => {
    const { site } = await built(t);
    const lines = [];
    const stop = new AbortController();
    const done = run(['dev', '--port', '0'], { cwd: site.dir, signal: stop.signal, print: (line = '') => lines.push(line), printError: (line) => lines.push(line) });
    const waitFor = async (check) => {
        for (let i = 0; i < 100; i++) {
            const value = await check();
            if (value) return value;
            await delay(50);
        }
        throw new Error(`Timed out. Output:\n${lines.join('\n')}`);
    };
    const url = await waitFor(() => lines.join('\n').match(/http:\/\/localhost:\d+/)?.[0]);
    const get = (address) => fetch(url + address, { redirect: 'manual' });
    try {
        assert.match(await (await get('/')).text(), /<h1>Maple Street Garden/);
        assert.equal((await get('/questions')).status, 200);
        for (const [from, to] of [['/questions.html', '/questions'], ['/questions/', '/questions'], ['/index.html', '/'], [`/${IDS.plots}`, '/plots-and-fees'], [`/An-Older-Title-${IDS.plots}`, '/plots-and-fees']]) {
            assert.equal((await get(from)).headers.get('location'), to, from);
        }
        const missing = await get('/nope');
        assert.equal(missing.status, 404);
        assert.match(await missing.text(), /Page not found/);
        for (const address of ['/..%2fblockbake.config.mjs', '/%2e%2e/blockbake.lock.json', '/_headers', '/%zz']) {
            assert.ok([400, 404].includes((await get(address)).status), address);
        }

        await site.write('custom.css', 'h1 { color: teal }');
        await site.configure({ siteName: 'Renamed', exclude: [IDS.draft], theme: { css: './custom.css' } });
        await waitFor(async () => (await (await get('/questions')).text()).includes('Renamed'));
        const css = async () => (await get((await (await get('/')).text()).match(/\/assets\/[^"]+/)?.[0] ?? '/')).text();
        await waitFor(async () => (await css()).includes('teal'));
        await site.write('custom.css', 'h1 { color: olive }');
        await waitFor(async () => (await css()).includes('olive'));

        // A typo keeps the last good version online.
        await site.write('blockbake.config.mjs', 'export default {');
        await waitFor(() => lines.join('\n').includes('could not be read'));
        assert.equal((await get('/')).status, 200);
    } finally {
        stop.abort();
        assert.equal(await done, 0);
    }
});

test('paths with spaces work', async (t) => {
    const { site } = await built(t);
    const dir = path.join(site.dir, 'my other site');
    await mkdir(dir);
    assert.match((await site.run('build', '--site', 'my other site')).error, /no blockbake\.config\.mjs/);
});

test('a page cover sits outside the text column', async (t) => {
    const site = await makeSite(t);
    assert.equal((await site.run('pull', '--yes')).code, 0);
    assert.equal((await site.run('build')).code, 0);
    const pages = (await readdir(path.join(site.dir, 'dist'))).filter((name) => name.endsWith('.html'));
    const html = (await Promise.all(pages.map((name) => site.read(`dist/${name}`)))).filter((text) => text.includes('class="cover"'));
    assert.equal(html.length, 1);
    assert.ok(html[0].indexOf('class="cover"') < html[0].indexOf('<main'));
});
