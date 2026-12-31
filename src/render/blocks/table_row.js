/** @type {import('./index.js').BlockType} */
export default {
    types: ['table_row'],
    normalize: (data, n) => ({ cells: data.cells.map((cell) => n.richText(cell)) }),
    // The table draws its own rows, because headers and merged cells depend on the whole table.
    render: () => '',
};
