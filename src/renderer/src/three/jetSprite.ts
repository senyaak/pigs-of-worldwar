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
import { BLOB_SCALE } from './cloudSprite'
import { particleLook } from './particleLook'

/** A point in game space, Y-down. */
type Spot = { x: number; y: number; z: number }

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
 * How far it has flown rides `BLOB_SCALE` like every effect's offset does, and
 * like theirs that halving is the remake's own (`three/cloudSprite.ts`). The width
 * is the exe's (`jetWidth`), not halved, as a cloud's is not.
 *
 * Its colour and how solid it is are the exe's carried into the remake's blend
 * (`three/particleLook.ts`).
 */
export function jetSprite(one: JetPuff, at: Spot): JetSprite {
  return {
    x: at.x + (one.x - at.x) * BLOB_SCALE,
    y: at.y + (one.y - at.y) * BLOB_SCALE,
    z: at.z + (one.z - at.z) * BLOB_SCALE,
    width: jetWidth(one),
    ...particleLook(one.colour, JET_BRIGHTNESS, one.age)
  }
}
