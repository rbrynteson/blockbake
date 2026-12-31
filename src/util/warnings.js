/**
 * @typedef {object} Warning
 * @property {string} message
 * @property {string} [page] Page title.
 * @property {string} [link] Where to look.
 */

/** Collects warnings, so they can be shown together with a count. */
export class Warnings {
    constructor() {
        /** @type {Warning[]} */
        this.items = [];
        this.seen = new Set();
    }

    /** @param {Warning} warning */
    add(warning) {
        const key = JSON.stringify([warning.message, warning.page, warning.link]);
        if (this.seen.has(key)) return;
        this.seen.add(key);
        this.items.push(warning);
    }

    /** @param {(line: string) => void} print */
    print(print) {
        for (const { message, page, link } of this.items) {
            print(`  ! ${page ? `${page}: ` : ''}${message}`);
            if (link) print(`    ${link}`);
        }
        if (this.items.length) {
            print(`${this.items.length} warning${this.items.length === 1 ? '' : 's'}.`);
        }
    }
}
