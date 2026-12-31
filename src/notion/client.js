import { setTimeout as delay } from 'node:timers/promises';
import { UserError } from '../util/errors.js';

export const NOTION_VERSION = '2026-12-01';

const API_URL = 'https://api.notion.com';
/** Free workspaces allow 180 requests a minute. Stay a little under. */
const REQUESTS_PER_MINUTE = 170;
const MAX_AT_ONCE = 5;
const MAX_ATTEMPTS = 6;
const RETRY_STATUS = new Set([429, 500, 502, 503, 504, 529]);

/** A page or block that does not exist, or was not shared with the connection. */
export class NotFoundError extends UserError {}

/** Read-only client for the few Notion endpoints Blockbake needs. */
export class NotionClient {
    /**
     * @param {object} options
     * @param {string} options.token
     * @param {string} [options.baseUrl]
     * @param {{ now: () => number, sleep: (ms: number) => Promise<unknown> }} [options.clock] Tests replace this to avoid waiting.
     */
    constructor({ token, baseUrl = API_URL, clock = { now: Date.now, sleep: (ms) => delay(ms) } }) {
        this.token = token;
        this.baseUrl = baseUrl;
        this.clock = clock;
        this.active = 0;
        /** @type {(() => void)[]} */
        this.waiting = [];
        /** @type {number[]} */
        this.recent = [];
        this.pausedUntil = 0;
        this.requests = 0;
    }

    /** @param {string} id */
    page(id) {
        return this.get(`/v1/pages/${id}`);
    }

    /** @param {string} id */
    block(id) {
        return this.get(`/v1/blocks/${id}`);
    }

    /**
     * All blocks directly inside a page or block.
     * @param {string} id
     * @returns {Promise<any[]>}
     */
    async children(id) {
        const blocks = [];
        let cursor = '';
        do {
            const query = new URLSearchParams({ page_size: '100', ...(cursor ? { start_cursor: cursor } : {}) });
            const result = await this.get(`/v1/blocks/${id}/children?${query}`);
            blocks.push(...result.results);
            cursor = result.has_more ? result.next_cursor : '';
        } while (cursor);
        return blocks;
    }

    /**
     * @param {string} path
     * @returns {Promise<any>}
     */
    async get(path) {
        for (let attempt = 1; ; attempt++) {
            const { response, body, failure } = await this.attempt(path);
            if (response?.ok && body) return body;
            const reason = body?.additional_data?.rate_limit_reason;
            const retry = !response || response.ok || (RETRY_STATUS.has(response.status) && reason !== 'public_api_request_blocked');
            if (!retry || attempt >= MAX_ATTEMPTS) throw explain(response, body, failure);

            const header = Number(response?.headers.get('retry-after') ?? NaN);
            const wait = Number.isFinite(header) ? header * 1000 : Math.min(1000 * 2 ** (attempt - 1), 30_000);
            // A rate limit applies to every request, so all of them should wait.
            if (response?.status === 429 || response?.status === 529) this.pausedUntil = Math.max(this.pausedUntil, this.clock.now() + wait);
            await this.clock.sleep(wait + Math.random() * 250);
        }
    }

    /** @param {string} path */
    async attempt(path) {
        await this.enter();
        try {
            const response = await fetch(this.baseUrl + path, {
                headers: { Authorization: `Bearer ${this.token}`, 'Notion-Version': NOTION_VERSION },
                signal: AbortSignal.timeout(70_000),
            });
            return { response, body: await response.json().catch(() => null) };
        } catch (failure) {
            return { failure };
        } finally {
            this.active--;
            this.waiting.shift()?.();
        }
    }

    /** Waits for a free slot, and for the rate limit to allow another request. */
    async enter() {
        while (this.active >= MAX_AT_ONCE) await new Promise((resolve) => this.waiting.push(() => resolve(undefined)));
        this.active++;
        for (;;) {
            const now = this.clock.now();
            while (this.recent.length && this.recent[0] <= now - 60_000) this.recent.shift();
            const full = this.recent.length >= REQUESTS_PER_MINUTE ? this.recent[0] + 60_000 - now : 0;
            const wait = Math.max(full, this.pausedUntil - now);
            if (wait <= 0) break;
            await this.clock.sleep(wait);
        }
        this.recent.push(this.clock.now());
        this.requests++;
    }
}

/**
 * Turns a failed request into something the user can act on.
 * @param {Response | undefined} response
 * @param {any} body
 * @param {any} failure
 */
function explain(response, body, failure) {
    if (!response) {
        const cause = failure?.cause?.code ?? failure?.name ?? 'unknown error';
        return new UserError(`Could not reach Notion (${cause}).`, 'Check your internet connection and try again.');
    }
    const detail = body?.message ?? `HTTP ${response.status}`;
    if (response.status === 401) {
        return new UserError('Notion did not accept the token.', 'Copy the token from your Notion connection again and update NOTION_TOKEN.');
    }
    if (response.status === 403) {
        return new UserError(`Notion refused access: ${detail}`, 'Check that your Notion connection has the "Read content" capability.');
    }
    if (response.status === 404) {
        return new NotFoundError(`Notion could not find it: ${detail}`, 'Check that the page is shared with your Notion connection.');
    }
    if (response.status === 429) {
        const blocked = body?.additional_data?.rate_limit_reason === 'public_api_request_blocked';
        return new UserError(
            blocked ? "Notion has restricted this connection's access." : 'Notion says there were too many requests.',
            blocked ? 'Contact Notion support.' : 'Wait a few minutes and try again.',
        );
    }
    if (response.status >= 500 || response.ok) {
        return new UserError(`Notion is having trouble right now (HTTP ${response.status}).`, 'Try again later. Nothing on your site has changed.');
    }
    return new UserError(`Notion rejected the request: ${detail}`);
}
