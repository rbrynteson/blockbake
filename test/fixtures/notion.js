/** Builds objects shaped like Notion's API responses. All content is invented. */

let count = 0;
/** Notion returns IDs with dashes. */
export function dashed(id) {
    return id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

const PERSON = { object: 'user', id: 'person-id-that-must-not-be-saved' };

export function text(content, { link, color = 'default', ...styles } = {}) {
    return {
        type: 'text',
        text: { content, link: link ? { url: link } : null },
        annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color, ...styles },
        plain_text: content,
        href: link ?? null,
    };
}

export function mention(type, value, plain, href = null) {
    return { ...text(plain), type: 'mention', text: undefined, mention: { type, [type]: value }, href };
}

const rich = (value) => (value === undefined ? [] : Array.isArray(value) ? value : [typeof value === 'string' ? text(value) : value]);

export function block(type, data = {}, children = [], id) {
    return {
        object: 'block',
        id: dashed(id ?? (0xb10c000000 + ++count).toString(16).padStart(32, '0')),
        parent: { type: 'page_id' },
        created_time: '2026-09-01T10:00:00.000Z',
        last_edited_time: '2026-09-01T10:00:00.000Z',
        created_by: PERSON,
        last_edited_by: PERSON,
        has_children: children.length > 0,
        in_trash: false,
        type,
        [type]: data,
        children,
    };
}

/** Any block whose main content is text. */
export function textBlock(type, value, { children = [], id, ...data } = {}) {
    return block(type, { rich_text: rich(value), color: 'default', ...data }, children, id);
}

export const p = (value, options) => textBlock('paragraph', value, options);
export const h = (level, value, options) => textBlock(`heading_${level}`, value, { is_toggleable: false, ...options });
export const li = (value, options) => textBlock('bulleted_list_item', value, options);
export const oli = (value, options) => textBlock('numbered_list_item', value, options);
export const childPage = (id, title) => ({ ...block('child_page', { title }, [], id), has_children: true });
export const hosted = (name) => ({ type: 'file', file: { url: `hosted:${name}`, expiry_time: 'filled in by the server' } });
export const image = (name, caption, options = {}) => block('image', { ...hosted(name), caption: rich(caption) }, [], options.id);
export const table = (rows, data = {}) =>
    block(
        'table',
        { table_width: rows[0].length, has_column_header: true, has_row_header: false, merged_cells: [], ...data },
        rows.map((cells) => block('table_row', { cells: cells.map(rich) })),
    );

export function page(id, title, blocks, { emoji, ...extra } = {}) {
    return {
        object: 'page',
        id: dashed(id),
        created_time: '2026-08-15T10:00:00.000Z',
        last_edited_time: '2026-09-01T10:00:00.000Z',
        created_by: PERSON,
        last_edited_by: PERSON,
        icon: emoji ? { type: 'emoji', emoji } : null,
        cover: null,
        in_trash: false,
        url: `https://app.notion.com/p/${title.replaceAll(' ', '-')}-${id}`,
        properties: { title: { id: 'title', type: 'title', title: [text(title)] } },
        blocks,
        ...extra,
    };
}
