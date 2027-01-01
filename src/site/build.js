import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { readImageInfo } from '../content/image-info.js';
import { readLock, writeLock } from '../content/lock.js';
import { assignSlugs } from '../content/slugs.js';
import { stripDetails } from '../content/strip-details.js';
import { CONTENT_DIR, readContent, withoutExcluded } from '../content/store.js';
import { attributes, escapeHtml } from '../render/html.js';
import { Renderer } from '../render/renderer.js';
import { UserError } from '../util/errors.js';
import { discardDir, makeTempDir, readText, replaceDir } from '../util/files.js';
import { Warnings } from '../util/warnings.js';
import { cookieBanner, googleAnalytics } from './analytics.js';
import { emojiFavicon, headers, redirects, robots, sitemap } from './extras.js';
import { resolveMenu } from './navigation.js';
import { renderDocument } from './shell.js';
import { buildStylesheet } from './theme.js';

export const OUTPUT_DIR = 'dist';

/**
 * @param {string} urlPath Such as "/" or "/about".
 */
export function fileForPath(urlPath) {
    return urlPath === '/' ? 'index.html' : `${urlPath.slice(1)}.html`;
}

/**
 * Turns content/ into dist/. Never contacts Notion.
 * @param {string} siteDir
 * @param {import('../config/validate.js').LoadedConfig} config
 */
export async function buildSite(siteDir, config) {
    const pages = withoutExcluded(await readContent(siteDir), config.exclude);
    if (!pages.some((page) => page.id === config.home)) {
        throw new UserError(
            pages.length ? 'The downloaded content does not include the home page in the config.' : 'There is no content to build yet.',
            'Run "npx blockbake pull" first.',
        );
    }
    const { paths, lock } = assignSlugs(pages, config, await readLock(siteDir));
    const warnings = new Warnings();
    /** @type {import('../render/renderer.js').RenderSite} */
    const site = {
        language: config.language,
        domain: config.domain,
        pages: new Map(pages.map((page) => [page.id, page])),
        paths,
        excluded: new Set(config.exclude),
        warnings,
    };

    const out = await makeTempDir(siteDir, OUTPUT_DIR);
    try {
        const write = async (name, data) => {
            const file = path.join(out, name);
            await mkdir(path.dirname(file), { recursive: true });
            await writeFile(file, data);
        };
        const css = await buildStylesheet(config.theme);
        const stylesheet = `/assets/style.${createHash('sha256').update(css).digest('hex').slice(0, 10)}.css`;
        await write(stylesheet, css);

        const home = /** @type {import('../render/renderer.js').SavedPage} */ (site.pages.get(config.home));
        const media = new Set();
        const downloads = new Map();
        const favicon = await writeFavicon(config, home, write, media);
        for (const [setting, file, values] of /** @type {const} */ ([['menu', 'header', config.menu], ['social', 'footer', config.social.links]])) {
            if (!config.theme[file] || !Object.keys(values).length) continue;
            warnings.add({ message: `"${setting}" is not shown, because theme.${file} replaces it.` });
        }
        if (config.analytics.google && !config.domain) {
            warnings.add({ message: 'Google Analytics is off until you add your domain to the config.' });
        }
        const shareImage = shareImages(write);
        const defaultImage = await shareImage(config.seo.image);
        const head = (config.theme.head && (await readText(config.theme.head))) || '';
        const banner = config.analytics.cookieBanner;
        if (banner && !config.analytics.google) {
            warnings.add({ message: 'The cookie banner is not shown, because Google Analytics is not set up.' });
        }
        const shell = {
            cookies: banner ? cookieBanner(config, resolveMenu(banner.links, config, paths, lock, warnings)) : '',
            head: `${googleAnalytics(config)}\n${head}`,
            config,
            menu: config.theme.header ? [] : resolveMenu(config.menu, config, paths, lock, warnings),
            stylesheet,
            favicon,
            header: (config.theme.header && (await readText(config.theme.header))) || '',
            footer: (config.theme.footer && (await readText(config.theme.footer))) || '',
        };

        let largest = { path: '/', bytes: 0 };
        for (const page of pages) {
            const urlPath = /** @type {string} */ (paths.get(page.id));
            const renderer = new Renderer(site, page);
            const seo = config.seo.pages[page.id] ?? {};
            const html = renderDocument(shell, {
                title: seo.title || page.title,
                description: seo.description || (page.id === config.home && config.seo.description) || firstText(page, renderer),
                path: urlPath,
                author: seo.author || config.seo.author,
                image: (await shareImage(seo.image)) || firstImage(page) || defaultImage,
                cover: renderCover(page, renderer),
                body: renderBody(page, renderer),
            });
            for (const name of renderer.mediaUsed) media.add(name);
            for (const [file, name] of renderer.filesUsed) downloads.set(file, name);
            await write(fileForPath(urlPath), html);
            const bytes = gzipSync(html).length;
            if (bytes > largest.bytes) largest = { path: urlPath, bytes };
        }
        const missing = '<h1>Page not found</h1>\n<p>This page does not exist or has moved. <a href="/">Go to the home page</a>.</p>';
        await write('404.html', renderDocument(shell, { title: 'Page not found', noindex: true, body: missing }));

        for (const name of media) downloads.set(`media/${name}`, name);
        for (const [file, name] of downloads) {
            const target = path.join(out, file);
            await mkdir(path.dirname(target), { recursive: true });
            await copyFile(path.join(siteDir, CONTENT_DIR, 'media', name), target).catch((error) => {
                if (error.code !== 'ENOENT') throw error;
                throw new UserError(`The file ${name} is missing from content/media.`, 'Run "npx blockbake pull" to download it again.');
            });
        }

        const listed = pages.map((page) => ({ ...page, path: /** @type {string} */ (paths.get(page.id)) }));
        const redirectFile = redirects({ configured: config.redirects, lock, pages: listed });
        if (redirectFile.dropped) {
            warnings.add({ message: `${redirectFile.dropped} redirects from old Notion addresses were left out, because Cloudflare allows 2,000.` });
        }
        await write('_redirects', redirectFile.text);
        await write('_headers', headers(config.seo.indexing));
        await write('robots.txt', robots(config));
        if (config.seo.indexing) await write('sitemap.xml', sitemap(config.domain, listed));

        await replaceDir(siteDir, out, OUTPUT_DIR);
        await writeLock(siteDir, lock);
        return { pages: listed, warnings, largest: { ...largest, bytes: largest.bytes + gzipSync(css).length } };
    } catch (error) {
        await discardDir(out);
        throw error;
    }
}

/**
 * @param {import('../render/renderer.js').SavedPage} page
 * @param {Renderer} r
 */
function renderCover(page, r) {
    if (!page.cover) return '';
    const src = 'media' in page.cover ? r.media(page.cover.media) : page.cover.url;
    const { width, height } = /** @type {any} */ (page.cover);
    return src ? `<img${attributes({ class: 'cover', src, alt: '', width, height })}>` : '';
}

/**
 * @param {import('../render/renderer.js').SavedPage} page
 * @param {Renderer} r
 */
function renderBody(page, r) {
    return `${r.icon(page.icon, 'page-icon')}<h1>${escapeHtml(page.title)}</h1>\n${r.blocks(page.blocks)}`;
}

/**
 * The first real sentence on the page, for search results and link previews.
 * Short lines are often a byline or a date, so they are only used when there is nothing longer.
 * @param {import('../render/renderer.js').SavedPage} page
 * @param {Renderer} r
 */
function firstText(page, r) {
    const texts = page.blocks
        .filter((block) => ['paragraph', 'callout', 'quote'].includes(block.type))
        .map((block) => r.plainText(block.text).replace(/\s+/g, ' ').trim());
    const text = texts.find((item) => item.length >= 50) ?? texts.find((item) => item.length >= 20);
    return text && text.length > 160 ? `${text.slice(0, 159).replace(/\s+\S*$/, '')}…` : text;
}

/**
 * Publishes the images chosen in the config for link previews, each one once.
 * @param {(name: string, data: Buffer) => Promise<void>} write
 */
function shareImages(write) {
    /** @type {Map<string, string>} */
    const done = new Map();
    /** @param {string | undefined} source A web address or a file. */
    return async (source) => {
        if (!source || /^https?:/i.test(source)) return source;
        const saved = done.get(source);
        if (saved) return saved;
        const data = await readFile(source);
        const info = readImageInfo(data);
        if (!info || !['gif', 'jpg', 'png', 'webp'].includes(info.extension)) {
            throw new UserError(`${path.basename(source)} can't be used as a share image.`, 'Use a PNG, JPG, WebP or GIF file.');
        }
        const clean = stripDetails(data, info.extension, info.orientation);
        const name = `/media/share-${createHash('sha256').update(clean).digest('hex').slice(0, 16)}.${info.extension}`;
        await write(name, clean);
        done.set(source, name);
        return name;
    };
}

/** @param {import('../render/renderer.js').SavedPage} page */
function firstImage(page) {
    const image = [page.cover, ...page.blocks.filter((block) => block.type === 'image')].find((item) => item && 'media' in item);
    const name = image && /** @type {any} */ (image).media;
    // Link previews do not accept SVG.
    return name && !name.endsWith('.svg') ? `/media/${name}` : undefined;
}

/**
 * @param {import('../config/validate.js').LoadedConfig} config
 * @param {import('../render/renderer.js').SavedPage} home
 * @param {(name: string, data: string | Buffer) => Promise<void>} write
 * @param {Set<string>} media
 */
async function writeFavicon(config, home, write, media) {
    if (config.theme.favicon) {
        const name = `/favicon${path.extname(config.theme.favicon).toLowerCase()}`;
        await write(name, await readFile(config.theme.favicon));
        return name;
    }
    if (!home.icon) return undefined;
    if ('emoji' in home.icon) {
        await write('/favicon.svg', emojiFavicon(home.icon.emoji));
        return '/favicon.svg';
    }
    media.add(home.icon.media);
    return `/media/${home.icon.media}`;
}
