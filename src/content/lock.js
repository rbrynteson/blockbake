import path from 'node:path';
import { UserError } from '../util/errors.js';
import { readText, stableJson, writeFileSafely } from '../util/files.js';
import { parseLock } from './slugs.js';

export const LOCK_FILE = 'blockbake.lock.json';

/**
 * @param {string} siteDir
 * @returns {Promise<import('./slugs.js').LockFile>}
 */
export async function readLock(siteDir) {
    const text = await readText(path.join(siteDir, LOCK_FILE));
    if (text === null) return { version: 1, pages: {}, redirects: {} };
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new UserError(
            `${LOCK_FILE} is damaged.`,
            'Restore the last good copy from Git. It keeps your page addresses stable, so do not delete it.',
        );
    }
    return parseLock(data);
}

/**
 * Saves the lock file, but only when something changed.
 * @param {string} siteDir
 * @param {import('./slugs.js').LockFile} lock
 */
export async function writeLock(siteDir, lock) {
    const file = path.join(siteDir, LOCK_FILE);
    const text = stableJson(lock);
    if ((await readText(file))?.replaceAll('\r\n', '\n') !== text) await writeFileSafely(file, text);
}
