/** @type {import('blockbake').SiteConfig} */
export default {
    siteName: 'Maple Street Garden',
    home: '5a3b1e51700000000000000000000001',

    slugs: {
        '/calendar': '5a3b1e51700000000000000000000003',
    },

    // A draft that must stay off the site.
    exclude: ['5a3b1e51700000000000000000000005'],

    theme: {
        accent: '#2f7d4f',
    },

    seo: {
        indexing: false,
    },
};
