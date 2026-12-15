// A SETTER PARTICLE: one of the particles the setter 0x486B30 builds, and the
// per-frame loop every effect's particles take (`effects/particle-setter.md`,
// `effects/jetpack-exhaust.md` § The particle types, in the disasm repo).
//
// Whatever effect lays one — the jetpack's exhaust (lib/game/packSmoke.ts), a
// hurt pig's puff (lib/game/hurtPuff.ts) — it is the same record, stepped by the
// same loop and drawn by the same law (lib/game/particleDraw.ts). This is that
// record and that loop; the effects own only which particles they lay, where
// and when.
//
// Pure, game space (Y-down), stepped in whole exe frames. A vertical length out
// of the exe goes through `fromExeY`.

import { PARTICLE_DEAD, particleWidth } from './particleDraw'
import type { Random } from './random'
import { fromExeY } from './terrain'

/** A particle type, read whole off its setter (`effects/jetpack-exhaust.md`,
 * § The particle types): the setter 0x486B30's arguments a1..a5, a9 and a10. */
export interface MoteKind {
  /** The type 0x48A8B0 is handed. */
  type: number
  /** a1, the size at birth, and a2, its growth with age: the draw's size is
   * `size·10 + growth·age/10` (`effects/particle-setter.md`). */
  size: number
  growth: number
  /** a3: how much the age (0..100) steps a frame. */
  ageStep: number
  /** a4: each axis moves by anything in −jitter..+jitter a frame (0x48A6D6). */
  jitter: number
  /** a5: taken off the exe's up-positive y velocity every frame (0x48A747). */
  gravity: number
  /** a9, five bits a channel. */
  colour: [number, number, number]
  /** a10, the brightness the draw scales the colour by (lib/game/particleDraw.ts). */
  brightness: number
}

/** A particle's age dies at 100 (0x48A783). */
export const MOTE_DEAD = PARTICLE_DEAD

/** The exe's own number for the floor below (0xEC78), +y up. */
const FLOOR = -5000

/** How a vertical length of the exe's comes into game space. */
export type ExeHeight = (units: number) => number

/**
 * The loop's floor: a particle whose exe y falls under −5000 (0xEC78, a signed
 * compare, `jge` past it) has its age set to 100 and is gone (0x48A75A..0x48A762,
 * `effects/streamers.md` § The particles, retired through 0x48CB60 as
 * `effects/system.md` § The particle has it). An absolute height, so in game
 * space (Y-down) it is a y past this.
 */
export const MOTE_FLOOR = -fromExeY(FLOOR)

/** One particle. Game space; a velocity is a distance a frame. */
export interface Mote {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  age: number
  kind: MoteKind
}

/**
 * The per-frame jitter on one axis: `rand() % 1024 · j >> 9 − j`, so anywhere in
 * ±j (0x48A6D6..0x48A735, `effects/system.md` § The particle). One draw of the
 * stream each call; a particle whose jitter is 0 has flag bit 0 clear and draws
 * none (`effects/particle-setter.md`, a4). Every effect's particles share it.
 */
export const particleJitter = (random: Random, jitter: number): number =>
  ((Math.floor(random() * 1024) * jitter) >> 9) - jitter

/**
 * One exe frame of ONE particle in the per-frame loop (0x48A6AB..0x48A790): the
 * jitter on each axis, the gravity onto the vertical velocity, the move — and
 * between the y and the z of it the floor (0x48A75A) — the age, held at 100 once
 * it gets there (the retire, 0x48CB60). Taking a dead one out is the caller's.
 *
 * `up` carries a vertical length of the exe's into game space, its sign apart:
 * `fromExeY`, which halves it, or the length whole, the exe's height unit being
 * the map file's own (senyaak/pigs-of-worldwar#811; lib/game/colouredPuffs.ts).
 */
export const stepMote = (one: Mote, random: Random, up: ExeHeight = fromExeY): void => {
  if (one.kind.jitter > 0) {
    one.x += particleJitter(random, one.kind.jitter)
    one.y -= up(particleJitter(random, one.kind.jitter))
    one.z += particleJitter(random, one.kind.jitter)
  }
  // Up-positive in the exe, so the sign turns on the way into game space.
  one.dy += up(one.kind.gravity)
  one.x += one.dx
  one.y += one.dy
  if (one.y > -up(FLOOR)) one.age = MOTE_DEAD
  one.z += one.dz
  one.age += one.kind.ageStep
  // At 100 or past it the pass retires it, and the retire writes the age as 100
  // (0x48A783, 0x48CB60; `effects/streamers.md` § The particles, step 4).
  if (one.age >= MOTE_DEAD) one.age = MOTE_DEAD
}

/** Whether a particle's age has reached 100: it is gone (0x48A783). */
export const moteSpent = (one: Pick<Mote, 'age'>): boolean => one.age >= MOTE_DEAD

/**
 * One exe frame of the per-frame loop over a list (`stepMote`) — and a
 * particle whose age has reached 100 is gone (0x48A783). What is left.
 */
export const advanceMotes = (motes: Mote[], random: Random, up: ExeHeight = fromExeY): Mote[] => {
  for (const one of motes) stepMote(one, random, up)
  return motes.filter((one) => !moteSpent(one))
}

/** How big one is, in the setter's units: `size·10 + growth·age/10`
 * (`effects/particle-setter.md`, § What the draw makes of it), the division by
 * ten a whole one, cut toward zero: the draw multiplies by 0x66666667 and
 * shifts (0x489CDA..0x489CF3; `effects/fire-rain-flame.md` § Particle type
 * 0x1C). */
export const moteSize = (one: Mote): number => one.kind.size * 10 + Math.trunc((one.kind.growth * one.age) / 10)

/** How wide one is drawn, world units, edge to edge: the draw's law
 * (lib/game/particleDraw.ts) on its size. */
export const moteWidth = (one: Mote): number => particleWidth(moteSize(one))
