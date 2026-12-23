// How ONE particle of a smoke jet is laid out on screen, its head's or its
// trail's: where it stands, how wide it is and its colour
// (lib/game/smokeJets.ts has the jets themselves).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// a puff pool puts what this returns on a square and nothing else (three/puffPool.ts).
//
// Game space (Y-down), under the battle's converted root.

import type { Mote } from '../../../lib/game/motes'
import type { Point } from '../../../lib/game/pose'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { moteSprite } from './moteSprite'
import type { MoteSprite } from './moteSprite'

/**
 * How far a jet has flown sideways is drawn at the model scale, and that halving is
 * the remake's own. It rests on the reason a ring's and a fireball's did, that the
 * exe's world is twice this one, and that reason does not hold
 * (docs/facts/space-and-scale.md): a ring and a fireball are drawn 1:1 now, and the
 * jet's own flight is left to #1005. Its height is a setter particle's
 * (lib/game/motes.ts), drawn as it is.
 */
export const JET_FLIGHT = MODEL_SCALE

/**
 * Lay one particle of an effect at `at` out, as every setter particle is
 * (`three/moteSprite.ts`), on a screen `height` pixels tall. How far it stands
 * off the effect sideways rides `JET_FLIGHT`, the head's and the trail's alike,
 * so the trail stays behind the head it was laid behind.
 */
export function jetSprite(one: Mote, height: number, { at }: { at: Point }): MoteSprite {
  const shown = moteSprite(one, height)
  return {
    ...shown,
    x: at.x + (shown.x - at.x) * JET_FLIGHT,
    z: at.z + (shown.z - at.z) * JET_FLIGHT
  }
}
