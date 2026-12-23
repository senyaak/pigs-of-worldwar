// THE NUDGE: what comes loose over a thing that has just broken or been knocked
// loose itself, a short moment later.
//
// `[exe]` 0x4A9800, `objects/breakable-wake.md` § What wakes a piece at rest, read
// whole. It looks through the mover's own box, changed for the search, and gives
// everything it finds asleep there a count of 2 to 9 of its own updates
// (0x4A9DF3, 0x4A9DF9); the thing is woken when the count runs out. The nudge itself
// moves nothing.
//
// - **A bridge piece** looks through its box grown by 32 every way
//   (0x4A989B..0x4A996C), at any height, so a deck that goes takes the decks beside
//   it (0x4A98A6, 0x4A9D86..0x4A9D8B).
// - **Anything else** looks 32 over itself, through a box narrower by 16, or by 80
//   when it is over 64 from the middle to the side (0x4A99A2..0x4A9A3C), and takes
//   only what has its middle more than 32 over its own (0x4A9D6B..0x4A9D84).
//
// Whom it finds: a breakable piece, loosened ones alone (`[obj+0x89]` 0) unless the
// mover is a breakable that woke or broke at rest (0x4A9D9E..0x4A9DBE), and never the
// canopy, kind 0x1D; a pig with its feet up (0x4A9DE2..0x4A9DEA); never a vehicle or
// a building. A pickup asleep it always finds, a crate, a medal or a drum: at the count's
// end the first two are woken and a drum goes up (lib/game/pickupDamage.ts).
//
// `[gap]` A dead pig's boots have no box in this world (#1192, #1344). The movers
// that are no breakable, a pig walking (#939), a vehicle, a building and a crate
// (#1621), do not nudge yet.
//
// Pure, game space, Y-down.

import { overlap } from './orientedBox'
import type { Oriented } from './orientedBox'
import type { Rand } from './random'

/** How far over the mover its box is looked through, and how far over its middle a
 * thing's own must be: a height (0x4A99A2, 0x4A9D7F). */
const OVER = 0x20

/** What a bridge piece's box grows by: 32.0 (0x4A989E). */
const BRIDGE_GROWS = 0x20

/** What another's loses across: 16 a half, and 64 more from a half over 64.0
 * (0x4BD788, 0x4A9A03..0x4A9A56). */
const NARROWER = 0x10
const NARROWER_WIDE = 0x50
const WIDE = 64

/** The count: 2 and `rand() & 7` more (0x4A9DF3). */
const COUNT_LEAST = 2
const COUNT_MORE = 7

/** What nudges. */
export interface Mover {
  /** Its box where it is. */
  box: Oriented
  /** A piece of a bridge, kinds 2..11 (lib/game/breakable.ts, `isBridge`). */
  bridge: boolean
  /** Whether it takes a piece the map built and nothing has loosened: a breakable
   * just woken (0x4A97DF), or broken where it stood (0x48D795). */
  anyPiece: boolean
}

const narrowed = (half: number): number => half - (half > WIDE ? NARROWER_WIDE : NARROWER)

/** The box a mover looks through. */
export function nudgeBox({ box, bridge }: Mover): Oriented {
  const [x, y, z] = box.half
  if (bridge) return { ...box, half: [x + BRIDGE_GROWS, y + BRIDGE_GROWS, z + BRIDGE_GROWS] }
  const { centre } = box
  return {
    ...box,
    centre: { ...centre, y: Math.trunc(centre.y) - OVER },
    half: [narrowed(x), y, narrowed(z)]
  }
}

/** Whether the mover's nudge finds a thing asleep with this box. */
export function nudges(mover: Mover, thing: Oriented): boolean {
  // Whole heights, cut toward zero (0x4A9D6B, 0x4AE390).
  const over = Math.trunc(mover.box.centre.y) - Math.trunc(thing.centre.y)
  if (!mover.bridge && over <= OVER) return false
  return overlap(nudgeBox(mover), thing)
}

/** The counts running, by whose they are. */
export interface Countdowns<Id> {
  /** Give this one a count, over any it has: one draw. */
  arm(id: Id): void
  /** …or one of this many updates. */
  set(id: Id, count: number): void
  /** One update of this one: true when its count has just run out. */
  due(id: Id): boolean
  /** Whom a count is running for. */
  running(): Id[]
  /** This one is gone, or awake by another road, and counts no more. */
  forget(id: Id): void
}

export function createCountdowns<Id>(rand: Rand): Countdowns<Id> {
  const left = new Map<Id, number>()
  const set = (id: Id, count: number): void => void left.set(id, count)
  return {
    arm: (id) => set(id, COUNT_LEAST + (rand() & COUNT_MORE)),
    set,
    due(id) {
      const count = left.get(id)
      if (count === undefined) return false
      if (count > 1) {
        left.set(id, count - 1)
        return false
      }
      left.delete(id)
      return true
    },
    running: () => [...left.keys()],
    forget: (id) => void left.delete(id)
  }
}
