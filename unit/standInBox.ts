// The box a spec's stand-in dummy is caught by when its own is not on trial: a
// pig's, 160 × 320 × 160, centred on the dummy and never turned
// (`movement/collision-box.md`, 0x466F19).

import { ObstacleField } from '../src/lib/game/obstacles'
import type { Oriented } from '../src/lib/game/orientedBox'
import { PIG_HALF } from '../src/lib/game/pigBox'
import type { Point } from '../src/lib/game/pose'
import type { Target } from '../src/lib/game/targets'
import { UNTURNED } from '../src/lib/game/projectileBody'

export const standInBox = (at: Point): Oriented => ({ centre: at, axes: UNTURNED, half: PIG_HALF })

/** …and the collision world with that box in it for each of `targets`, which is
 * where a round meets one (lib/game/bullets.ts). */
export function standInField(targets: readonly Pick<Target, 'id' | 'x' | 'y' | 'z'>[]): ObstacleField {
  const field = new ObstacleField([])
  for (const { id, x, y, z } of targets) {
    const [halfX, halfY, halfZ] = PIG_HALF
    field.add({ id, x, z, top: y - halfY, bottom: y + halfY, halfX, halfZ, turn: 0, sloped: false })
  }
  return field
}
