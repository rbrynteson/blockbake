import { loadConfig } from '../config/load.js';
import { buildSite, OUTPUT_DIR } from '../site/build.js';

export const options = {};

/** @param {import('./main.js').CommandContext} context */
export default async function build({ siteDir, print }) {
    const config = await loadConfig(siteDir);
    printBuild(await buildSite(siteDir, config), print);
}

/**
 * @param {Awaited<ReturnType<typeof buildSite>>} result
 * @param {(line?: string) => void} print
 */
export function printBuild({ pages, warnings, largest }, print) {
    print(`Built ${pages.length} page${pages.length === 1 ? '' : 's'} into ${OUTPUT_DIR}/.`);
    print(`Heaviest page before images: ${(largest.bytes / 1024).toFixed(1)} KB compressed (${largest.path}).`);
    warnings.print(print);
}
