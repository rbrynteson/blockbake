import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { findFile } from '../check/check.js';
import { listFiles } from '../content/store.js';
import { UserError } from '../util/errors.js';

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.ico': 'image/x-icon',
    '.pdf': 'application/pdf',
};

/**
 * Serves dist/ on this computer only, with the same addresses it will have online.
 * @param {string} dist
 * @param {number} port 0 picks a free port.
 */
export async function startServer(dist, port) {
    const server = createServer(async (request, response) => {
        try {
            await respond(dist, request, response);
        } catch {
            // A rebuild may be swapping the folder at this moment.
            response.writeHead(503, { 'Content-Type': 'text/plain', 'Retry-After': '1' }).end('Rebuilding. Refresh in a moment.');
        }
    });
    await new Promise((resolve, reject) => {
        server.once('error', (error) => {
            if (/** @type {any} */ (error).code !== 'EADDRINUSE') return reject(error);
            reject(new UserError(`Port ${port} is already in use.`, `Try another one, such as --port ${port + 1}.`));
        });
        server.listen(port, 'localhost', () => resolve(undefined));
    });
    return {
        port: /** @type {import('node:net').AddressInfo} */ (server.address()).port,
        close: () => new Promise((resolve) => {
            server.close(resolve);
            server.closeAllConnections();
        }),
    };
}

/**
 * @param {string} dist
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:http').ServerResponse} response
 */
async function respond(dist, request, response) {
    const raw = (request.url ?? '/').split('?')[0];
    let urlPath;
    try {
        urlPath = decodeURIComponent(raw);
    } catch {
        response.writeHead(400).end();
        return;
    }
    // Only names from this list are ever opened, so a request cannot reach outside dist/.
    const files = new Set(await listFiles(dist));
    const redirects = (await readFile(path.join(dist, '_redirects'), 'utf8')).split('\n').map((line) => line.split(' '));
    const rule = redirects.find(([from]) => from === raw || (from.startsWith('/*') && raw.endsWith(from.slice(2))));
    if (rule) {
        response.writeHead(Number(rule[2]), { Location: rule[1] }).end();
        return;
    }
    const found = urlPath.startsWith('/_') ? null : findFile(urlPath, files);
    const clean = found === 'index.html' ? '/' : `/${found?.replace(/(\/index)?\.html$/, '')}`;
    if (found?.endsWith('.html') && urlPath !== clean) {
        response.writeHead(307, { Location: encodeURI(clean) }).end();
        return;
    }
    const file = found ?? '404.html';
    const body = await readFile(path.join(dist, file));
    response
        .writeHead(found ? 200 : 404, {
            'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
            'Cache-Control': 'no-store',
        })
        .end(request.method === 'HEAD' ? undefined : body);
}
