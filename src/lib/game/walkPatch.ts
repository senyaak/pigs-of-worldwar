// THE WALK'S PATCH — the first patch over the core, off in the shipped game
// (lib/game/patches.ts, `Patches['walk']`; docs/facts/exe-fixes.md § The
// computer walks).
//
// On the PC a computer pig never walks: the path search's bounds test
// 0x461AD8..0x461B0F is written the wrong way round and refuses every goal
// inside the map (`ai/walk.md` § The refusal). The core builds that refusal
// (lib/game/pathSearch.ts, `exeBounds`). This patch is the narrowest change
// that lets the exe's own walk run:
//
// - `[exe-fix]` the bounds test the right way round (`passesBounds`);
// - `[exe-fix]` `[ai+0x116]`, the bearing the side last aimed on, read before
//   the side's first aim of the battle, gets the bearing from the pig to its
//   target in the solver's measure (`firstBearing`; `ai/walk-state.md` § What
//   the two early reads expect).
//
// The walk's other early read, `[pig+0x80]` before its first write, needs
// nothing of the patch: the core already holds no pig there, which is the
// patch's 0, no one (lib/game/walkMemory.ts, `dealtBy`).
//
// Pure: plain values in and out.

import type { BoundsTest } from './pathSearch'
import { exeBounds } from './pathSearch'
import type { Patches } from './patches'
import { solverBearing } from './shotLine'

/**
 * **The bounds test the right way round.** `[exe-fix]`
 *
 * The exe masks the goal to its tile and refuses it when it lies INSIDE
 * 0xC00..0x7000 in x and 0xE00..0x7000 in z (`exeBounds`). The grid the
 * search runs on is tiles 7..56, so a goal OUTSIDE that box is the one with
 * no path: this passes exactly the goals the exe's test refuses.
 */
// exe-fix: ai/walk.md § The refusal, 0x461AD8..0x461B0F
export const passesBounds: BoundsTest = (x, z) => {
  const tx = x & ~0x1ff
  const tz = z & ~0x1ff
  return tx > 0xc00 && tx < 0x7000 && tz > 0xe00 && tz < 0x7000
}

/** The bounds test the path search runs: the exe's, or the patch's. */
export const boundsFor = (patches: Patches): BoundsTest => (patches.walk ? passesBounds : exeBounds)

/**
 * **`[ai+0x116]` before the side's first aim.** `[exe-fix]`
 *
 * The exe gives the word no value before the aim writes it: it is whatever
 * the heap block held (`ai/walk-state.md` § `[ai+0x116]` before the side's
 * first aim). With the patch on it is the bearing from the pig to its target
 * in the solver's measure, what the aim stores once it runs, without its
 * error. With the patch off it is null, a word the exe never wrote.
 */
// exe-fix: ai/walk-state.md § What the two early reads expect, 0x448598
export const firstBearing = (
  patches: Patches,
  from: { x: number; z: number },
  to: { x: number; z: number }
): number | null => (patches.walk ? solverBearing(from, to) : null)
