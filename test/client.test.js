import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readImageInfo } from '../src/content/image-info.js';
import { stripDetails } from '../src/content/strip-details.js';
import { NotionClient } from '../src/notion/client.js';
import { startFakeNotion } from './fixtures/fake-notion.js';
import { jpegHeader, png } from './fixtures/images.js';
import { page } from './fixtures/notion.js';

const ID = '1'.repeat(32);

async function setup(t) {
    const notion = await startFakeNotion([page(ID, 'Page', [])]);
    t.after(() => notion.close());
    let now = 1_000_000;
    const waits = [];
    // Waiting only moves this clock, so the tests finish right away.
    const clock = { now: () => now, sleep: async (ms) => { waits.push(ms); now += ms; } };
    return { notion, waits, client: new NotionClient({ token: notion.token, baseUrl: notion.url, clock }) };
}

test('waits as long as Notion asks after a rate limit', async (t) => {
    const { notion, waits, client } = await setup(t);
    notion.fail = (_url, count) => count === 1 && { status: 429, headers: { 'Retry-After': '7' } };
    await client.page(ID);
    assert.equal(notion.requests.length, 2);
    assert.ok(waits[0] >= 7000 && waits[0] < 7300);
});

test('retries server errors with growing waits, then gives up', async (t) => {
    const { notion, waits, client } = await setup(t);
    notion.fail = (_url, count) => count <= 3 && [500, 503, 529][count - 1];
    await client.page(ID);
    assert.equal(notion.requests.length, 4);
    assert.ok(waits[0] < waits[1] && waits[1] < waits[2]);

    notion.requests = [];
    notion.fail = () => 502;
    await assert.rejects(client.page(ID), /having trouble/);
    assert.equal(notion.requests.length, 6);
});

test('does not retry errors that waiting cannot fix', async (t) => {
    const { notion, client } = await setup(t);
    const blocked = { status: 429, body: { additional_data: { rate_limit_reason: 'public_api_request_blocked' } } };
    for (const failure of [400, 401, 403, 404, blocked]) {
        notion.requests = [];
        notion.fail = () => failure;
        await assert.rejects(client.page(ID));
        assert.equal(notion.requests.length, 1);
    }
});

test('stays under the free plan rate limit', async (t) => {
    const { waits, client } = await setup(t);
    await Promise.all(Array.from({ length: 171 }, () => client.page(ID)));
    assert.ok(waits.length >= 1 && Math.max(...waits) > 50_000);
});

test('explains when Notion cannot be reached', async (t) => {
    const { notion, client } = await setup(t);
    await notion.close();
    await assert.rejects(client.page(ID), /Could not reach Notion/);
});

test('reads image sizes', () => {
    assert.deepEqual(readImageInfo(png(30, 20)), { extension: 'png', width: 30, height: 20 });
    assert.deepEqual(readImageInfo(jpegHeader(30, 20)), { extension: 'jpg', width: 30, height: 20 });
    // A phone photo stored sideways.
    assert.deepEqual(readImageInfo(jpegHeader(30, 20, 6)), { extension: 'jpg', width: 20, height: 30, orientation: 6 });
    assert.deepEqual(readImageInfo(jpegHeader(30, 20, 3)), { extension: 'jpg', width: 30, height: 20, orientation: 3 });
    assert.deepEqual(readImageInfo(Buffer.from('GIF89a\x1e\0\x14\0', 'latin1')), { extension: 'gif', width: 30, height: 20 });
    assert.deepEqual(readImageInfo(Buffer.from('<?xml version="1.0"?>\n<!-- x --><svg viewBox="0 0 30 20">')), { extension: 'svg', width: 30, height: 20 });
    assert.deepEqual(readImageInfo(Buffer.from('<svg width="30px" height="20" stroke-width="2">')), { extension: 'svg', width: 30, height: 20 });
    const lossless = Buffer.from('RIFF\0\0\0\0WEBPVP8L\0\0\0\0\x2f\0\0\0\0', 'latin1');
    lossless.writeUInt32LE(29 | (19 << 14), 21);
    assert.deepEqual(readImageInfo(lossless), { extension: 'webp', width: 30, height: 20 });
    for (const bad of ['', '<html><svg>', '\x89PNG\r\n\x1a\n']) assert.equal(readImageInfo(Buffer.from(bad, 'latin1')), null);
});

test('hidden photo details are removed, but the picture and its rotation stay', () => {
    const segment = (marker, text) => {
        const body = Buffer.from(text, 'latin1');
        return Buffer.concat([Buffer.from([0xff, marker, 0, body.length + 2]), body]);
    };
    const start = jpegHeader(30, 20, 6);
    const picture = Buffer.concat([
        segment(0xda, 'scan'), Buffer.from([1, 0xff, 0, 2, 0xff, 0xd0, 3]),
        segment(0xc4, 'tables'), segment(0xda, 'scan'), Buffer.from([4, 0xff, 0xd9]),
    ]);
    const photo = Buffer.concat([
        start.subarray(0, 2), segment(0xe0, 'JFIF'), segment(0xe1, 'Exif\0\0GPS-SECRET'), segment(0xe1, 'http://ns.adobe.com/xap/SECRET'),
        segment(0xe2, 'ICC_PROFILE\0color'), segment(0xe2, 'MPF\0SECRET'), segment(0xed, 'Photoshop SECRET'), segment(0xfe, 'SECRET note'),
        start.subarray(-13), picture, jpegHeader(5, 5), Buffer.from('SECRET second photo'),
    ]);
    const clean = stripDetails(photo, 'jpg', 6);
    assert.doesNotMatch(clean.toString('latin1'), /SECRET/);
    assert.match(clean.toString('latin1'), /JFIF[\s\S]*Exif[\s\S]*ICC_PROFILE/);
    assert.ok(clean.subarray(-picture.length).equals(picture));
    assert.deepEqual(readImageInfo(clean), { extension: 'jpg', width: 20, height: 30, orientation: 6 });
    assert.ok(stripDetails(clean, 'jpg', 6).equals(clean));

    const plain = png(30, 20);
    const note = Buffer.concat([Buffer.from([0, 0, 0, 6]), Buffer.from('tEXtSECRET....')]);
    assert.ok(stripDetails(Buffer.concat([plain.subarray(0, 33), note, plain.subarray(33)]), 'png').equals(plain));

    const part = (type, body) => {
        const head = Buffer.from(`${type}....`);
        head.writeUInt32LE(body.length, 4);
        return Buffer.concat([head, body, Buffer.alloc(body.length % 2)]);
    };
    const riff = (...parts) => {
        const body = Buffer.concat([Buffer.from('WEBP'), ...parts]);
        const head = Buffer.from('RIFF....');
        head.writeUInt32LE(body.length, 4);
        return Buffer.concat([head, body]);
    };
    const canvas = (flags) => part('VP8X', Buffer.from([flags, 0, 0, 0, 29, 0, 0, 19, 0, 0]));
    const pixels = part('VP8L', Buffer.from('odd'));
    const webp = riff(canvas(0x2c), pixels, part('EXIF', Buffer.from('SECRET')), part('XMP ', Buffer.from('SECRET')));
    assert.ok(stripDetails(webp, 'webp').equals(riff(canvas(0x20), pixels)));
});
