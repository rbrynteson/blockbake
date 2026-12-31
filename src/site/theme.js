import { readFile } from 'node:fs/promises';
import { readText } from '../util/files.js';

const FONTS = {
    system: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    serif: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif',
    mono: 'ui-monospace, "Cascadia Code", "Source Code Pro", Menlo, Consolas, monospace',
};

/**
 * One stylesheet: the user's choices, the default theme, then their own CSS.
 * @param {import('../config/validate.js').LoadedConfig['theme']} theme
 */
export async function buildStylesheet(theme) {
    const base = await readFile(new URL('../../theme/default.css', import.meta.url), 'utf8');
    const custom = theme.css ? await readText(theme.css) : '';
    const choices = `:root{--accent-choice:${theme.accent};--font:${FONTS[theme.font]}}`;
    return `${choices}\n${compact(base)}\n${custom ?? ''}`.trim() + '\n';
}

/**
 * Drops comments and indentation from our own stylesheet. It has no strings that this would harm.
 * @param {string} css
 */
function compact(css) {
    return css
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s*\n\s*/g, '\n')
        .trim();
}
