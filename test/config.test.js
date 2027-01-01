import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateConfig } from '../src/config/validate.js';
import { parseNotionId } from '../src/util/ids.js';

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const base = { siteName: 'Test', domain: 'example.com', home: A };
const check = (changes) => validateConfig({ ...base, ...changes }, import.meta.dirname);
const fails = (changes, pattern) => assert.throws(() => check(changes), (error) => {
    assert.match(error.message, pattern);
    return true;
});

test('fills in defaults', () => {
    const config = check({});
    assert.equal(config.language, 'en');
    assert.equal(config.newPages, 'hold');
    assert.equal(config.seo.indexing, true);
    assert.equal(config.checks.maxPageDrop, 0.3);
});

test('accepts Notion links wherever an ID is expected', () => {
    const link = `https://app.notion.com/p/My-Page-${B}?v=1#x`;
    assert.deepEqual(check({ slugs: { '/about': link }, seo: { pages: { [link]: { title: 'T' } } } }).slugs, { '/about': B });
    assert.equal(parseNotionId('BBBBBBBB-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), B);
    assert.equal(parseNotionId('https://example.com/about'), null);
});

test('names the field that needs fixing', () => {
    fails({ home: 'YOUR_HOME_PAGE_ID' }, /home: is missing/);
    fails({ home: 'nope' }, /home: "nope" is not a Notion link/);
    fails({ siteName: undefined }, /siteName: is missing/);
    fails({ sitename: 'x' }, /sitename: is not a setting.*siteName/);
    fails({ domain: 'https://example.com' }, /domain: .*without https/);
    fails({ domain: '' }, /domain: is missing/);
    fails({ language: 'not a language' }, /language/);
    fails({ newPages: 'maybe' }, /newPages/);
    fails({ theme: { accent: 'red;}' } }, /theme\.accent/);
    fails({ theme: { css: './missing.css' } }, /theme\.css: there is no file/);
    fails({ seo: { indexing: 'false' } }, /seo\.indexing/);
    fails({ seo: 'yes' }, /seo: should be a group/);
    fails({ checks: { maxPageDrop: 30 } }, /checks\.maxPageDrop/);
    fails({ exclude: B }, /exclude: should be a list/);
    fails({ analytics: { google: 'UA-12345-1' } }, /analytics\.google: .*Measurement ID/);
    fails({ analytics: { google: "G-1234');x('" } }, /analytics\.google/);
    fails({ analytics: { cookieBanner: 'true' } }, /cookieBanner: should be true or false/);
    fails({ analytics: { cookieBanner: { colour: 'red' } } }, /cookieBanner\.colour: is not a setting.*decline/);
    fails({ analytics: { cookieBanner: { links: { Privacy: 'privacy' } } } }, /cookieBanner\.links\['Privacy'\]: "privacy" is not a page/);
    assert.equal(check({}).analytics.cookieBanner, null);
    fails({ theme: { head: './missing.html' } }, /theme\.head: there is no file/);
    fails({ seo: { image: './missing.png' } }, /seo\.image: there is no file/);
    fails({ seo: { author: 5 } }, /seo\.author: should be text/);
    fails({ seo: { pages: { [B]: { image: './missing.png' } } } }, /seo\.pages.*\.image: there is no file/);
    fails({ menu: ['/about'] }, /menu: should be a list of pairs/);
    fails({ menu: { About: 'about' } }, /menu\['About'\]: "about" is not a page/);
    fails({ menu: { Bad: 'javascript:alert(1)' } }, /menu\['Bad'\]/);
    fails({ menu: { About: 5 } }, /menu\['About'\]: should be text/);
    fails({ social: { myspace: 'https://example.com' } }, /social\.myspace: is not a network.*instagram/);
    fails({ social: { email: 'https://example.com' } }, /social\.email: .*is not an email address/);
    fails({ social: { text: 5 } }, /social\.text: should be text/);
    assert.deepEqual(check({ social: { text: 'Hi', email: 'mailto:a@b.co' } }).social, { text: 'Hi', links: { email: 'mailto:a@b.co' } });
    fails({ social: { instagram: '@garden' } }, /social\.instagram: "@garden" is not a web address/);
});

test('finds conflicting page settings', () => {
    fails({ exclude: [A] }, /exclude: contains the home page/);
    fails({ exclude: [B], include: [B] }, /also in include/);
    fails({ exclude: [B], slugs: { '/b': B } }, /exclude: contains the page used by slugs/);
    fails({ slugs: { '/a': B, '/b': B } }, /same page/);
    fails({ slugs: { '/About': B, '/about': 'c'.repeat(32) } }, /listed twice/);
});

test('refuses addresses that would break on Windows or clash with built files', () => {
    for (const slug of ['about', '/', '/con', '/a/nul', '/media', '/index', '/a b', '/../x', '/a//b', '/_headers']) {
        fails({ slugs: { [slug]: B } }, /slugs/);
    }
});

test('refuses redirects that could add extra rules', () => {
    for (const [from, to] of [['old', '/new'], ['/old', 'new'], ['/a\n/b', '/c'], ['/*', '/x'], ['/old', '//evil.example'], ['/a', '/a']]) {
        fails({ redirects: { [from]: to } }, /redirects/);
    }
});

test('reports every problem at once', () => {
    fails({ siteName: '', home: '', newPages: 1 }, /3 fixes/);
});
