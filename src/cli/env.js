import path from 'node:path';
import { parseEnv } from 'node:util';
import { UserError } from '../util/errors.js';
import { readText } from '../util/files.js';

/**
 * Reads the Notion token from the environment, then from .env.
 * @param {string} siteDir
 * @param {Record<string, string | undefined>} env
 * @returns {Promise<string | undefined>}
 */
export async function findToken(siteDir, env) {
    if (env.NOTION_TOKEN?.trim()) return env.NOTION_TOKEN.trim();
    const text = await readText(path.join(siteDir, '.env'));
    return (text && parseEnv(text).NOTION_TOKEN?.trim()) || undefined;
}

/**
 * @param {string} siteDir
 * @param {Record<string, string | undefined>} env
 */
export async function requireToken(siteDir, env) {
    const token = await findToken(siteDir, env);
    if (!token) {
        throw new UserError(
            'There is no Notion token.',
            'Create a connection in Notion with read-only access, then add NOTION_TOKEN=... to the .env file in your site folder.',
        );
    }
    if (/[^\x21-\x7e]/.test(token)) {
        throw new UserError('The Notion token contains a space or an unusual character.', 'Copy it from Notion again and replace the one in .env.');
    }
    return token;
}
