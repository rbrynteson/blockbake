import bookmark from './bookmark.js';
import bulletedListItem from './bulleted_list_item.js';
import callout from './callout.js';
import childPage from './child_page.js';
import code from './code.js';
import columns from './columns.js';
import containers from './containers.js';
import divider from './divider.js';
import file from './file.js';
import headings from './headings.js';
import image from './image.js';
import linkToPage from './link_to_page.js';
import numberedListItem from './numbered_list_item.js';
import paragraph from './paragraph.js';
import quote from './quote.js';
import table from './table.js';
import tableRow from './table_row.js';
import toDo from './to_do.js';
import toggle from './toggle.js';

/**
 * To support another block: add a file like the ones here, then list it below.
 * @typedef {object} BlockType
 * @property {string[]} types Notion block types this file handles.
 * @property {(data: any, n: import('../../notion/normalize.js').Normalizer, block: any) => any} normalize
 *   Picks what to save in content/ from Notion's data. May be async. Return null to leave the block out.
 *   Never save temporary links or people's details.
 * @property {(block: import('../renderer.js').Block, r: import('../renderer.js').Renderer) => string} render
 *   Turns the saved block into HTML. Escape every piece of text.
 * @property {(items: string, first: import('../renderer.js').Block, r: import('../renderer.js').Renderer) => string} [wrap]
 *   Set this when neighbors of the same type belong in one element, such as a list.
 * @property {(block: import('../renderer.js').Block) => boolean} [startsNew]
 *   With wrap: true when this block begins a new group.
 */

/** @type {BlockType[]} */
const all = [
    bookmark,
    bulletedListItem,
    callout,
    childPage,
    code,
    columns,
    containers,
    divider,
    file,
    headings,
    image,
    linkToPage,
    numberedListItem,
    paragraph,
    quote,
    table,
    tableRow,
    toDo,
    toggle,
];

/** @type {Map<string, BlockType>} */
export const blockTypes = new Map(all.flatMap((block) => block.types.map((type) => [type, block])));
