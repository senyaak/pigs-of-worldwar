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
 * jitter on each axis, the gravity onto the vertical velocity, the move, the
 * age. Whether it has reached 100 and gone is the caller's to look at.
 */
export const stepMote = (one: Mote, random: Random): void => {
  if (one.kind.jitter > 0) {
    one.x += particleJitter(random, one.kind.jitter)
    one.y -= fromExeY(particleJitter(random, one.kind.jitter))
    one.z += particleJitter(random, one.kind.jitter)
  }
  // Up-positive in the exe, so the sign turns on the way into game space.
  one.dy += fromExeY(one.kind.gravity)
  one.x += one.dx
  one.y += one.dy
  one.z += one.dz
  one.age += one.kind.ageStep
}

/** Whether a particle's age has reached 100: it is gone (0x48A783). */
export const moteSpent = (one: Pick<Mote, 'age'>): boolean => one.age >= MOTE_DEAD

/**
 * One exe frame of the per-frame loop over a list (`stepMote`) — and a
 * particle whose age has reached 100 is gone (0x48A783). What is left.
 */
export const advanceMotes = (motes: Mote[], random: Random): Mote[] => {
  for (const one of motes) stepMote(one, random)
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
