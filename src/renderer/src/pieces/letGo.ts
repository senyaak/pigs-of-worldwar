// THE THREAD LET GO between two pieces of a long work, so that the page may
// draw and be answered before the next one begins (docs/facts/loading-page.md
// § What a load costs). A task of its own at the page's ordinary priority: a
// frame that came due meanwhile is ahead of it in the line.

/** Let the thread go, for `delay` milliseconds or for one task. The machine's
 * time and not the page's timers: a spec may hold those
 * (e2e/heldClockPage.ts), and a load goes on. */
export const letGo = (delay = 0): Promise<void> => scheduler.postTask(() => {}, { delay })
