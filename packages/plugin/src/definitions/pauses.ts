/**
 * How long the editor waits, in milliseconds. Here rather than beside the code that
 * waits, because the browser tests count on them too and cannot read the admin's.
 */

/** How long a pause in typing starts a save. */
export const SAVE_DELAY = 500

/**
 * How long after a lost connection saving is tried again. Each time it is lost
 * again, it is twice as long, up to the last one.
 */
export const FIRST_RETRY_DELAY = 2_000
export const LAST_RETRY_DELAY = 30_000

/** How long a pause in typing makes what follows another change for the undo. */
export const UNDO_PAUSE = 1_000
