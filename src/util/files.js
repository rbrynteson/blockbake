import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Folder for temporary files, kept inside the site so renames stay on one drive. */
export const WORK_DIR = '.blockbake';

const BUSY = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);

/**
 * Renames, retrying while Windows reports the target as in use. Virus scanners
 * and file watchers often hold a folder open for a moment.
 * @param {string} from
 * @param {string} to
 */
async function renameWithRetry(from, to) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await rename(from, to);
        } catch (error) {
            if (!BUSY.has(error.code) || attempt >= 7) throw error;
            await new Promise((resolve) => setTimeout(resolve, 25 * 2 ** attempt));
        }
    }
}

/** @param {string} dir */
function remove(dir) {
    return rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/**
 * Creates an empty temporary folder inside the site.
 * @param {string} siteDir
 * @param {string} name
 */
export async function makeTempDir(siteDir, name) {
    const dir = path.join(siteDir, WORK_DIR, `${name}-${randomBytes(4).toString('hex')}`);
    await mkdir(dir, { recursive: true });
    return dir;
}

/**
 * Swaps a finished folder into place. The old folder survives any failure.
 * @param {string} siteDir
 * @param {string} tempDir
 * @param {string} name Folder to replace, such as 'content'.
 */
export async function replaceDir(siteDir, tempDir, name) {
    const target = path.join(siteDir, name);
    const previous = path.join(siteDir, WORK_DIR, `${name}-previous`);
    const hadTarget = existsSync(target);
    if (hadTarget) {
        await remove(previous);
        await renameWithRetry(target, previous);
    }
    try {
        await renameWithRetry(tempDir, target);
    } catch (error) {
        if (hadTarget) await renameWithRetry(previous, target);
        throw error;
    }
    await remove(previous);
}

/**
 * Puts a folder back if an earlier run was killed halfway through replaceDir.
 * @param {string} siteDir
 * @param {string} name
 */
export async function recoverDir(siteDir, name) {
    const target = path.join(siteDir, name);
    const previous = path.join(siteDir, WORK_DIR, `${name}-previous`);
    if (!existsSync(target) && existsSync(previous)) await renameWithRetry(previous, target);
}

/** @param {string} dir */
export async function discardDir(dir) {
    await remove(dir);
}

/** @param {unknown} value */
function sortKeys(value) {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(
        Object.keys(value)
            .sort()
            .filter((key) => value[key] !== undefined)
            .map((key) => [key, sortKeys(value[key])]),
    );
}

/**
 * JSON with keys in a fixed order, so equal data always gives equal files.
 * @param {unknown} value
 */
export function stableJson(value) {
    return `${JSON.stringify(sortKeys(value), null, 2)}\n`;
}

/**
 * Writes a file in one step, so a crash cannot leave half of it.
 * @param {string} file
 * @param {string} text
 */
export async function writeFileSafely(file, text) {
    const temp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
    await writeFile(temp, text);
    try {
        await renameWithRetry(temp, file);
    } catch (error) {
        await rm(temp, { force: true });
        throw error;
    }
}

/**
 * Reads a text file, dropping the byte order mark some Windows editors add.
 * @param {string} file
 * @returns {Promise<string | null>} null when the file does not exist.
 */
export async function readText(file) {
    try {
        return (await readFile(file, 'utf8')).replace(/^\uFEFF/, '');
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}
