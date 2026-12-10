// How ONE particle of a smoke jet is laid out on screen: where it stands, how
// wide it is, its colour and how solid it is (lib/game/smokeJets.ts has the
// jets themselves).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// `three/effects.ts` puts what this returns on a sprite and nothing else.
//
// Game space (Y-down), under the battle's converted root.

import { JET_BRIGHTNESS, jetWidth } from '../../../lib/game/smokeJets'
import type { JetPuff } from '../../../lib/game/smokeJets'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { particleLook } from './particleLook'

/** A point in game space, Y-down. */
type Spot = { x: number; y: number; z: number }

/**
 * How far a jet particle has flown is drawn at the model scale, and that halving is
 * the remake's own. It rests on the reason a ring's and a fireball's did, that the
 * exe's world is twice this one, and that reason does not hold
 * (docs/facts/space-and-scale.md): a ring and a fireball are drawn 1:1 now, and the
 * jet's own flight is left for an issue of its own.
 */
export const JET_FLIGHT = MODEL_SCALE

/** What one jet particle comes to on screen. */
export interface JetSprite {
  /** Where it is drawn, game space. */
  x: number
  y: number
  z: number
  /** Edge to edge, world units: the quad is square. */
  width: number
  /** 0..1 a channel. */
  colour: [number, number, number]
  opacity: number
}

/**
 * Lay one particle out.
 *
 * How far it has flown rides `JET_FLIGHT`. The width is the exe's (`jetWidth`),
 * not halved, as a cloud's is not.
 *
 * Its colour and how solid it is are the exe's carried into the remake's blend
 * (`three/particleLook.ts`).
 */
export function jetSprite(one: JetPuff, at: Spot): JetSprite {
  return {
    x: at.x + (one.x - at.x) * JET_FLIGHT,
    y: at.y + (one.y - at.y) * JET_FLIGHT,
    z: at.z + (one.z - at.z) * JET_FLIGHT,
    width: jetWidth(one),
    ...particleLook(one.colour, JET_BRIGHTNESS, one.age)
  }
}
