// THE ROOM an effect has for its particles: an array of slots, of which a spawn
// takes the first dead one, and none once the live count has reached the room.
//
// `[exe]` The effect's array `[+0x58]` has as many slots as the count table gives
// its id (0x487D34..0x488088, `effects/system.md`), and `[+0x54]` counts the live
// ones. The spawner refuses each particle by itself once the count is there
// (0x48A91C..0x48A923), so a refused one is not made at all: its setter does not
// run and its rolls are not drawn. Otherwise it takes the first slot from the start
// whose age has reached 100 (0x48A890). The particle pass walks the array in its
// own order, dead slots passed by (0x48A6AB..0x48A7B6), which is the order the
// jitters are rolled in.
//
// Only the slots ever used are kept, dead ones included: a dead slot stands where
// it died (`weapons/fire/flame-trail.md` § Update, part 2).
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { moteSpent, stepMote } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'

/** A particle of `kind` as its setter leaves it at `at`, setting off with `speed`. */
export const particleAt = (kind: MoteKind, at: Point, speed: Point = { x: 0, y: 0, z: 0 }): Mote => ({
  x: at.x,
  y: at.y,
  z: at.z,
  dx: speed.x,
  dy: speed.y,
  dz: speed.z,
  age: 0,
  kind
})

/** How many are up: the count `[+0x54]`. */
export const liveCount = (slots: readonly Mote[]): number =>
  slots.reduce((n, one) => (moteSpent(one) ? n : n + 1), 0)

/** Those that are up, in the array's order: what is drawn. */
export const liveMotes = (slots: readonly Mote[]): Mote[] => slots.filter((one) => !moteSpent(one))

/** Lay one, unless `room` are up. `make` is the setter, which a refused spawn never
 * reaches. */
export function layMote(slots: Mote[], room: number, make: () => Mote): void {
  if (liveCount(slots) >= room) return
  const free = slots.findIndex(moteSpent)
  if (free < 0) slots.push(make())
  else slots[free] = make()
}

/** The particle pass over the live ones. */
export function stepSlots(slots: readonly Mote[], random: Random): void {
  for (const one of slots) if (!moteSpent(one)) stepMote(one, random)
}
