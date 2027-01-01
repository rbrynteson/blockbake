/** @type {import('blockbake').SiteConfig} */
export default {
    siteName: __SITE_NAME__,
    language: 'en',

    // Your own domain, such as 'example.com'. Leave it empty while you use a test address.
    domain: '',

    // The Notion link to your home page. Every page under it becomes part of the site.
    home: __HOME__,

    // Optional. Pages not listed here get an address from their title.
    slugs: {
        // '/about': 'https://app.notion.com/p/...',
    },

    // Pages that must never be published, along with everything under them.
    exclude: [],

    // Pages outside the home page that should be published too.
    include: [],

    // 'hold' keeps new Notion pages off the site until you approve them.
    // 'publish' puts them online with the next build, including unfinished drafts.
    newPages: 'hold',

    // Links at the top of every page, in this order. Keep it short.
    menu: {
        // 'About': '/about',
    },

    // Icons at the bottom of every page.
    // Choices: email, facebook, github, instagram, linkedin, x, youtube.
    social: {
        // text: 'Connect with us',
        // instagram: 'https://www.instagram.com/your-name/',
    },

    theme: {
        accent: '#1f6feb',
        font: 'system', // or 'serif' or 'mono'
        // css: './custom.css',
        // head: './head.html',
        // header: './header.html',
        // footer: './footer.html',
    },

    analytics: {
        // google: 'G-XXXXXXXXXX',
        // cookieBanner: true,
    },

    seo: {
        // Change to true when the site is ready for search engines. This needs a domain.
        indexing: false,
        description: '',
        // author: 'Your Name',
        // image: './share.png',
        pages: {
            // 'NOTION_PAGE_ID': { title: '...', description: '...', author: '...', image: './photo.jpg' },
        },
    },

    redirects: {
        // '/old-page': '/new-page',
    },

    checks: {
        // Stop if this share of pages disappears at once. 0.3 means 30%.
        maxPageDrop: 0.3,
    },
};
