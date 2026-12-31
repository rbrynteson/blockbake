import { createInterface } from 'node:readline/promises';
import { UserError } from '../util/errors.js';

/**
 * Asks questions in the terminal.
 * @param {Pick<import('./main.js').CommandContext, 'stdin' | 'stdout'>} io
 */
export function openPrompt({ stdin, stdout }) {
    const lines = createInterface({ input: stdin, output: stdout });
    const closed = new Promise((_resolve, reject) => {
        lines.once('close', () => reject(new UserError('Stopped before finishing. Nothing was changed.')));
    });
    closed.catch(() => {});
    return {
        /**
         * @param {string} question
         * @returns {Promise<string>}
         */
        async text(question) {
            return (await Promise.race([lines.question(`${question} `), closed])).trim();
        },
        /**
         * Anything but a clear yes means no.
         * @param {string} question
         */
        async yes(question) {
            return /^y(es)?$/i.test(await this.text(`${question} (y/N)`));
        },
        close: () => lines.close(),
    };
}
