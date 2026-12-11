// How ONE particle of a smoke jet is laid out on screen, its head's or its
// trail's: where it stands, how wide it is, its colour and how solid it is
// (lib/game/smokeJets.ts has the jets themselves).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// `three/effects.ts` puts what this returns on a sprite and nothing else.
//
// Game space (Y-down), under the battle's converted root.

import type { Mote } from '../../../lib/game/motes'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { moteSprite } from './moteSprite'
import type { MoteSprite } from './moteSprite'

/** A point in game space, Y-down. */
type Spot = { x: number; y: number; z: number }

/**
 * How far a jet has flown sideways is drawn at the model scale, and that halving is
 * the remake's own. It rests on the reason a ring's and a fireball's did, that the
 * exe's world is twice this one, and that reason does not hold
 * (docs/facts/space-and-scale.md): a ring and a fireball are drawn 1:1 now, and the
 * jet's own flight is left to #1005. Its height is a setter particle's, through
 * `fromExeY` (lib/game/motes.ts), and drawn as it is.
 */
export const JET_FLIGHT = MODEL_SCALE

/**
 * Lay one particle out, as every setter particle is (`three/moteSprite.ts`): the
 * exe's width, and its colour carried into the remake's blend. How far it stands
 * off the effect sideways rides `JET_FLIGHT`, the head's and the trail's alike,
 * so the trail stays behind the head it was laid behind.
 */
export function jetSprite(one: Mote, at: Spot): MoteSprite {
  const shown = moteSprite(one)
  return {
    ...shown,
    x: at.x + (shown.x - at.x) * JET_FLIGHT,
    z: at.z + (shown.z - at.z) * JET_FLIGHT
  }
}
