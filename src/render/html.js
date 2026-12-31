const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/**
 * Makes text safe inside HTML and inside quoted attributes.
 * @param {unknown} text
 */
export function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

/**
 * Builds an attribute list. Skips undefined, null, false and empty classes.
 * @param {Record<string, string | number | boolean | null | undefined>} values
 */
export function attributes(values) {
    let html = '';
    for (const [name, value] of Object.entries(values)) {
        if (value === undefined || value === null || value === false) continue;
        if (name === 'class' && value === '') continue;
        html += value === true ? ` ${name}` : ` ${name}="${escapeHtml(value)}"`;
    }
    return html;
}

const COLORS = new Set(['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red']);

/**
 * CSS class for a Notion color such as "red" or "red_background".
 * @param {string | undefined} color
 */
export function colorClass(color) {
    if (!color) return '';
    const name = color.replace(/_background$/, '');
    if (!COLORS.has(name)) return '';
    return name === color ? `text-${name}` : `bg-${name}`;
}

/** @param {(string | false | undefined)[]} names */
export function classes(...names) {
    return names.filter(Boolean).join(' ');
}
