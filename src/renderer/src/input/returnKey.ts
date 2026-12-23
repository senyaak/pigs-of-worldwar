// RETURN on the front end: the select, and then `click3`, but only when the
// select came to something (0x47EC43..0x47EC5D; `frontend/return-click.md`).
//
// The click is the KEY's. The pad's select drops the answer it hangs on
// (0x4183AB), so RETURN is an action of its own that makes the select, and
// `menuSelect` alone is the pad's. Which selects come to something is each
// screen's to answer (`SelectAnswer`, ./controller.ts).

import type { Controller } from './controller'

/** Entry 13 of the front end's bank at 60 (0x47EC59..0x47EC5D). */
export const RETURN_CLICK = { name: 'CLICK3', gain: 0.6 }

/** Answers what takes the key off again. */
export function bindReturnKey(
  controller: Pick<Controller, 'onAction' | 'tap'>,
  play: (sound: typeof RETURN_CLICK) => void
): () => void {
  return controller.onAction((action) => {
    if (action !== 'menuReturn') return
    // The select's own sounds start first: the click comes after it returns.
    const answer = controller.tap('menuSelect')
    if (answer === true) play(RETURN_CLICK)
    else if (answer !== false) void answer.then((acted) => acted && play(RETURN_CLICK))
  })
}
