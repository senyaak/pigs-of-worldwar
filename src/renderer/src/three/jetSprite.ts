// How ONE particle of a smoke jet is laid out on screen: where it stands, how
// wide it is, its colour and how solid it is (lib/game/smokeJets.ts has the
// jets themselves).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// `three/effects.ts` puts what this returns on a sprite and nothing else.
//
// Game space (Y-down), under the battle's converted root.

import { JET_DEAD, jetChannel, jetWidth } from '../../../lib/game/smokeJets'
import type { JetPuff } from '../../../lib/game/smokeJets'
import { BLOB_SCALE } from './cloudSprite'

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
 * The exe ADDS a particle and fades its colour to nothing over the hundred ticks
 * (`jetChannel`). The remake lays its smoke over the map instead, the way it draws
 * every particle (`three/effects.ts`, `drape`), and laid over, a colour going to
 * black is a puff going black, not going away. So the colour is held at the one
 * the draw gives at birth and the same linear fade goes onto the opacity: the
 * exe's fade, carried into the remake's blend.
 */
export function jetSprite(one: JetPuff, at: Spot): JetSprite {
  return {
    x: at.x + (one.x - at.x) * BLOB_SCALE,
    y: at.y + (one.y - at.y) * BLOB_SCALE,
    z: at.z + (one.z - at.z) * BLOB_SCALE,
    width: jetWidth(one),
    colour: [
      jetChannel(one.colour[0], 0) / 255,
      jetChannel(one.colour[1], 0) / 255,
      jetChannel(one.colour[2], 0) / 255
    ],
    opacity: Math.max(0, (JET_DEAD - one.age) / JET_DEAD)
  }
}
