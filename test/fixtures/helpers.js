import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { run } from '../../src/cli/main.js';
import { listFiles } from '../../src/content/store.js';
import { startFakeNotion } from './fake-notion.js';
import { IDS, sampleFiles, samplePages } from './sample-site.js';

/**
 * A temporary site folder connected to a fake Notion.
 * @param {import('node:test').TestContext} t
 */
export async function makeSite(t, { config = {}, pages = samplePages(), files = sampleFiles() } = {}) {
    const dir = await mkdtemp(path.join(tmpdir(), 'blockbake-'));
    const notion = await startFakeNotion(pages, files);
    t.after(async () => {
        await notion.close();
        await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    });
    const site = {
        dir,
        notion,
        async configure(values) {
            const all = { siteName: 'Maple Street Garden', home: IDS.home, seo: { indexing: false }, ...values };
            await writeFile(path.join(dir, 'blockbake.config.mjs'), `export default ${JSON.stringify(all, null, 4)};\n`);
        },
        /** Runs a command the way CI would, without a keyboard. */
        async run(...argv) {
            const out = [];
            const errors = [];
            const code = await run(argv, {
                cwd: dir,
                env: { NOTION_TOKEN: notion.token },
                stdin: Object.assign(Readable.from([]), { isTTY: false }),
                notionUrl: notion.url,
                print: (line = '') => out.push(line),
                printError: (line) => errors.push(line),
            });
            return { code, out: out.join('\n'), error: errors.join('\n') };
        },
        read: (name) => readFile(path.join(dir, name), 'utf8'),
        write: (name, data) => writeFile(path.join(dir, name), data),
        /** Every file in a folder with its content, for before-and-after comparisons. */
        async snapshot(name) {
            const root = path.join(dir, name);
            const names = await listFiles(root).catch(() => []);
            return Object.fromEntries(await Promise.all(names.map(async (file) => [file, (await readFile(path.join(root, file))).toString('base64')])));
        },
    };
    await site.configure(config);
    return site;
}
