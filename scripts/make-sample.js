// Rebuilds examples/sample-site/content from the invented pages used in the tests.
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { run } from '../src/cli/main.js';
import { startFakeNotion } from '../test/fixtures/fake-notion.js';
import { sampleFiles, samplePages } from '../test/fixtures/sample-site.js';

const site = path.join(import.meta.dirname, '..', 'examples', 'sample-site');
const notion = await startFakeNotion(samplePages(), sampleFiles());
await rm(path.join(site, 'content'), { recursive: true, force: true });
process.exitCode = await run(['pull', '--yes', '--site', site], { env: { NOTION_TOKEN: notion.token }, notionUrl: notion.url });
await notion.close();
