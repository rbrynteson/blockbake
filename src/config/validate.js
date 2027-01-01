import { existsSync } from 'node:fs';
import path from 'node:path';
import { slugProblem } from '../content/slugs.js';
import { BANNER_TEXT } from '../site/analytics.js';
import { NETWORKS } from '../site/navigation.js';
import { UserError } from '../util/errors.js';
import { parseNotionId } from '../util/ids.js';

/**
 * @typedef {object} LoadedConfig
 * @property {string} domain
 * @property {string} siteName
 * @property {string} language
 * @property {string} home
 * @property {Record<string, string>} slugs Path to page ID.
 * @property {string[]} exclude
 * @property {string[]} include
 * @property {'hold' | 'publish'} newPages
 * @property {Record<string, string>} menu Label to page or web address.
 * @property {{ text: string, links: Record<string, string> }} social Words before the icons, and network to address.
 * @property {{ accent: string, font: string, css?: string, head?: string, header?: string, footer?: string, favicon?: string }} theme
 * @property {{ google: string, cookieBanner: null | (typeof BANNER_TEXT & { links: Record<string, string> }) }} analytics
 * @property {{ indexing: boolean, description: string, author: string, image: string, pages: Record<string, { title?: string, description?: string, author?: string, image?: string }> }} seo
 *   Each image is a web address or the full path of a file.
 * @property {Record<string, string>} redirects
 * @property {{ maxPageDrop: number }} checks
 */

const FIELDS = {
    '': ['domain', 'siteName', 'language', 'home', 'slugs', 'exclude', 'include', 'newPages', 'menu', 'social', 'theme', 'analytics', 'seo', 'redirects', 'checks'],
    theme: ['accent', 'font', 'css', 'head', 'header', 'footer', 'favicon'],
    analytics: ['google', 'cookieBanner'],
    seo: ['indexing', 'description', 'author', 'image', 'pages'],
    checks: ['maxPageDrop'],
};

const ID_HELP = 'In Notion, open the page, choose Share, then Copy link, and paste that link here.';

/**
 * Checks everything at once, so the user sees every problem in one go.
 * @param {any} raw
 * @param {string} siteDir
 * @returns {LoadedConfig}
 */
export function validateConfig(raw, siteDir) {
    if (!isObject(raw)) {
        throw new UserError(
            'The config file does not export any settings.',
            'It should contain "export default { ... };".',
        );
    }
    /** @type {string[]} */
    const problems = [];
    const fail = (field, problem, fix) => problems.push(`${field}: ${problem} ${fix}`);

    for (const [group, known] of Object.entries(FIELDS)) {
        const value = group ? raw[group] : raw;
        if (value === undefined) continue;
        if (!isObject(value)) {
            fail(group, 'should be a group of settings.', 'Write it as { ... }.');
            continue;
        }
        for (const key of Object.keys(value)) {
            if (known.includes(key)) continue;
            const name = group ? `${group}.${key}` : key;
            fail(name, 'is not a setting Blockbake knows.', `Check the spelling. Choices here: ${known.join(', ')}.`);
        }
    }

    const text = (value, field, fallback) => {
        if (value === undefined) return fallback;
        if (typeof value === 'string') return value.trim();
        fail(field, 'should be text.', 'Put it in quotes.');
        return fallback;
    };
    const group = (value, field) => {
        if (value === undefined) return {};
        if (isObject(value)) return value;
        if (!(field in FIELDS)) fail(field, 'should be a list of pairs.', 'Write it as { ... }.');
        return {};
    };
    const id = (value, field) => {
        const parsed = parseNotionId(value);
        if (!parsed) fail(field, `"${value}" is not a Notion link or page ID.`, ID_HELP);
        return parsed;
    };
    const idList = (value, field) => {
        if (value === undefined) return [];
        if (!Array.isArray(value)) {
            fail(field, 'should be a list.', "Write it as ['...', '...'].");
            return [];
        }
        return value.map((item, index) => id(item, `${field}[${index}]`)).filter((item) => item !== null);
    };

    const siteName = text(raw.siteName, 'siteName', '');
    if (!siteName) fail('siteName', 'is missing.', "Add a line such as siteName: 'My Site'.");

    const language = text(raw.language, 'language', 'en');
    if (!isLanguage(language)) fail('language', `"${language}" is not a language code.`, "Use one such as 'en' or 'es'.");

    let home = null;
    if (raw.home === undefined || raw.home === '' || raw.home === 'YOUR_HOME_PAGE_ID') {
        fail('home', 'is missing.', ID_HELP);
    } else {
        home = id(raw.home, 'home');
    }

    const seoRaw = group(raw.seo, 'seo');
    const indexing = seoRaw.indexing ?? true;
    if (typeof indexing !== 'boolean') fail('seo.indexing', 'should be true or false.', 'Remove any quotes.');

    const domain = text(raw.domain, 'domain', '').toLowerCase();
    if (domain && !/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}$/.test(domain)) {
        fail('domain', `"${domain}" is not a domain name.`, "Write only the name, such as 'example.com', without https:// or slashes.");
    }
    if (!domain && indexing === true) {
        fail('domain', 'is missing.', "Add your domain, or set seo.indexing to false while you use a test address.");
    }

    /** @type {Record<string, string>} */
    const slugs = {};
    const slugPages = new Map();
    const slugPaths = new Set();
    for (const [slug, value] of Object.entries(group(raw.slugs, 'slugs'))) {
        const field = `slugs['${slug}']`;
        const problem = slugProblem(slug);
        if (problem) fail(field, problem, "Use something like '/about'.");
        const pageId = id(value, field);
        if (!pageId || problem) continue;
        if (slugPaths.has(slug.toLowerCase())) fail(field, 'is listed twice.', 'Keep one of them.');
        if (slugPages.has(pageId)) {
            fail(field, `points at the same page as ${slugPages.get(pageId)}.`, 'Keep one, and add the other to redirects.');
        }
        if (pageId === home) fail(field, 'points at the home page, which is always at "/".', 'Remove this line.');
        slugPaths.add(slug.toLowerCase());
        slugPages.set(pageId, slug);
        slugs[slug] = pageId;
    }

    const exclude = idList(raw.exclude, 'exclude');
    const include = idList(raw.include, 'include');
    if (home && exclude.includes(home)) fail('exclude', 'contains the home page.', 'Remove it from the list.');
    for (const pageId of exclude) {
        if (include.includes(pageId)) fail('exclude', `contains ${pageId}, which is also in include.`, 'Keep it in one of them.');
        if (slugPages.has(pageId)) fail('exclude', `contains the page used by slugs['${slugPages.get(pageId)}'].`, 'Remove it from one of them.');
    }

    const newPages = raw.newPages ?? 'hold';
    if (!['hold', 'publish'].includes(newPages)) fail('newPages', `"${newPages}" is not a choice.`, "Use 'hold' or 'publish'.");

    const links = (list, name) => {
        /** @type {Record<string, string>} */
        const found = {};
        for (const [key, value] of Object.entries(group(list, name))) {
            const field = `${name}['${key}']`;
            const label = key.trim();
            const target = text(value, field, '');
            if (!label) fail(field, 'has no name.', "Write it as 'Calendar': '/calendar'.");
            else if (/^\/(?!\/)\S*$/.test(target) || isWebAddress(target)) found[label] = target;
            else if (parseNotionId(target)) found[label] = `/${parseNotionId(target)}`;
            else if (typeof value === 'string') fail(field, `"${target}" is not a page or web address.`, "Use something like '/calendar' or a Notion link.");
        }
        return found;
    };
    const menu = links(raw.menu, 'menu');

    /** @type {LoadedConfig['social']} */
    const social = { text: '', links: {} };
    for (const [network, value] of Object.entries(group(raw.social, 'social'))) {
        const field = `social.${network}`;
        const address = text(value, field, '');
        if (network === 'text') social.text = address;
        else if (!Object.hasOwn(NETWORKS, network)) fail(field, 'is not a network Blockbake knows.', `Choices here: text, ${Object.keys(NETWORKS).join(', ')}.`);
        else if (network === 'email') {
            const email = address.replace(/^mailto:/i, '');
            if (/^[^\s@<>"?&#%]+@[^\s@<>"?&#%]+\.[^\s@<>"?&#%]+$/.test(email)) social.links.email = `mailto:${email}`;
            else if (typeof value === 'string') fail(field, `"${address}" is not an email address.`, "Write it as 'name@example.com'.");
        } else if (isWebAddress(address)) social.links[network] = address;
        else if (typeof value === 'string') fail(field, `"${address}" is not a web address.`, 'Use the full link to your profile, starting with https://.');
    }

    const themeRaw = group(raw.theme, 'theme');
    const accent = text(themeRaw.accent, 'theme.accent', '#1f6feb');
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(accent)) {
        fail('theme.accent', `"${accent}" is not a color code.`, "Use a code such as '#1f6feb'.");
    }
    const font = themeRaw.font ?? 'system';
    if (!['system', 'serif', 'mono'].includes(font)) fail('theme.font', `"${font}" is not a choice.`, "Use 'system', 'serif' or 'mono'.");
    /** @type {any} */
    const theme = { accent, font };
    for (const name of ['css', 'head', 'header', 'footer', 'favicon']) {
        const value = text(themeRaw[name], `theme.${name}`, '');
        if (!value) continue;
        theme[name] = path.resolve(siteDir, value);
        if (!existsSync(theme[name])) fail(`theme.${name}`, `there is no file at ${value}.`, 'Create it, or remove this line.');
    }
    if (theme.favicon && !/\.(svg|png|ico)$/i.test(theme.favicon)) {
        fail('theme.favicon', 'is not a supported image.', 'Use an .svg, .png or .ico file.');
    }

    const analyticsRaw = group(raw.analytics, 'analytics');
    const google = text(analyticsRaw.google, 'analytics.google', '');
    if (google && !/^G-[A-Z0-9]{4,20}$/.test(google)) {
        fail('analytics.google', `"${google}" is not a Measurement ID.`, "It looks like 'G-XXXXXXXXXX'. Find it in Google Analytics under Admin, Data streams.");
    }

    /** @type {LoadedConfig['analytics']['cookieBanner']} */
    let cookieBanner = null;
    const bannerRaw = analyticsRaw.cookieBanner ?? false;
    if (bannerRaw === true || isObject(bannerRaw)) {
        const words = { ...BANNER_TEXT };
        for (const key of Object.keys(bannerRaw)) {
            const field = `analytics.cookieBanner.${key}`;
            if (Object.hasOwn(words, key)) words[key] = text(bannerRaw[key], field, '') || words[key];
            else if (key !== 'links') fail(field, 'is not a setting Blockbake knows.', `Choices here: ${Object.keys(BANNER_TEXT).join(', ')}, links.`);
        }
        cookieBanner = { ...words, links: links(bannerRaw.links, 'analytics.cookieBanner.links') };
    } else if (bannerRaw !== false) {
        fail('analytics.cookieBanner', 'should be true or false.', 'Remove any quotes, or write your own words as { text: \'...\' }.');
    }

    const image = (value, field) => {
        const source = text(value, field, '');
        if (!source || isWebAddress(source)) return source;
        const file = path.resolve(siteDir, source);
        if (!existsSync(file)) fail(field, `there is no file at ${source}.`, 'Add the image to your site folder, or use its full web address.');
        return file;
    };

    /** @type {LoadedConfig['seo']['pages']} */
    const seoPages = {};
    for (const [key, value] of Object.entries(group(seoRaw.pages, 'seo.pages'))) {
        const field = `seo.pages['${key}']`;
        const pageId = id(key, field);
        if (!isObject(value)) {
            fail(field, 'should be a group of settings.', "Write it as { title: '...', description: '...' }.");
            continue;
        }
        for (const name of Object.keys(value)) {
            if (!['title', 'description', 'author', 'image'].includes(name)) fail(`${field}.${name}`, 'is not a setting Blockbake knows.', 'Choices here: title, description, author, image.');
        }
        if (pageId) {
            seoPages[pageId] = {
                title: text(value.title, `${field}.title`, undefined),
                description: text(value.description, `${field}.description`, undefined),
                author: text(value.author, `${field}.author`, undefined),
                image: image(value.image, `${field}.image`),
            };
        }
    }

    const seo = {
        indexing,
        description: text(seoRaw.description, 'seo.description', ''),
        author: text(seoRaw.author, 'seo.author', ''),
        image: image(seoRaw.image, 'seo.image'),
        pages: seoPages,
    };

    /** @type {Record<string, string>} */
    const redirects = {};
    for (const [from, to] of Object.entries(group(raw.redirects, 'redirects'))) {
        const field = `redirects['${from}']`;
        if (!/^\/[^\s#?*:]+$/.test(from) || from.startsWith('//')) {
            fail(field, 'the old address is not a path.', "Use something like '/old-page'.");
        } else if (typeof to !== 'string' || !/^(\/(?!\/)|https?:\/\/)\S*$/.test(to)) {
            fail(field, `"${to}" is not a path or web address.`, "Use something like '/new-page'.");
        } else if (from === to) {
            fail(field, 'points at itself.', 'Remove this line.');
        } else {
            redirects[from] = to;
        }
    }

    const maxPageDrop = group(raw.checks, 'checks').maxPageDrop ?? 0.3;
    if (typeof maxPageDrop !== 'number' || !(maxPageDrop >= 0 && maxPageDrop <= 1)) {
        fail('checks.maxPageDrop', 'should be a number from 0 to 1.', 'Use 0.3 to allow a drop of 30%.');
    }

    if (problems.length) {
        throw new UserError(
            `The config needs ${problems.length === 1 ? 'a fix' : `${problems.length} fixes`}:\n${problems.map((line) => `  - ${line}`).join('\n')}`,
        );
    }
    return {
        domain,
        siteName,
        language,
        home: /** @type {string} */ (home),
        slugs,
        exclude,
        include,
        newPages,
        menu,
        social,
        theme,
        analytics: { google, cookieBanner },
        seo,
        redirects,
        checks: { maxPageDrop },
    };
}

/** @param {string} value */
function isWebAddress(value) {
    return /^https?:\/\/\S+$/i.test(value) && URL.canParse(value);
}

/** @param {unknown} value */
function isObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** @param {string} value */
function isLanguage(value) {
    try {
        return Intl.getCanonicalLocales(value).length === 1;
    } catch {
        return false;
    }
}
