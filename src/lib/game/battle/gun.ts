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
 * as a driven hull's does (lib/game/battle/hull.ts), and **the pig is seated
 * at the building's own heading**: `[exe]` `objects/buildings.md`, 0x4400B0
 * runs every frame out of the building's update (0x43FE43) and puts each pig
 * inside at the building's position and its negated yaw (0x4401AB). The round
 * does not ask the pig: it leaves along the building's own heading
 * (lib/game/barrel.ts, `carrierHeading`), so the two always agree.
 */
export const turnGun = (core: BattleCore, acting: Pig, gun: Building, delta: number): void => {
  const { game, scenery, indoors, everyone, intent } = core
  // The box's yaw is the model's, a quarter turn off the heading this engine
  // walks along (lib/game/drive.ts, `hullTurn`).
  const heading = gunTurnStep(gun.box.turn + Math.PI / 2, intent.turn, delta)
  // Re-bucketing the collision world is only worth doing when it turned.
  if (intent.turn !== 0) {
    const turned = hullTurn(heading)
    indoors.driveTo(gun, gun.box.x, gun.box.z, turned, everyone())
    scenery.obstacles.moveTo(gun.id, gun.box.x, gun.box.z, turned)
  }
  game.moveCurrentPig(acting.position.x, acting.position.y, acting.position.z, heading)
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
