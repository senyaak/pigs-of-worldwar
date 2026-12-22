// A BATTLE'S LOAD UNDER WAY: what of it may be stopped, and what it has made
// that nothing else would let go. `open.ts` runs it, piece by piece; whoever
// puts the battle away before it is up, the player walking out or another
// battle in its place, ends it here.

import { Refusal } from '../../../../lib/failures'
import { letGo } from '../../pieces/letGo'
import { createMade } from '../../pieces/made'
import type { Made } from '../../pieces/made'

export interface Load {
  /** What it has made that goes if the battle does not come up. */
  readonly made: Made
  /** Ended before its battle was up: everything made is let go here and now,
   * and the load refuses at its next `goOn`. */
  putAway(): void
  isPutAway(): boolean
  /** Throws a `Refusal` once it is put away: nothing goes on building. */
  goOn(): void
  /** Between two pieces: the page may draw, and then `goOn`. */
  turn(): Promise<void>
}

export function createLoad(): Load {
  const made = createMade()
  let over = false
  const goOn = (): void => {
    if (over) throw new Refusal('put away before it was up')
  }
  return {
    made,
    putAway() {
      over = true
      made.release()
    },
    isPutAway: () => over,
    goOn,
    async turn() {
      await letGo()
      goOn()
    }
  }
}
