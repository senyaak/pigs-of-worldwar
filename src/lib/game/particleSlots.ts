// THE PARTICLES OF ONE EFFECT: an array of slots, of which a spawn takes the first dead
// one, and none once the live count has reached the room.
//
// `[exe]` The effect's array `[+0x58]` has as many slots as the count table gives
// its id (0x487D34..0x488088, `effects/system.md`), and `[+0x54]` counts the live
// ones. The spawner refuses each particle by itself once the count is there
// (0x48A91C..0x48A923), so a refused one is not made at all: its setter does not
// run and its rolls are not drawn. Otherwise it takes the first slot from the start
// whose age has reached 100 (0x48A890). The particle pass walks the array in its
// own order, dead slots passed by (0x48A6AB..0x48A7B6), which is the order the
// jitters are rolled in, and it stops the moment the count reaches 0 (0x48A796).
//
// The COUNT is kept and not taken off the slots, because the two can disagree: an array
// that is not reset starts with what an older effect left in it, and with the count its
// slot's last tenant had (lib/game/effectMemory.ts, `effects/pool.md` § What a slot keeps).
//
// Only the slots ever used are kept, dead ones included: a dead slot stands where
// it died (`weapons/fire/flame-trail.md` § Update, part 2). One that is not here is dead.
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { MOTE_DEAD, moteSpent, stepMote } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'

export interface ParticleArray {
  slots: Mote[]
  /** The count `[+0x54]`: at 0 the effect is over. */
  live: number
  /** How many slots there are, `[+0x5C]`. None at all when the memory had no place for
   * the array: nothing is ever laid in it. */
  readonly room: number
}

/** An array as Init resets it (0x48810D..0x48813F): every slot dead, none counted. */
export const particleArray = (room: number): ParticleArray => ({ slots: [], live: 0, room })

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

/** Type 0 (0x486C06): nothing. */
const NOTHING: MoteKind = {
  type: 0,
  size: 0,
  growth: 0,
  ageStep: 0,
  jitter: 0,
  gravity: 0,
  colour: [0, 0, 0],
  brightness: 0
}

/** What a stretch of zeros reads as: a particle that is up and never ages. */
export const zeroMote = (): Mote => particleAt(NOTHING, { x: 0, y: 0, z: 0 })

/** A slot as Init's reset leaves it, dead (its age 0x486C1E). */
export const resetMote = (): Mote => ({ ...zeroMote(), age: 0xff })

/** The two types the draw shows nothing of: 1, which it passes by (0x489CC3), and 0, which
 * has no size and no brightness (0x486C06). */
const LAST_UNSEEN_TYPE = 1

/** Those that are up and seen, in the array's order: what is drawn. One of no brightness
 * is drawn black, added to the picture, and so not at all (0x489CD7..0x489CFE). */
export const liveMotes = (slots: readonly Mote[]): Mote[] =>
  slots.filter((one) => !moteSpent(one) && one.kind.type > LAST_UNSEEN_TYPE && one.kind.brightness > 0)

/** Lay one, unless as many are up as there is room for. `make` is the setter, which a
 * refused spawn never reaches. The search for a dead slot has no end in the exe
 * (0x48A890): with none in the array it goes on into whatever lies behind it, and the
 * particle is counted and never seen again. */
export function layMote(array: ParticleArray, make: () => Mote): void {
  if (array.live >= array.room) return
  const made = make()
  array.live += 1
  const free = array.slots.findIndex(moteSpent)
  if (free >= 0) array.slots[free] = made
  else if (array.slots.length < array.room) array.slots.push(made)
}

/** Give particle 0 another age step, as what makes an effect that shows no particles of its
 * own does once Init has laid its one. It is written into the slot, whoever is in it. */
export function pace(array: ParticleArray, ageStep: MoteKind['ageStep']): void {
  for (const first of array.slots.slice(0, 1)) first.kind = { ...first.kind, ageStep }
}

/** Put slot `i` out, and count it out, up or not (0x48CB60). */
export function retire(array: ParticleArray, i: number): void {
  const one = array.slots[i]
  if (one !== undefined) one.age = MOTE_DEAD
  array.live -= 1
}

/** The particle pass. */
export function stepSlots(array: ParticleArray, random: Random): void {
  for (const one of array.slots) {
    if (moteSpent(one)) continue
    stepMote(one, random)
    if (!moteSpent(one)) continue
    array.live -= 1
    if (array.live === 0) return
  }
}
