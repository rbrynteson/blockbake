/**
 * @typedef {object} ThemeConfig
 * @property {string} [accent] Link and highlight color, such as '#1f6feb'.
 * @property {'system' | 'serif' | 'mono'} [font]
 * @property {string} [css] Path to a CSS file added after the default styles.
 * @property {string} [header] Path to an HTML file shown at the top of every page.
 * @property {string} [footer] Path to an HTML file shown at the bottom of every page.
 * @property {string} [favicon] Path to an image. Defaults to the home page's icon.
 */

/**
 * @typedef {object} SeoConfig
 * @property {boolean} [indexing] Let search engines list the site. Default true.
 * @property {string} [description] Description of the home page.
 * @property {Record<string, { title?: string, description?: string }>} [pages]
 *   Overrides for single pages, keyed by Notion page ID.
 */

/**
 * @typedef {object} SiteConfig
 * @property {string} [domain] Such as 'example.com'. Required when indexing is on.
 * @property {string} siteName
 * @property {string} [language] Such as 'en'. Default 'en'.
 * @property {string} home Notion link or ID of the home page.
 * @property {Record<string, string>} [slugs] URL path to Notion link or ID.
 * @property {string[]} [exclude] Pages that must never be published, with everything under them.
 * @property {string[]} [include] Pages outside the home page that should be published.
 * @property {'hold' | 'publish'} [newPages] What to do with subpages nobody has approved yet.
 *   'hold' (default) waits for approval. 'publish' puts them online with the next build.
 * @property {Record<string, string>} [menu] Links at the top of every page, such as { 'About': '/about' }.
 * @property {{ text?: string, email?: string, facebook?: string, github?: string, instagram?: string, linkedin?: string, x?: string, youtube?: string }} [social]
 *   Your addresses, shown as icons at the bottom of every page, with optional text in front.
 * @property {ThemeConfig} [theme]
 * @property {SeoConfig} [seo]
 * @property {Record<string, string>} [redirects] Old path to new path.
 * @property {{ maxPageDrop?: number }} [checks]
 */

export { run } from './cli/main.js';
