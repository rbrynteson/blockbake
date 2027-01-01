import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { Normalizer } from '../src/notion/normalize.js';
import { blockTypes } from '../src/render/blocks/index.js';
import { Renderer } from '../src/render/renderer.js';
import { Warnings } from '../src/util/warnings.js';
import { block, childPage, dashed, h, li, mention, oli, p, page, table, text, textBlock } from './fixtures/notion.js';

const HOME = '1'.repeat(32);
const OTHER = '2'.repeat(32);
const PRIVATE = '3'.repeat(32);
const HEADING = 'c'.repeat(32);

/** Takes raw Notion blocks through the same two steps as a real pull and build. */
async function render(blocks, { image = { media: 'abc.png', width: 80, height: 60 }, language = 'en', ...options } = {}) {
    const warnings = new Warnings();
    const raw = page(HOME, 'Home', blocks, options);
    const normalizer = new Normalizer({ ...raw, title: 'Home' }, {
        isPublished: (id) => id === HOME || id === OTHER,
        isHidden: (id) => id === PRIVATE,
        saveImage: async () => image,
        saveFile: async () => ({ media: 'abc.pdf', name: 'Rules.pdf', bytes: 1_500_000 }),
        warn: (message) => warnings.add({ message }),
    });
    // The trip through JSON is what content/ does.
    const saved = JSON.parse(JSON.stringify(await normalizer.savePage(null, blocks)));
    const other = { id: OTHER, title: 'Other <page>', parent: HOME, lastEdited: '', blocks: [{ id: HEADING, type: 'heading_1', text: [{ text: 'Far away' }] }] };
    const site = {
        language,
        domain: 'example.com',
        pages: new Map([[HOME, saved], [OTHER, other]]),
        paths: new Map([[HOME, '/'], [OTHER, '/other']]),
        excluded: new Set([PRIVATE]),
        warnings,
    };
    const renderer = new Renderer(site, saved);
    return { html: renderer.blocks(saved.blocks), warnings: warnings.items.map((item) => item.message), saved, json: JSON.stringify(saved), renderer };
}

test('paragraph, with nested blocks and blank lines', async () => {
    const { html } = await render([p('One', { children: [p('Inside')] }), p(''), p('Two\nlines')]);
    assert.equal(html, '<p>One</p><div class="indent"><p>Inside</p></div><p class="blank"></p><p>Two<br>lines</p>');
});

test('headings sit below the page title and get unique IDs', async () => {
    const { html } = await render([h(1, 'Rules'), h(2, 'Rules'), h(3, 'C'), h(4, 'D')]);
    assert.equal(html, '<h2 id="rules">Rules</h2><h3 id="rules-2">Rules</h3><h4 id="c">C</h4><h5 id="d">D</h5>');
});

test('toggle and toggle heading', async () => {
    const { html } = await render([textBlock('toggle', 'Q', { children: [p('A')] }), h(2, 'H', { is_toggleable: true, children: [p('B')] })]);
    assert.equal(
        html,
        '<details><summary>Q</summary><div class="indent"><p>A</p></div></details>' +
            '<details><summary><h3 id="h">H</h3></summary><div class="indent"><p>B</p></div></details>',
    );
});

test('neighboring list items share one list', async () => {
    const { html } = await render([li('a', { children: [li('a1')] }), li('b'), p('x'), li('c')]);
    assert.equal(html, '<ul><li>a<ul><li>a1</li></ul></li><li>b</li></ul><p>x</p><ul><li>c</li></ul>');
});

test('numbered lists keep their start and format', async () => {
    const { html } = await render([
        oli('a', { list_start_index: 1, list_format: 'numbers' }),
        oli('b'),
        oli('c', { list_start_index: 4, list_format: 'letters' }),
    ]);
    assert.equal(html, '<ol><li>a</li><li>b</li></ol><ol start="4" type="a"><li>c</li></ol>');
});

test('to-do', async () => {
    const { html } = await render([textBlock('to_do', 'x', { checked: true }), textBlock('to_do', 'y', { checked: false })]);
    assert.match(html, /^<ul class="todo"><li class="done"><label><input type="checkbox" disabled checked> <span>x<\/span><\/label><\/li><li><label>/);
});

test('quote, callout and divider', async () => {
    const { html } = await render([
        textBlock('quote', 'q', { children: [p('more')] }),
        textBlock('callout', 'c', { icon: { type: 'emoji', emoji: '💡' }, color: 'red_background' }),
        textBlock('callout', 'plain', { icon: null }),
        block('divider'),
    ]);
    assert.equal(
        html,
        '<blockquote><p>q</p><p>more</p></blockquote>' +
            '<div class="callout bg-red" role="note"><span class="callout-icon" aria-hidden="true">💡</span><div class="callout-body"><p>c</p></div></div>' +
            '<div class="callout bg-gray" role="note"><div class="callout-body"><p>plain</p></div></div><hr>',
    );
});

test('images have a size, alt text and lazy loading after the first', async () => {
    const picture = (caption) => block('image', { type: 'external', external: { url: 'https://example.org/x.png' }, caption });
    const { html, warnings, renderer } = await render([picture([text('A "cat"')]), picture([])]);
    assert.equal(
        html,
        '<figure><img src="/media/abc.png" alt="A &quot;cat&quot;" width="80" height="60" decoding="async"><figcaption>A &quot;cat&quot;</figcaption></figure>' +
            '<figure><img src="/media/abc.png" alt="" width="80" height="60" loading="lazy" decoding="async"></figure>',
    );
    assert.deepEqual([...renderer.mediaUsed], ['abc.png']);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /no caption/);
});

test('an image that cannot be shown leaves a warning', async () => {
    const { html, warnings } = await render([block('image', { type: 'external', external: { url: 'x' }, caption: [] })], { image: { problem: 'Bad file.' } });
    assert.equal(html, '');
    assert.deepEqual(warnings, ['Bad file.']);
});

test('table with headers', async () => {
    const { html } = await render([table([['A', 'B'], ['1', [text('2', { bold: true })]]], { has_row_header: true })]);
    assert.equal(
        html,
        '<div class="table" tabindex="0"><table><thead><tr><th scope="col">A</th><th scope="col">B</th></tr></thead>' +
            '<tbody><tr><th scope="row">1</th><td><strong>2</strong></td></tr></tbody></table></div>',
    );
});

test('table with merged cells', async () => {
    const merged = [{ row_index: 0, column_index: 0, row_span: 2, column_span: 2 }];
    const { html } = await render([table([['A', '', 'C'], ['', '', 'F']], { merged_cells: merged })]);
    assert.match(html, /<tbody><tr><th scope="col" rowspan="2" colspan="2">A<\/th><th scope="col">C<\/th><\/tr><tr><td>F<\/td><\/tr><\/tbody>/);
});

test('code is shown exactly as written', async () => {
    const { html } = await render([textBlock('code', 'if (a < b) {\n    "x"\n}', { language: 'c++', caption: [text('Note')] })]);
    assert.equal(html, '<figure><pre tabindex="0"><code class="language-c++">if (a &lt; b) {\n    &quot;x&quot;\n}</code></pre><figcaption>Note</figcaption></figure>');
});

test('bookmark', async () => {
    const { html, warnings } = await render([
        block('bookmark', { url: 'https://www.example.org/a/', caption: [] }),
        block('bookmark', { url: 'javascript:alert(1)', caption: [] }),
    ]);
    assert.equal(html, '<p class="bookmark"><a href="https://www.example.org/a/"><span>example.org/a</span><small>www.example.org</small></a></p>');
    assert.equal(warnings.length, 1);
});

test('child pages and page links', async () => {
    const { html, warnings, json } = await render([
        childPage(OTHER, 'Other <page>'),
        childPage(PRIVATE, 'Secret plans'),
        block('link_to_page', { type: 'page_id', page_id: dashed(OTHER) }),
        block('link_to_page', { type: 'page_id', page_id: dashed(PRIVATE) }),
    ]);
    const link = '<p class="page-link"><a href="/other"><span>Other &lt;page&gt;</span></a></p>';
    assert.equal(html, link + link);
    assert.equal(warnings.length, 1);
    assert.doesNotMatch(json, /Secret/);
});

test('text styles and colors', async () => {
    const { html } = await render([
        p([text('b', { bold: true }), text('i', { italic: true }), text('u', { underline: true }), text('s', { strikethrough: true }), text('c', { code: true })]),
        p([text('r', { color: 'red' }), text('y', { color: 'yellow_background' }), text('?', { color: 'x" onclick="' })], { color: 'blue' }),
    ]);
    assert.equal(
        html,
        '<p><strong>b</strong><em>i</em><u>u</u><s>s</s><code>c</code></p>' +
            '<p class="text-blue"><span class="text-red">r</span><span class="bg-yellow">y</span>?</p>',
    );
});

test('escapes text everywhere', async () => {
    const evil = '<script>alert("1")</script>';
    const { html } = await render([p(evil), h(1, evil), li(evil), textBlock('toggle', evil), textBlock('code', evil, { language: evil, caption: [text(evil)] }), table([[evil]])]);
    assert.doesNotMatch(html, /<script/);
    assert.match(html, /&lt;script&gt;alert\(&quot;1&quot;\)&lt;\/script&gt;/);
});

test('allows only safe links', async () => {
    const link = (url) => p([text('x', { link: url })]);
    for (const url of ['https://example.org/?a=1&b=2', 'mailto:a@example.org', 'tel:+15550100']) {
        const { html } = await render([link(url)]);
        assert.equal(html, `<p><a href="${url.replace('&', '&amp;')}">x</a></p>`);
    }
    for (const url of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.example', 'file:///etc/passwd', 'https://s3.example/x?X-Amz-Signature=abc']) {
        const { html, warnings, json } = await render([link(url)]);
        assert.equal(html, '<p>x</p>', url);
        assert.equal(warnings.length, 1, url);
        assert.doesNotMatch(json, /alert|Signature/);
    }
});

test('a link split by styling stays one link', async () => {
    const url = 'https://example.org/';
    const { html } = await render([p([text('a ', { link: url }), text('b', { link: url, bold: true }), text(' c')])]);
    assert.equal(html, `<p><a href="${url}">a <strong>b</strong></a> c</p>`);
});

test('Notion links become links on this site', async () => {
    const link = async (url) => (await render([p([text('x', { link: url })])])).html.match(/href="([^"]*)"/)?.[1];
    assert.equal(await link(`/${OTHER}`), '/other');
    assert.equal(await link(`/${OTHER}#${HEADING}`), '/other#far-away');
    assert.equal(await link(`/${OTHER}#${'d'.repeat(32)}`), '/other');
    assert.equal(await link(`https://www.notion.so/team/Other-${OTHER}?pvs=4`), '/other');
    assert.equal(await link(`https://app.notion.com/p/Other-${OTHER}`), '/other');
    assert.equal(await link(`https://club.notion.site/Other-${OTHER}`), '/other');
    assert.equal(await link('https://www.example.com/other?x=1'), '/other?x=1');
    assert.equal(await link(`https://example.com/Other-${OTHER}`), '/other');
    // Someone else's public Notion page is an ordinary web link.
    assert.equal(await link(`https://else.notion.site/P-${'e'.repeat(32)}`), `https://else.notion.site/P-${'e'.repeat(32)}`);
});

test('links to a heading on the same page', async () => {
    const id = 'f'.repeat(32);
    const { html } = await render([h(1, 'Here', { id }), p([text('x', { link: `/${HOME}#${id}` })])]);
    assert.match(html, /<a href="#here">x<\/a>/);
});

test('links to private pages keep their text and never reveal the title', async () => {
    const { html, json, warnings } = await render([
        p([
            text('budget', { link: `https://club.notion.site/Secret-Plans-${PRIVATE}` }),
            text(' and '),
            mention('page', { id: dashed(PRIVATE) }, 'Secret Plans', `https://app.notion.com/p/Secret-Plans-${PRIVATE}`),
        ]),
    ]);
    assert.equal(html, '<p>budget and private page</p>');
    assert.doesNotMatch(json, /Secret/);
    assert.equal(warnings.length, 2);
});

test('mentions show current titles and readable dates', async () => {
    const { html } = await render([
        p([mention('page', { id: dashed(OTHER) }, 'Old title')]),
        p([mention('date', { start: '2027-01-09', end: '2027-01-10' }, 'raw')]),
        p([mention('date', { start: '2027-01-09T18:30:00.000-06:00', end: null }, 'raw')]),
        p([mention('user', { id: 'person' }, '@Sam', 'https://app.notion.com/profile')]),
    ]);
    assert.match(html, /<a href="\/other">Other &lt;page&gt;<\/a>/);
    assert.match(html, /January 9, 2027 – January 10, 2027/);
    assert.match(html, /January 9, 2027 at 6:30\sPM/);
    assert.match(html, /<p>@Sam<\/p>/);
});

test('saves no personal or changing details', async () => {
    const { json } = await render([p([mention('user', { id: 'person', person: { email: 'sam@example.org' } }, '@Sam')])]);
    assert.doesNotMatch(json, /created_|last_edited|person|sam@|request/);
});

test('unsupported blocks are reported, with a link', async () => {
    const { html, warnings } = await render([
        block('unsupported', { block_type: 'button' }),
        block('meeting_notes', { title: [text('Private meeting')] }, [p('Private words')]),
        block('tab', {}, [p('tabbed')]),
        block('synced_block', {}, [p('synced')]),
    ]);
    assert.equal(html, '<p>tabbed</p><p>synced</p>');
    assert.equal(warnings.length, 3);
    assert.match(warnings[0], /"button"/);
    assert.match(warnings[1], /"meeting_notes"/);
});

test('columns sit side by side, and keep their widths when they differ', async () => {
    const columns = (...ratios) =>
        block('column_list', {}, ratios.map((ratio, i) => block('column', ratio ? { width_ratio: ratio } : {}, [p(`c${i}`)])));
    const plain = '<div class="columns"><div class="column"><p>c0</p></div><div class="column"><p>c1</p></div></div>';
    for (const even of [columns(0, 0), columns(0.5, 0.5), columns(0.5, 0)]) {
        const { html, warnings } = await render([even]);
        assert.equal(html, plain);
        assert.deepEqual(warnings, []);
    }
    assert.equal(
        (await render([columns(0.25, 0.75)])).html,
        '<div class="columns"><div class="column" style="--width:0.25"><p>c0</p></div><div class="column" style="--width:0.75"><p>c1</p></div></div>',
    );
});

test('link previews show the project they point at', async () => {
    const { html, warnings } = await render([block('link_preview', { url: 'https://github.com/octo/garden-app' })]);
    assert.equal(html, '<p class="bookmark"><a href="https://github.com/octo/garden-app"><span>octo/garden-app</span><small>github.com</small></a></p>');
    assert.deepEqual(warnings, []);
});

test('files show a name, type and size, and links elsewhere are kept', async () => {
    const own = block('file', { type: 'file', file: { url: 'x' }, name: 'Rules.pdf', caption: [text('Read <me>')] });
    const other = (url) => block('file', { type: 'external', external: { url }, name: 'Map', caption: [] });
    const { html, warnings, renderer } = await render([own, other('https://example.org/map.zip'), other('javascript:alert(1)')]);
    assert.equal(html, '<figure class="file"><p class="bookmark"><a href="/files/abc/Rules.pdf"><span>Rules.pdf</span><small>PDF, 1.4 MB</small></a></p><figcaption>Read &lt;me&gt;</figcaption></figure><p class="bookmark"><a href="https://example.org/map.zip"><span>Map</span></a></p>');
    assert.deepEqual([...renderer.filesUsed], [['files/abc/Rules.pdf', 'abc.pdf']]);
    assert.equal(warnings.length, 1);
});

test('trashed blocks are left out', async () => {
    assert.equal((await render([{ ...p('gone'), in_trash: true }, p('here')])).html, '<p>here</p>');
});

test('every supported block type has a renderer', async () => {
    const brief = 'paragraph heading_1 heading_2 heading_3 heading_4 bulleted_list_item numbered_list_item to_do toggle quote callout divider image table code bookmark child_page file pdf link_preview';
    for (const type of brief.split(' ')) assert.ok(blockTypes.has(type), type);
});

test('the stylesheet covers every color', async () => {
    const css = await readFile(new URL('../theme/default.css', import.meta.url), 'utf8');
    for (const color of ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red']) {
        assert.match(css, new RegExp(`\\.text-${color} \\{`));
        assert.match(css, new RegExp(`\\.bg-${color} \\{`));
    }
});
