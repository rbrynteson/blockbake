import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { UserError } from '../util/errors.js';
import { validateConfig } from './validate.js';

export const CONFIG_FILE = 'blockbake.config.mjs';

let loads = 0;

/**
 * Loads, checks and fills in the site's config.
 * @param {string} siteDir
 * @returns {Promise<import('./validate.js').LoadedConfig>}
 */
export async function loadConfig(siteDir) {
    const file = path.join(siteDir, CONFIG_FILE);
    if (!existsSync(file)) {
        throw new UserError(
            `There is no ${CONFIG_FILE} in ${siteDir}.`,
            'Run "npx blockbake init" there first, or point to the right folder with --site.',
        );
    }
    let module;
    try {
        // The changing query makes "dev" see edits instead of Node's cached copy.
        const version = `${statSync(file).mtimeMs}-${loads++}`;
        module = await import(`${pathToFileURL(file).href}?v=${version}`);
    } catch (error) {
        throw new UserError(
            `${CONFIG_FILE} could not be read: ${error.message}`,
            'This is usually a missing comma, quote or bracket near your last edit.',
        );
    }
    return validateConfig(module.default, siteDir);
}
