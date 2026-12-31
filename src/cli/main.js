import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { UserError } from '../util/errors.js';

const COMMANDS = {
    init: { summary: 'Set up a new site in the current folder', load: () => import('./init.js') },
    pages: { summary: 'List the pages that would be published, without changing anything', load: () => import('./pages.js') },
    pull: { summary: 'Download content from Notion', load: () => import('./pull.js') },
    build: { summary: 'Turn the downloaded content into a website in dist/', load: () => import('./build.js') },
    check: { summary: 'Look for problems in dist/ before it goes online', load: () => import('./check.js') },
    dev: { summary: 'Build, preview on this computer, and rebuild on changes', load: () => import('./dev.js') },
};

/**
 * @typedef {object} CommandContext
 * @property {string} siteDir
 * @property {Record<string, any>} options
 * @property {(line?: string) => void} print
 * @property {Record<string, string | undefined>} env
 * @property {NodeJS.ReadableStream & { isTTY?: boolean }} stdin
 * @property {NodeJS.WritableStream} stdout
 * @property {string} [notionUrl] Tests point this at a fake server.
 * @property {AbortSignal} [signal] Stops "dev".
 */

/**
 * Runs one command and returns the exit code.
 * @param {string[]} argv
 * @param {Partial<CommandContext> & { cwd?: string, printError?: (line: string) => void }} [io]
 * @returns {Promise<number>}
 */
export async function run(argv, io = {}) {
    const stdout = io.stdout ?? process.stdout;
    const print = io.print ?? ((line = '') => stdout.write(`${line}\n`));
    const printError = io.printError ?? ((line) => process.stderr.write(`${line}\n`));
    const [name, ...rest] = argv;

    if (name === '--version' || name === '-v') {
        print(version());
        return 0;
    }
    if (name === undefined || name === '--help' || name === '-h' || name === 'help') {
        print(help());
        return name === undefined ? 1 : 0;
    }
    try {
        if (!Object.hasOwn(COMMANDS, name)) {
            throw new UserError(`There is no "${name}" command.`, 'Run "npx blockbake --help" to see the commands.');
        }
        const command = await COMMANDS[name].load();
        let parsed;
        try {
            parsed = parseArgs({
                args: rest,
                options: {
                    site: { type: 'string', default: '.' },
                    help: { type: 'boolean', short: 'h' },
                    ...command.options,
                },
            });
        } catch (error) {
            throw new UserError(error.message, `Run "npx blockbake ${name} --help" to see the options.`);
        }
        if (parsed.values.help) {
            print(commandHelp(name, command));
            return 0;
        }
        const siteDir = path.resolve(io.cwd ?? process.cwd(), /** @type {string} */ (parsed.values.site));
        if (name !== 'init' && !existsSync(siteDir)) {
            throw new UserError(`There is no folder at ${siteDir}.`, 'Check the --site option.');
        }
        await command.default({
            siteDir,
            options: parsed.values,
            print,
            env: io.env ?? process.env,
            stdin: io.stdin ?? process.stdin,
            stdout,
            notionUrl: io.notionUrl,
            signal: io.signal,
        });
        return 0;
    } catch (error) {
        if (!(error instanceof UserError)) {
            printError(`Something unexpected went wrong.\n${error?.stack ?? error}`);
            return 1;
        }
        printError(`Error: ${error.message}`);
        if (error.hint) printError(error.hint);
        return 1;
    }
}

function version() {
    return JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
}

function help() {
    const width = Math.max(...Object.keys(COMMANDS).map((name) => name.length));
    return [
        'Blockbake: fast static websites from your Notion pages.',
        '',
        'Usage: npx blockbake <command> [options]',
        '',
        ...Object.entries(COMMANDS).map(([name, { summary }]) => `  ${name.padEnd(width)}  ${summary}`),
        '',
        'Options for every command:',
        '  --site <folder>  Folder that holds the site (default: this folder)',
        '  --help           Show help',
        '  --version        Show the version',
    ].join('\n');
}

/**
 * @param {string} name
 * @param {{ usage?: [string, string][] }} command
 */
function commandHelp(name, command) {
    /** @type {[string, string][]} */
    const rows = [...(command.usage ?? []), ['--site <folder>', 'Folder that holds the site (default: this folder)']];
    const width = Math.max(...rows.map(([flag]) => flag.length));
    return [
        `${COMMANDS[name].summary}.`,
        '',
        `Usage: npx blockbake ${name} [options]`,
        '',
        ...rows.map(([flag, text]) => `  ${flag.padEnd(width)}  ${text}`),
    ].join('\n');
}
