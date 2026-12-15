// EFFECT 0x26: the puff a hurt pig lets go (lib/game/hurtSmoke.ts says when),
// and EFFECT 0x10, the same grey puff breathed out at the snout as a pig heaves
// (lib/game/snoutBreath.ts).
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
// Effect 0x10 takes the same two arms: Init's byte map gives 0x10 and 0x26 the
// arm 0x488C57 and the update's gives both 0x48AB3D (`effects/coloured-puffs.md`
// § One Init arm, one Update arm). The one difference is the velocity: the
// emitter 0x4754F0 hands the constructor a yaw, and every particle the effect
// lays carries it (`puffDrift` below).
//
// Effects 0x11, 0x12 and 0x24 are the same five particles tinted, under an update
// arm of their own: lib/game/colouredPuffs.ts, which lays and steps them here.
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
import { ANGLE_UNITS } from './targeting'
import type { ExeHeight, Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'
import { fromExeY } from './terrain'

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

/** A puff that goes nowhere: the hurt pig's, whose constructor words are 0, 1
 * or 2 and come to nothing at 20/256 (`effects/hurt-smoke.md`). */
export const NO_DRIFT: Point = { x: 0, y: 0, z: 0 }

/** The word scale the constructor's direction is built at (0x487872..0x487890:
 * `shl 7`, then over its own length). */
const DRIFT_WORD = 128
/** The trig's own scale, 4096 (the double at 0x4BD3D8). */
const TRIG_SCALE = 4096

/**
 * The drift of a puff made along the ground at `yaw`, 0..4095, a distance a
 * frame — the parented constructor 0x487620 with a pitch of 0 carried through
 * Init's arm.
 *
 * The constructor turns the yaw into `(cos, 0, sin)` at 4096, each cut to a
 * whole number, and then into words of 128 over that vector's own length, each
 * cut again (0x487780..0x48789A); Init hands every particle a velocity of
 * the word times 20 over 256, cut toward zero (0x488C57..0x488CA8,
 * `effects/coloured-puffs.md` § One Init arm). About 10 a frame. The exe's x
 * and z are the game's, its yaw the missiles' (lib/game/guided.ts).
 */
export function puffDrift(yaw: number): Point {
  const turn = (yaw * 2 * Math.PI) / ANGLE_UNITS
  // Cut toward zero, as the exe's float-to-int and `idiv` both cut; a negative
  // zero is the whole number 0.
  const cut = (value: number): number => Math.trunc(value) || 0
  const x = cut(Math.cos(turn) * TRIG_SCALE)
  const z = cut(Math.sin(turn) * TRIG_SCALE)
  const length = cut(Math.sqrt(x * x + z * z))
  const step = (axis: number): number => cut((cut((axis * DRIFT_WORD) / length) * 20) / 256)
  return { x: step(x), y: 0, z: step(z) }
}

/** One puff in the air. */
export interface HurtPuff {
  /** Where it was made: it does not follow the pig (0x487AD0 takes no parent). */
  at: Point
  /** What every particle it lays sets off with, a frame: `NO_DRIFT` for a
   * hurt pig's, `puffDrift` for a breath (lib/game/snoutBreath.ts). */
  drift: Point
  /** The particle it lays. */
  kind: MoteKind
  /** `[+0x9C]`, the effect's tick. */
  tick: number
  motes: Mote[]
}

const moteAt = ({ at, drift, kind }: Pick<HurtPuff, 'at' | 'drift' | 'kind'>): Mote => ({
  x: at.x,
  y: at.y,
  z: at.z,
  dx: drift.x,
  dy: drift.y,
  dz: drift.z,
  age: 0,
  kind
})

/** The effect built at `at`: Init's one particle, the grey one unless another is
 * asked for (lib/game/colouredPuffs.ts). */
export const beginHurtPuff = (at: Point, drift: Point, kind: MoteKind = HURT_PUFF_MOTE): HurtPuff => ({
  at: { ...at },
  drift: { ...drift },
  kind,
  tick: 0,
  motes: [moteAt({ at, drift, kind })]
})

/** One exe frame: the tick, the arm's particle while the tick is under five, then
 * every particle's step, its vertical carried over by `up` (lib/game/motes.ts). */
export function advanceHurtPuff(puff: HurtPuff, random: Random, up: ExeHeight = fromExeY): void {
  puff.tick++
  if (puff.tick < HURT_PUFF_TICKS) puff.motes.push(moteAt(puff))
  puff.motes = advanceMotes(puff.motes, random, up)
}

/** Whether it has gone: no particle left, and the arm laying no more. */
export const hurtPuffSpent = (puff: HurtPuff): boolean =>
  puff.tick >= HURT_PUFF_TICKS - 1 && puff.motes.length === 0
