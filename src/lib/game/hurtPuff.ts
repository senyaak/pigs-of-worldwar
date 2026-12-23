// THE PUFFS A PIG LETS GO, five particles each: EFFECT 0x26, a hurt pig's smoke
// (lib/game/hurtSmoke.ts says when) and a clip's dust at a hand
// (lib/game/clipNoises.ts); EFFECT 0x10, the same grey puff breathed out at the snout
// (lib/game/snoutBreath.ts); and the coloured ones, 0x11 and 0x12, a mad pig's ear
// steam and its snort (lib/game/madPuffs.ts), and 0x24, a fart (lib/game/fart.ts).
//
// `[exe]` `effects/hurt-smoke.md` § What effect 0x26 is, and
// `effects/coloured-puffs.md`, in the disasm repo. No id of them reads a parameter
// row, so no stage runs; each is two arms:
//
// - Init 0x488C57..0x488CAD lays ONE particle of type 0x12 at the effect's point
//   (0x488CA8), with no velocity: the constructor's words that would give it
//   one are 0, 1 or 2, times 20/256;
// - the update arm 0x48AB3D lays one more on each of ticks 1, 2, 3 and 4 — the
//   tick is raised before the arm runs (0x48A5D6, then 0x48A68F) — at the same
//   point, and none from tick 5 on.
//
// Init's byte map gives all five ids the arm 0x488C57, and the update's gives 0x10
// the arm of 0x26 (`effects/coloured-puffs.md` § One Init arm, one Update arm). What
// the emitter 0x4754F0 makes has a yaw besides, and every particle the effect lays
// carries it (`puffDrift` below). The coloured ids' own update arm, 0x48ABB8, lays at
// the same ticks, writes the particles' colour over every frame and, for 0x11 alone,
// slows their ageing (0x48ACB6): the ears' steam lives twenty frames, the others
// seven.
//
// So FIVE particles on five frames in a row, from one spot. Each rises faster
// and faster, jitters a little, swells from nothing and fades out over seven
// frames; the effect goes when its last particle does (0x48A796..0x48A7C6).
//
// The particle loop (0x48A6AB..0x48A790) runs after the arm in the same update,
// so a particle the arm lays is stepped the frame it is laid. The jitter is three
// draws of the battle's stream a particle a frame, as the exe's rolls its one `rand`
// (0x48A6D6..0x48A735).
//
// A puff is an entry of the battle's list of effects (lib/game/effectField.ts,
// `puff`), whose counter is the tick and whose point is where the puff was made: it
// does not follow the pig (0x487AD0 takes no parent).
//
// Pure, game space (Y-down), stepped in whole exe frames. The grey ones are drawn by
// three/hurtSmokeArt.ts, the coloured by three/colouredPuffArt.ts.

import { ANGLE_UNITS } from './targeting'
import type { MoteKind } from './motes'
import { layMote, particleArray, particleAt, stepSlots } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import type { Random } from './random'

/** The effects, by the exe's own ids. */
export enum PuffId {
  /** The snout's breath (the emitter's table 0x475930). */
  Breath = 0x10,
  EarSteam = 0x11,
  Snort = 0x12,
  Fart = 0x24,
  /** A hurt pig's (0x46CCE0) and a clip's dust. */
  Hurt = 0x26
}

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

/** What each lays: type 0x12's particle, and for the coloured ones as their update arm
 * leaves it, the colour out of its pairs (0x48AC3A..0x48ACAF), red (15, 0, 3), red
 * (15, 0, 0) and green (0, 15, 0), and 0x11's age step of 5 in place of the type's 15
 * (0x48ACB6). */
export const PUFF_MOTES: Readonly<Record<PuffId, MoteKind>> = {
  [PuffId.Breath]: HURT_PUFF_MOTE,
  [PuffId.EarSteam]: { ...HURT_PUFF_MOTE, colour: [15, 0, 3], ageStep: 5 },
  [PuffId.Snort]: { ...HURT_PUFF_MOTE, colour: [15, 0, 0] },
  [PuffId.Fart]: { ...HURT_PUFF_MOTE, colour: [0, 15, 0] },
  [PuffId.Hurt]: HURT_PUFF_MOTE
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

/** How many particles each has room for, the count table's (0x487D34..0x488088). */
export const puffRoom = (id: PuffId): number => (id === PuffId.EarSteam ? 10 : 6)

/** One puff in the air. */
export interface HurtPuff extends ParticleArray {
  id: PuffId
  /** What every particle it lays sets off with, a frame: `NO_DRIFT` for a
   * hurt pig's, `puffDrift` for a breath (lib/game/snoutBreath.ts). */
  drift: Point
}

/** The effect as Init leaves it at `at`: its one particle, not yet stepped. */
export const beginHurtPuff = (
  id: PuffId,
  at: Point,
  drift: Point,
  array: ParticleArray = particleArray(puffRoom(id))
): HurtPuff => {
  layMote(array, () => particleAt(PUFF_MOTES[id], at, drift))
  return Object.assign(array, { id, drift: { ...drift } })
}

/** One exe frame, `tick` being the effect's counter after it has gone up: the arm's
 * particle while the tick is under five, then every particle's step
 * (lib/game/motes.ts). */
export function advanceHurtPuff(puff: HurtPuff, tick: number, at: Point, random: Random): void {
  if (tick < HURT_PUFF_TICKS) layMote(puff, () => particleAt(PUFF_MOTES[puff.id], at, puff.drift))
  stepSlots(puff, random)
}
