import { attributes, classes, colorClass, escapeHtml } from './html.js';

/**
 * A piece of text in one style, as saved in content/.
 * @typedef {object} Span
 * @property {string} [text]
 * @property {true} [bold]
 * @property {true} [italic]
 * @property {true} [strikethrough]
 * @property {true} [underline]
 * @property {true} [code]
 * @property {true} [equation]
 * @property {string} [color]
 * @property {string} [url]
 * @property {string} [page] Page the text links to.
 * @property {string} [anchor]
 * @property {true} [dropped] The link was unsafe and has been removed.
 * @property {'page' | 'database'} [mention] The title is looked up when building, never saved.
 * @property {{ start: string, end?: string }} [date]
 */

/** Shown in place of the title of a page that is not on the site. */
export const HIDDEN_PAGE = 'private page';

/**
 * @param {Span[]} spans
 * @param {import('./renderer.js').Renderer} r
 * @param {{ id?: string }} [block] For warnings.
 */
export function renderRichText(spans, r, block) {
    let html = '';
    let openHref = null;
    for (const span of spans) {
        const { inner, href } = renderSpan(span, r, block);
        if (!inner) continue;
        // Notion splits a link wherever the style changes. Join it back into one.
        if (href !== openHref) {
            if (openHref !== null) html += '</a>';
            if (href !== null) html += `<a${attributes({ href })}>`;
            openHref = href;
        }
        html += inner;
    }
    return openHref === null ? html : `${html}</a>`;
}

/**
 * @param {Span} span
 * @param {import('./renderer.js').Renderer} r
 * @param {{ id?: string }} [block]
 * @returns {{ inner: string, href: string | null }}
 */
function renderSpan(span, r, block) {
    const text = spanText(span, r);
    let href = null;
    if (span.dropped) {
        r.warn(`The link on "${text}" is not a web, email or phone link, so only its text is shown.`, block);
    } else if (span.mention && !(span.page && r.page(span.page))) {
        r.warn(`Mentions a page that is not published, shown as "${HIDDEN_PAGE}".`, block);
    } else if (span.page || span.url) {
        href = r.href(span);
        if (href === null) r.warn(`"${text}" links to a page that is not published, so only its text is shown.`, block);
    }
    if (span.equation) r.warn('Equations are not supported yet, so the formula is shown as text.', block);

    let inner = escapeHtml(text).replace(/\r?\n/g, '<br>');
    if (span.code || span.equation) inner = `<code>${inner}</code>`;
    if (span.bold) inner = `<strong>${inner}</strong>`;
    if (span.italic) inner = `<em>${inner}</em>`;
    if (span.underline) inner = `<u>${inner}</u>`;
    if (span.strikethrough) inner = `<s>${inner}</s>`;
    const color = colorClass(span.color);
    if (color && inner) inner = `<span${attributes({ class: classes(color) })}>${inner}</span>`;
    return { inner, href };
}

/**
 * @param {Span} span
 * @param {import('./renderer.js').Renderer} r
 */
function spanText(span, r) {
    if (span.mention) return (span.page && r.page(span.page)?.title) || HIDDEN_PAGE;
    if (span.date) return formatDate(span.date, r.language);
    return span.text ?? '';
}

/**
 * The text without any styling, for titles, alt text and descriptions.
 * @param {Span[] | undefined} spans
 * @param {import('./renderer.js').Renderer} r
 */
export function plainText(spans, r) {
    return (spans ?? []).map((span) => spanText(span, r)).join('').replace(/\s+/g, ' ').trim();
}

/**
 * @param {{ start: string, end?: string }} date
 * @param {string} language
 */
export function formatDate({ start, end }, language) {
    return [start, end].filter(Boolean).map((value) => formatOne(/** @type {string} */ (value), language)).join(' – ');
}

/**
 * Shows the clock time written in Notion, whatever time zone the build runs in.
 * @param {string} value
 * @param {string} language
 */
function formatOne(value, language) {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/);
    if (!match) return value;
    const time = match[2];
    const date = new Date(`${match[1]}T${time ?? '00:00'}:00Z`);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(language, {
        dateStyle: 'long',
        ...(time ? { timeStyle: 'short' } : {}),
        timeZone: 'UTC',
    }).format(date);
}
