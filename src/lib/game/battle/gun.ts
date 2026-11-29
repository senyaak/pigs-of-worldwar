// THE MOUNT'S GUN: a BIG_GUN or a PILLBOX turned whole by the keys
// (lib/game/gunTurn.ts), and the barrel of whatever the acting pig sits in
// tilted with its aim (lib/game/barrel.ts).

import { barrelOf, barrelTilt } from '../barrel'
import { hullTurn } from '../drive'
import type { Pig } from '../game'
import { gunTurnStep } from '../gunTurn'
import type { Building } from '../indoors'
import type { BattleCore } from './core'

/**
 * One frame of a building the acting pig turns.
 *
 * The box turns, in the engine's copy and the collision world's both, exactly
 * as a driven hull's does (lib/game/battle/hull.ts), and the pig inside comes
 * round with it: moving a mount seats whoever is in it at its new heading
 * (lib/game/indoors.ts, `driveTo`), the exe's per-frame seat 0x4400B0. The
 * round does not ask the pig: it leaves along the building's own heading
 * (lib/game/barrel.ts, `carrierHeading`), so the two always agree.
 */
export const turnGun = (core: BattleCore, gun: Building, delta: number): void => {
  const { scenery, indoors, everyone, intent } = core
  // Re-bucketing the collision world is only worth doing when it turned.
  if (intent.turn === 0) return
  // The box's yaw is the model's, a quarter turn off the heading this engine
  // walks along (lib/game/drive.ts, `hullTurn`).
  const turned = hullTurn(gunTurnStep(gun.box.turn + Math.PI / 2, intent.turn, delta))
  indoors.driveTo(gun, gun.box.x, gun.box.z, turned, everyone())
  scenery.obstacles.moveTo(gun.id, gun.box.x, gun.box.z, turned)
}

/**
 * The barrel of the mount the acting pig is in, brought into line with what
 * it holds and where the sights point — once a frame, after the sights have
 * moved, so what is drawn is the angle the next shot leaves along.
 */
export const tiltBarrel = (core: BattleCore, acting: Pig): void => {
  const housing = core.indoors.inside(acting)
  if (!housing || !barrelOf(housing.mount, housing.kind)) return
  housing.tilt = barrelTilt(core.state.holding, core.sights.angle())
}
