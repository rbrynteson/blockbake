import { checkSite } from '../check/check.js';
import { loadConfig } from '../config/load.js';
import { UserError } from '../util/errors.js';
import { findToken } from './env.js';

export const options = {};

/** @param {import('./main.js').CommandContext} context */
export default async function check({ siteDir, print, env }) {
    const config = await loadConfig(siteDir);
    const { problems, pages, files } = await checkSite(siteDir, config, await findToken(siteDir, env));
    if (problems.length) {
        throw new UserError(
            `Found ${problems.length} problem${problems.length === 1 ? '' : 's'}, so this should not go online yet:\n${problems.map((line) => `  - ${line}`).join('\n')}`,
        );
    }
    print(`All checks passed: ${pages} page${pages === 1 ? '' : 's'}, ${files} files.`);
}
