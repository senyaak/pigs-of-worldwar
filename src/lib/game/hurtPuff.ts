// EFFECT 0x26: the puff a hurt pig lets go (lib/game/hurtSmoke.ts says when).
//
// `[exe]` `effects/hurt-smoke.md` § What effect 0x26 is, in the disasm repo. The
// id reads no parameter row, so no stage runs; it is two arms:
//
// - Init 0x488C57..0x488CAD lays ONE particle of type 0x12 at the effect's point
//   (0x488CA8), with no velocity: the constructor's words that would give it
//   one are 0, 1 or 2, times 20/256;
// - the update arm 0x48AB3D lays one more on each of ticks 1, 2, 3 and 4 — the
//   tick is raised before the arm runs (0x48A5D6, then 0x48A68F) — at the same
//   point, and none from tick 5 on.
//
// So FIVE particles on five frames in a row, from one spot. Each rises faster
// and faster, jitters a little, swells from nothing and fades out over seven
// frames; the effect goes when its last particle does (0x48A796..0x48A7C6).
//
// The particle loop (0x48A6AB..0x48A790) runs after the arm in the same update,
// so a particle the arm lays is stepped the frame it is laid. Whether a new
// effect is updated in the pass that made it is open in the note and changes
// nothing visible; here Init's particle waits for the next frame.
//
// Pure, game space (Y-down), stepped in whole exe frames. A renderer draws the
// particles by the setter's law (three/moteSprite.ts).

import { advanceMotes } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'

/** Type 0x12, setter 0x486E9C (`effects/hurt-smoke.md`, the table under § What
 * effect 0x26 is): the `ptp1` puff, born at size 0 and growing 2, age step 15
 * (retired on its seventh update, age 105), jitter 5, gravity −2 — rising — and
 * (16, 16, 16), 0x4210, at brightness 8. */
export const HURT_PUFF_MOTE: MoteKind = {
  type: 0x12,
  size: 0,
  growth: 2,
  ageStep: 15,
  jitter: 5,
  gravity: -2,
  colour: [16, 16, 16],
  brightness: 8
}

/** The arm lays a particle while the tick is under this (0x48AB3D): ticks 1..4,
 * on top of Init's one. */
export const HURT_PUFF_TICKS = 5

/** One puff in the air. */
export interface HurtPuff {
  /** Where it was made: it does not follow the pig (0x487AD0 takes no parent). */
  at: Point
  /** `[+0x9C]`, the effect's tick. */
  tick: number
  motes: Mote[]
}

const moteAt = (at: Point): Mote => ({
  x: at.x,
  y: at.y,
  z: at.z,
  dx: 0,
  dy: 0,
  dz: 0,
  age: 0,
  kind: HURT_PUFF_MOTE
})

/** The effect built at `at`: Init's one particle. */
export const beginHurtPuff = (at: Point): HurtPuff => ({ at: { ...at }, tick: 0, motes: [moteAt(at)] })

/** One exe frame: the tick, the arm's particle while the tick is under five, then
 * every particle's step. */
export function advanceHurtPuff(puff: HurtPuff, random: Random): void {
  puff.tick++
  if (puff.tick < HURT_PUFF_TICKS) puff.motes.push(moteAt(puff.at))
  puff.motes = advanceMotes(puff.motes, random)
}

/** Whether it has gone: no particle left, and the arm laying no more. */
export const hurtPuffSpent = (puff: HurtPuff): boolean =>
  puff.tick >= HURT_PUFF_TICKS - 1 && puff.motes.length === 0
