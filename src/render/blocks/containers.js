/** @type {import('./index.js').BlockType} */
export default {
    types: ['synced_block', 'tab'],
    normalize: () => ({}),
    render(block, r) {
        // Shown as plain, stacked content for now, because losing it would be worse.
        if (block.type === 'tab') r.warn('Tabs are not supported yet, so the content is stacked.', block);
        return r.blocks(block.children);
    },
};
