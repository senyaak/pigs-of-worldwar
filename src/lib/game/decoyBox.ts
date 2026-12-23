// THE BOX A HIDE DECOY STANDS AS, in the shape every solid of the map has
// (lib/game/obstacles.ts).
//
// `[exe]` The decoy keeps the box its kind is built with
// (lib/game/breakableBox.ts), its floor on the floor of the pig's box
// (`weapons/espionage.md` § Where the decoy stands, 0x47D31B..0x47D3A6). The
// constructor is handed the pig's own yaw (0x47D2CC, 0x47D2D8) and turns the
// body by it less a quarter, as it turns every prop the map places
// (`movement/turned-bodies.md` § A placed prop, 0x48D51F..0x48D54C).
//
// Pure, game space, Y-down.

import { modelRotationY } from '../formats/pog'
import { builtHalfHeight, builtHalves } from './breakableBox'
import type { Decoy } from './hide'
import type { Obstacle } from './obstacles'
import { ANGLE_UNITS, yawOfHeading } from './targeting'

/** An angle in the exe's units, in radians. */
const radians = (units: number): number => (units * 2 * Math.PI) / ANGLE_UNITS

export function decoyBox(decoy: Pick<Decoy, 'id' | 'model' | 'x' | 'y' | 'z' | 'yaw'>): Obstacle {
  const [halfX, halfZ] = builtHalves(decoy.model)
  return {
    id: decoy.id,
    x: decoy.x,
    z: decoy.z,
    top: decoy.y - 2 * builtHalfHeight(decoy.model),
    bottom: decoy.y,
    halfX,
    halfZ,
    turn: modelRotationY(radians(yawOfHeading(decoy.yaw))),
    sloped: false
  }
}
