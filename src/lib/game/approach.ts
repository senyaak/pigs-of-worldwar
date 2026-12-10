// How a body came in to a contact: the approach CLASS the physics library
// files beside the contact's speed, `[contact+0x30]`, built from the body's own
// velocity at 0x407772 and read through 0x409C10 by every water arm — the
// projectile's (lib/game/dart.ts) and the flying pig's (lib/game/landing.ts).
// `weapons/fire/contact-speed-and-class.md`.
//
// Pure, game space (Y-down).

import type { Velocity } from './ballistics'

/** The three classes, by the byte the exe stores. */
export enum Approach {
  Plunging = 0,
  Grazing = 1,
  Rising = 2
}

/** The class 0x407772 gives a velocity — Y-down, so rising is a negative y:
 * rising when it climbs, grazing when it travels more than it falls, and
 * plunging, steeper than 45°, otherwise. */
export const approachOf = (v: Velocity): Approach => {
  if (v.y < 0) return Approach.Rising
  return v.y * v.y < v.x * v.x + v.z * v.z ? Approach.Grazing : Approach.Plunging
}
