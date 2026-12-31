import { createServer } from 'node:http';

/**
 * A small stand-in for Notion's API and file storage.
 * @param {any[]} pages
 * @param {Record<string, Buffer>} [files]
 */
export async function startFakeNotion(pages, files = {}) {
    const fake = {
        pages,
        files,
        token: 'ntn_testtokentesttokentesttoken',
        /** Return a status, or { status, body, headers }, to make a request fail. */
        fail: /** @type {(path: string, count: number) => any} */ (() => null),
        /** @type {string[]} */
        requests: [],
        url: '',
        close: () => new Promise((resolve) => {
            server.close(resolve);
            server.closeAllConnections();
        }),
    };
    let signatures = 0;

    // Notion's file links change on every request.
    const sign = (value) => {
        if (Array.isArray(value)) return value.map(sign);
        if (value === null || typeof value !== 'object') return value;
        const copy = Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'children').map(([key, item]) => [key, sign(item)]));
        if (typeof copy.url === 'string' && copy.url.startsWith('hosted:')) {
            copy.url = `${fake.url}/files/${copy.url.slice(7)}?X-Amz-Signature=${++signatures}`;
            copy.expiry_time = new Date(Date.now() + 3_600_000).toISOString();
        }
        return copy;
    };
    const bare = (id) => id.replaceAll('-', '');
    const findBlock = (blocks, id) => {
        for (const block of blocks) {
            const found = bare(block.id) === id && block.type !== 'child_page' ? block : findBlock(block.children, id);
            if (found) return found;
        }
        return null;
    };

    const server = createServer((request, response) => {
        const url = new URL(request.url ?? '/', 'http://localhost');
        fake.requests.push(url.pathname);
        const send = (status, body, headers = {}) =>
            response.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(body));
        const failure = fake.fail(url.pathname, fake.requests.filter((path) => path === url.pathname).length);
        if (failure) {
            const { status = failure, body = { message: 'Test failure' }, headers = {} } = typeof failure === 'object' ? failure : {};
            return send(status, body, headers);
        }
        if (url.pathname.startsWith('/files/')) {
            const data = fake.files[url.pathname.slice(7)];
            return data ? response.writeHead(200).end(data) : response.writeHead(404).end();
        }
        if (request.headers.authorization !== `Bearer ${fake.token}`) return send(401, { message: 'API token is invalid.' });
        if (!request.headers['notion-version']) return send(400, { message: 'Missing version' });

        const [, kind, rawId, children] = url.pathname.match(/^\/v1\/(pages|blocks)\/([^/]+)(\/children)?$/) ?? [];
        const id = bare(rawId ?? '');
        const page = fake.pages.find((item) => bare(item.id) === id);
        const item = page ?? (kind === 'blocks' && fake.pages.reduce((found, next) => found ?? findBlock(next.blocks, id), null));
        if (!item) return send(404, { code: 'object_not_found', message: `Could not find ${rawId}.` });
        if (!children) {
            const { blocks, ...rest } = item;
            return send(200, { ...sign(rest), request_id: `request-${fake.requests.length}` });
        }
        // Tiny pages of results, so tests always cover pagination.
        const all = item.blocks ?? item.children;
        const start = Number(url.searchParams.get('start_cursor') ?? 0);
        const more = start + 3 < all.length;
        return send(200, { results: all.slice(start, start + 3).map(sign), has_more: more, next_cursor: more ? String(start + 3) : null });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
    fake.url = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
    return fake;
}
