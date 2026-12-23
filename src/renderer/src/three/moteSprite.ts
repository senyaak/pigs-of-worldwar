// How ONE setter particle is laid out on screen: where it stands, how wide it
// is, its colour and how solid it is (lib/game/motes.ts has the particles
// themselves).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// whoever draws the particle puts what this returns on a sprite and nothing else.
//
// Game space (Y-down), under the battle's converted root.

import { moteWidth } from '../../../lib/game/motes'
import type { Mote } from '../../../lib/game/motes'
import { particleGlow, particleLook } from './particleLook'
import type { ParticleLook } from './particleLook'

/** What one particle comes to on screen. */
export interface MoteSprite extends ParticleLook {
  /** Where it is drawn, game space: where it is. */
  x: number
  y: number
  z: number
  /** Edge to edge, world units: the quad is square. */
  width: number
}

/** Lay one out: the exe's width (`moteWidth`), and its colour carried into the
 * remake's blend (`three/particleLook.ts`), for a particle in the soft blob. */
export const moteSprite = (one: Mote): MoteSprite => ({
  x: one.x,
  y: one.y,
  z: one.z,
  width: moteWidth(one),
  ...particleLook(one.kind.colour, one.kind.brightness, one.age)
})

/** …or lay one out added to the picture, in the exe's own blend
 * (`particleGlow`), for a particle in `ptp0` or `ptp1`: the fire-rain flame's
 * (three/dropletFlames.ts), the flame throwers' trail's (three/trailArt.ts), the target
 * marker's (three/targetMarkerArt.ts), and with the screen's own width the rest
 * (three/gasSprite.ts). */
export const moteGlow = (one: Mote): MoteSprite => ({
  x: one.x,
  y: one.y,
  z: one.z,
  width: moteWidth(one),
  ...particleGlow(one.kind.colour, one.kind.brightness, one.age)
})
