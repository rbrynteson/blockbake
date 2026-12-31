import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignSlugs, slugFromTitle } from '../src/content/slugs.js';

const id = (letter) => letter.repeat(32);
const [HOME, A, B, C] = ['0', 'a', 'b', 'c'].map(id);
const empty = { version: 1, pages: {}, redirects: {} };
const assign = (titles, { slugs = {}, lock = empty } = {}) => {
    const pages = [{ id: HOME, title: 'Home' }, ...Object.entries(titles).map(([letter, title]) => ({ id: id(letter), title }))];
    const result = assignSlugs(pages, { home: HOME, slugs }, lock);
    return { ...result, get: (letter) => result.paths.get(id(letter)) };
};

test('makes readable addresses from titles', () => {
    assert.equal(slugFromTitle('Plots & Fees', A), '/plots-and-fees');
    assert.equal(slugFromTitle("  Café: What's New? ", A), '/cafe-whats-new');
    assert.equal(slugFromTitle('🎉', A), '/page-aaaaaaaa');
    assert.equal(slugFromTitle('日本語', A), '/page-aaaaaaaa');
    assert.equal(slugFromTitle('CON', A), '/con-page');
    assert.equal(slugFromTitle('Media', A), '/media-page');
    assert.ok(slugFromTitle('long '.repeat(50), A).length <= 81);
});

test('numbers duplicate titles and keeps the numbers', () => {
    const first = assign({ a: 'Results', b: 'Results' });
    assert.deepEqual([first.get('a'), first.get('b')], ['/results', '/results-2']);
    // The order in Notion changed, but the addresses do not.
    const second = assignSlugs([{ id: HOME, title: '' }, { id: B, title: 'Results' }, { id: A, title: 'Results' }], { home: HOME, slugs: {} }, first.lock);
    assert.equal(second.paths.get(A), '/results');
    assert.equal(second.paths.get(B), '/results-2');
});

test('renaming a page keeps its address', () => {
    const { lock } = assign({ a: 'Old name' });
    const next = assign({ a: 'New name' }, { lock });
    assert.equal(next.get('a'), '/old-name');
    assert.deepEqual(next.lock, lock);
});

test('changing an address in the config redirects the old one', () => {
    const { lock } = assign({ a: 'Tournament Calendar' });
    const moved = assign({ a: 'Tournament Calendar' }, { lock, slugs: { '/calendar': A } });
    assert.equal(moved.get('a'), '/calendar');
    assert.deepEqual(moved.lock.redirects, { '/tournament-calendar': A });
    const again = assign({ a: 'Tournament Calendar' }, { lock: moved.lock, slugs: { '/schedule': A } });
    assert.deepEqual(again.lock.redirects, { '/calendar': A, '/tournament-calendar': A });
    const back = assign({ a: 'Tournament Calendar' }, { lock: again.lock, slugs: { '/calendar': A } });
    assert.deepEqual(back.lock.redirects, { '/schedule': A, '/tournament-calendar': A });
});

test('the config wins when two pages want one address', () => {
    const { lock } = assign({ a: 'About' });
    const next = assign({ a: 'About', b: 'Team' }, { lock, slugs: { '/About': B } });
    assert.equal(next.get('b'), '/About');
    assert.equal(next.get('a'), '/about-2');
    assert.deepEqual(next.lock.redirects, {});
});

test('a new page does not take an address that still redirects', () => {
    const { lock } = assign({ a: 'News' });
    const moved = assign({ a: 'News' }, { lock, slugs: { '/blog': A } });
    assert.equal(assign({ a: 'News', c: 'News' }, { lock: moved.lock, slugs: { '/blog': A } }).get('c'), '/news-2');
});

test('removed pages leave the lock file, with their redirects', () => {
    const lock = { version: 1, pages: { [HOME]: { slug: '/' }, [C]: { slug: '/gone' } }, redirects: { '/older': C } };
    assert.deepEqual(assign({}, { lock }).lock, { version: 1, pages: { [HOME]: { slug: '/' } }, redirects: {} });
});
