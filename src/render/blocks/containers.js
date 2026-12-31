/** Shown as plain, stacked content for now, because losing it would be worse. */
const NAMES = { column_list: 'Columns', tab: 'Tabs' };

/** @type {import('./index.js').BlockType} */
export default {
    types: ['column_list', 'column', 'synced_block', 'tab'],
    normalize: () => ({}),
    render(block, r) {
        // Synced content looks the same either way, so only layout changes are worth a warning.
        if (block.type === 'column_list' || block.type === 'tab') {
            r.warn(`${NAMES[block.type]} are not supported yet, so the content is stacked.`, block);
        }
        return r.blocks(block.children);
    },
};
