const BARE_ID = /^[0-9a-f]{32}$/;
const DASHED_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Reads a Notion ID from a bare ID, a dashed ID or a Notion link.
 * @param {unknown} value
 * @returns {string | null} 32 lowercase hex characters, or null.
 */
export function parseNotionId(value) {
    if (typeof value !== 'string') return null;
    const text = value.trim().toLowerCase();
    if (BARE_ID.test(text)) return text;
    if (DASHED_ID.test(text)) return text.replaceAll('-', '');
    if (!/^https?:\/\//.test(text)) return null;
    return idFromPath(text.split(/[?#]/)[0]);
}

/**
 * Finds the ID at the end of a path such as /Tournament-Calendar-1b3b...
 * @param {string} path
 * @returns {string | null}
 */
export function idFromPath(path) {
    const last = path.toLowerCase().replace(/\/+$/, '').split('/').pop() ?? '';
    if (DASHED_ID.test(last)) return last.replaceAll('-', '');
    const match = last.match(/(?:^|-)([0-9a-f]{32})$/);
    return match ? match[1] : null;
}

/** @param {string} id */
export function dashedId(id) {
    return id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/**
 * Link that opens a page, or one block on it, in Notion.
 * @param {string} pageId
 * @param {string} [blockId]
 */
export function notionLink(pageId, blockId) {
    return `https://app.notion.com/p/${pageId}${blockId ? `#${blockId}` : ''}`;
}
