import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { readImageInfo } from '../content/image-info.js';
import { stripDetails } from '../content/strip-details.js';
import { UserError } from '../util/errors.js';
import { parseLink } from '../util/links.js';

const MAX_BYTES = 25 * 1024 * 1024;
const HEAVY_BYTES = 500 * 1024;
const MAX_AT_ONCE = 4;
const ATTEMPTS = 3;
/** Files a browser would run as part of the site. */
const ACTIVE = /^(x?html?|shtml|mht|mhtml|svgz?|xml|xslt?|m?js)$/;

/** Downloads images and files during a pull and names them by content, so duplicates are stored once. */
export class MediaSaver {
    /**
     * @param {object} options
     * @param {string} options.dir Folder for the downloads.
     * @param {import('./client.js').NotionClient} options.client Gets a fresh link when one expires.
     * @param {(message: string, page: any, blockId?: string) => void} options.warn
     */
    constructor({ dir, client, warn }) {
        this.dir = dir;
        this.client = client;
        this.warn = warn;
        this.active = 0;
        /** @type {(() => void)[]} */
        this.waiting = [];
    }

    /**
     * @param {any} file Notion file object.
     * @param {{ kind: 'block' | 'icon' | 'cover', id: string, page: any }} source
     * @returns {Promise<{ media: string, width?: number, height?: number } | { url: string } | { problem: string }>}
     */
    saveImage(file, source) {
        return this.inTurn(() => this.imageNow(file, source));
    }

    /**
     * @param {any} file Notion file object, stored by Notion.
     * @param {{ kind: 'block', id: string, page: any }} source
     * @returns {Promise<{ media: string, name: string, bytes: number } | { problem: string }>}
     */
    saveFile(file, source) {
        return this.inTurn(() => this.fileNow(file, source));
    }

    /**
     * @template T
     * @param {() => Promise<T>} work
     */
    async inTurn(work) {
        while (this.active >= MAX_AT_ONCE) await new Promise((resolve) => this.waiting.push(() => resolve(undefined)));
        this.active++;
        try {
            return await work();
        } finally {
            this.active--;
            this.waiting.shift()?.();
        }
    }

    /**
     * @param {any} file
     * @param {{ kind: 'block' | 'icon' | 'cover', id: string, page: any }} source
     */
    async imageNow(file, source) {
        const { page } = source;
        const blockId = source.kind === 'block' ? source.id : undefined;
        const external = file.type === 'external';
        const url = external ? file.external.url : file.file?.url;
        if (!url || !/^https?:/i.test(url)) return this.unusable('This image has no web address, so it was left out.', source);

        let data;
        try {
            data = await this.download(url, external ? null : () => this.freshUrl(source));
        } catch (error) {
            if (!external) {
                if (error instanceof UserError) throw new UserError(`${fileName(url)} on "${page.title}": ${error.message}`, error.hint);
                throw new UserError(`Could not download ${fileName(url)} on "${page.title}" (${error.message}).`, 'Try again in a few minutes.');
            }
            // Someone else's broken server should not stop the whole site from updating.
            const safe = parseLink(url)?.url;
            if (!safe) return this.unusable('This image could not be downloaded, so it was left out.', source);
            this.warn(`An image from ${new URL(url).hostname} could not be downloaded, so visitors will load it from there.`, page, blockId);
            return { url: safe };
        }
        const info = readImageInfo(data);
        if (!info) {
            return this.unusable(`${fileName(url)} is not an image that browsers can show, so it was left out. Save it as JPG or PNG.`, source);
        }
        if (data.length > HEAVY_BYTES) {
            this.warn(`${fileName(url)} is ${(data.length / 1024 / 1024).toFixed(1)} MB, which is slow on phones. Try to keep images under 0.5 MB.`, page, blockId);
        }
        const clean = stripDetails(data, info.extension, info.orientation);
        return { media: await this.store(clean, info.extension), width: info.width, height: info.height };
    }

    /**
     * @param {any} file
     * @param {{ kind: 'block', id: string, page: any }} source
     */
    async fileNow(file, source) {
        const url = file.file?.url;
        if (!url || !/^https?:/i.test(url)) return { problem: 'This file has no web address, so it was left out.' };
        const name = file.name || fileName(url, 'File');
        const extension = name.match(/\.([a-z0-9]{1,10})$/i)?.[1].toLowerCase() ?? '';
        if (ACTIVE.test(extension)) {
            return { problem: `${name} is a type of file that could run code on your site, so it was left out. Put it in a ZIP file instead.` };
        }
        try {
            const data = await this.download(url, () => this.freshUrl(source));
            return { media: await this.store(data, extension), name, bytes: data.length };
        } catch (error) {
            const known = error instanceof UserError;
            throw new UserError(
                known ? `${name} on "${source.page.title}": ${error.message}` : `Could not download ${name} on "${source.page.title}" (${error.message}).`,
                known ? error.hint : 'Try again in a few minutes.',
            );
        }
    }

    /**
     * @param {Buffer} data
     * @param {string} extension
     */
    async store(data, extension) {
        const hash = createHash('sha256').update(data).digest('hex').slice(0, 20);
        const name = extension ? `${hash}.${extension}` : hash;
        await mkdir(this.dir, { recursive: true });
        await writeFile(path.join(this.dir, name), data);
        return name;
    }

    /**
     * Image blocks keep the problem in content/, so every build repeats the warning.
     * @param {string} problem
     * @param {{ kind: string, page: any }} source
     */
    unusable(problem, source) {
        if (source.kind !== 'block') this.warn(`The page's ${source.kind}: ${problem}`, source.page);
        return { problem };
    }

    /**
     * @param {string} url
     * @param {(() => Promise<string | undefined>) | null} refresh
     */
    async download(url, refresh) {
        let address = url;
        for (let attempt = 1; ; attempt++) {
            try {
                const response = await fetch(address, { signal: AbortSignal.timeout(refresh ? 120_000 : 20_000) });
                if (response.ok && response.body) return await readLimited(response);
                await response.body?.cancel();
                if (response.status === 403 && refresh && attempt < ATTEMPTS) {
                    // Notion's file links stop working after an hour.
                    address = (await refresh()) ?? address;
                    continue;
                }
                const error = new Error(`HTTP ${response.status}`);
                if (response.status < 500 && response.status !== 429) throw Object.assign(error, { final: true });
                throw error;
            } catch (error) {
                if (error instanceof UserError || error.final || attempt >= ATTEMPTS) throw error;
                await delay(300 * attempt);
            }
        }
    }

    /** @param {{ kind: string, id: string }} source */
    async freshUrl({ kind, id }) {
        if (kind !== 'block') return (await this.client.page(id))[kind]?.file?.url;
        const block = await this.client.block(id);
        const data = block[block.type];
        return (data?.file ?? data?.icon?.file)?.url;
    }
}

/** @param {Response} response */
async function readLimited(response) {
    const chunks = [];
    let size = 0;
    for await (const chunk of /** @type {any} */ (response.body)) {
        size += chunk.length;
        if (size > MAX_BYTES) {
            throw new UserError('The file is larger than 25 MB, which Cloudflare does not accept.', 'Replace it in Notion with a smaller version.');
        }
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

/**
 * @param {string} url
 * @param {string} [fallback]
 */
function fileName(url, fallback = 'An image') {
    try {
        return decodeURIComponent(new URL(url).pathname.split('/').pop() || fallback);
    } catch {
        return fallback;
    }
}
