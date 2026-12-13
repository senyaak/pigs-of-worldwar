// THE COMPUTER'S WALK TO A CRATE — kind 0x40's arm 0x445350, read whole
// (`ai/executor-arms.md` § The arms, 0x445350..0x445495).
//
// The arm walks to the crate's own x and z with radius 20 (0x445434). It
// counts as there without walking once its side has been handed a crate
// since the turn's think (`[ai+0x4E0]`, set by the crate code at 0x4653F8 and
// 0x4659F7, cleared by a fresh think at 0x44454C). There, it takes a new
// target off the picker 0x448F70(pig, 0), clears the shot's walk flag
// `[ai+0x47C]`, writes the skill just picked up `[ai+0x4E4]`
// (lib/game/crateGain.ts) and re-thinks with every kind but the crates, the
// mask 0xFFBF (0x44544B..0x445489) — the brain's part (lib/game/grunt.ts).
//
// Pure: the brain's world in, an order or nothing out.

import type { AiWorld } from './ai'
import type { Order } from './orders'
import { walkOrder } from './walkOrder'

/** The walk's radius for a crate (0x14, 0x4453EA). */
export const CRATE_RADIUS = 0x14

/** The re-think on arriving: every kind but the crates, 0x40 (0x445481).
 * That re-think's alone: the ones after it list crates by their own masks. */
export const CRATE_THERE_MASK = 0xffbf

/**
 * **The walk to a crate, as an order**: to the point the arm packed from the
 * crate's position on its first call, whole units (0x445364..0x4453CE,
 * unpacked at 0x4453F8..0x445410). The arm makes the crate its walk's `keep`
 * (0x4453F2), and the search rings no crate (`ai/path-search.md`: a crate is
 * a pickup of kind 0, which marks nothing), so nothing is kept here. Null when
 * the search finds no path: −2, the plan given up for the next.
 */
export function crateWalk(world: AiWorld, crate: { x: number; z: number }): Order | null {
  return walkOrder(world, { x: Math.trunc(crate.x), z: Math.trunc(crate.z) }, CRATE_RADIUS, null, null)
}
