import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readImageInfo } from '../src/content/image-info.js';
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
    assert.deepEqual(readImageInfo(jpegHeader(30, 20, 6)), { extension: 'jpg', width: 20, height: 30 });
    assert.deepEqual(readImageInfo(jpegHeader(30, 20, 3)), { extension: 'jpg', width: 30, height: 20 });
    assert.deepEqual(readImageInfo(Buffer.from('GIF89a\x1e\0\x14\0', 'latin1')), { extension: 'gif', width: 30, height: 20 });
    assert.deepEqual(readImageInfo(Buffer.from('<?xml version="1.0"?>\n<!-- x --><svg viewBox="0 0 30 20">')), { extension: 'svg', width: 30, height: 20 });
    assert.deepEqual(readImageInfo(Buffer.from('<svg width="30px" height="20" stroke-width="2">')), { extension: 'svg', width: 30, height: 20 });
    const lossless = Buffer.from('RIFF\0\0\0\0WEBPVP8L\0\0\0\0\x2f\0\0\0\0', 'latin1');
    lossless.writeUInt32LE(29 | (19 << 14), 21);
    assert.deepEqual(readImageInfo(lossless), { extension: 'webp', width: 30, height: 20 });
    for (const bad of ['', '<html><svg>', '\x89PNG\r\n\x1a\n']) assert.equal(readImageInfo(Buffer.from(bad, 'latin1')), null);
});
