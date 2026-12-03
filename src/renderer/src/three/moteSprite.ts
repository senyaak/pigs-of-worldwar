// How ONE particle of the jetpack's smoke is laid out on screen: where it
// stands, how wide it is, its colour and how solid it is (lib/game/packSmoke.ts
// has the particles themselves).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// `three/jetpackArt.ts` puts what this returns on a sprite and nothing else.
//
// Game space (Y-down), under the battle's converted root.

import { moteWidth } from '../../../lib/game/packSmoke'
import type { Mote } from '../../../lib/game/packSmoke'
import { particleLook } from './particleLook'
import type { ParticleLook } from './particleLook'

/** What one particle comes to on screen. */
export interface MoteSprite extends ParticleLook {
  /** Where it is drawn, game space: where it is, the effect being on the pack. */
  x: number
  y: number
  z: number
  /** Edge to edge, world units: the quad is square. */
  width: number
}

/** Lay one out: the exe's width (`moteWidth`), and its colour carried into the
 * remake's blend as every particle's is (`three/particleLook.ts`). */
export const moteSprite = (one: Mote): MoteSprite => ({
  x: one.x,
  y: one.y,
  z: one.z,
  width: moteWidth(one),
  ...particleLook(one.kind.colour, one.kind.brightness, one.age)
})
