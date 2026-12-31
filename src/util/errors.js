/** A problem the user can fix. Shown as plain text, without a stack trace. */
export class UserError extends Error {
    /**
     * @param {string} message What went wrong.
     * @param {string} [hint] How to fix it.
     */
    constructor(message, hint) {
        super(message);
        this.name = 'UserError';
        this.hint = hint;
    }
}
