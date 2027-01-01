import { watch } from 'node:fs';
import path from 'node:path';
import { CONFIG_FILE, loadConfig } from '../config/load.js';
import { CONTENT_DIR } from '../content/store.js';
import { buildSite, OUTPUT_DIR } from '../site/build.js';
import { startServer } from '../site/server.js';
import { UserError } from '../util/errors.js';
import { printBuild } from './build.js';

export const options = { port: { type: 'string', default: '4321' } };
export const usage = [['--port <number>', 'Port for the preview (default: 4321)']];

/** @param {import('./main.js').CommandContext} context */
export default async function dev({ siteDir, options: { port: portText }, print, signal }) {
    const port = Number(portText);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new UserError(`"${portText}" is not a port number.`, 'Use a number such as 4321.');
    }
    const config = await loadConfig(siteDir);
    printBuild(await buildSite(siteDir, config), print);
    const server = await startServer(path.join(siteDir, OUTPUT_DIR), port);
    print(`\nPreview: http://localhost:${server.port}`);
    print('Refresh the browser to see changes. Press Ctrl+C to stop.');

    let themeFiles = watchedFiles(config);
    let timer;
    let building = false;
    let again = false;
    const rebuild = async () => {
        if (building) {
            again = true;
            return;
        }
        building = true;
        try {
            const next = await loadConfig(siteDir);
            themeFiles = watchedFiles(next);
            watchDirs();
            printBuild(await buildSite(siteDir, next), print);
        } catch (error) {
            // Keep serving the last good version while the user fixes it.
            print(`Error: ${error.message}`);
            if (error.hint) print(error.hint);
        } finally {
            building = false;
            if (again && !signal?.aborted) {
                again = false;
                rebuild();
            }
        }
    };

    /** @type {Map<string, import('node:fs').FSWatcher>} */
    const watchers = new Map();
    const watchDirs = () => {
        for (const dir of new Set([siteDir, ...[...themeFiles].map((file) => path.dirname(file))])) {
            if (watchers.has(dir)) continue;
            const watcher = watch(dir, (_event, name) => {
                if (!name) return;
                const file = path.join(dir, name.toString());
                const relevant = file === path.join(siteDir, CONFIG_FILE) || file === path.join(siteDir, CONTENT_DIR) || themeFiles.has(file);
                if (!relevant) return;
                clearTimeout(timer);
                timer = setTimeout(rebuild, 150);
            });
            watcher.on('error', () => watchers.delete(dir));
            watchers.set(dir, watcher);
        }
    };
    watchDirs();

    await new Promise((resolve) => {
        if (signal?.aborted) resolve(undefined);
        signal?.addEventListener('abort', resolve, { once: true });
        process.once('SIGINT', resolve);
    });
    clearTimeout(timer);
    for (const watcher of watchers.values()) watcher.close();
    await server.close();
}

/** @param {import('../config/validate.js').LoadedConfig} config */
function watchedFiles({ theme, seo }) {
    const images = [seo.image, ...Object.values(seo.pages).map((page) => page.image)].filter((image) => image && !/^https?:/i.test(image));
    return new Set([...images, theme.css, theme.head, theme.header, theme.footer, theme.favicon].filter((file) => file !== undefined));
}
