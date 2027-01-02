// THE SIGHTS' SWAY LAID ON THE PIG (lib/game/sway.ts): the exe's driver runs it
// once a picture, after everything the step has moved and rolled and before the
// camera is placed (0x47FC23; `weapons/fire/sights-sway.md` § Who runs it), so the
// engine runs it last in its step.

import { aimPhase, aimRadians } from '../aim'
import { exeRand } from '../random'
import { ArmsPose } from './armsPose'
import type { BattleCore } from './core'
import { attacking, offTheGround, pigMayAct } from './mayAct'

/**
 * One step of it. A network game has none (0x47FC21), and nor does the computer's
 * pig, whose input never holds the aim key.
 *
 * The round leaves along the aim the last step left: the press takes the sights
 * down ahead of this (0x469477, 0x4694CF).
 */
export const swaySights = (core: BattleCore, delta: number): void => {
  const { game, sights, state } = core
  if (core.scopeWorld.network || core.computerTurn()) return
  const asked = sights.sway(delta, exeRand(core.random))
  if (asked === null) return
  const pig = game.currentPig
  // The aim asks the gate again, and so a pig this very step threw keeps its own
  // (0x46A803); the arms take the gun up to the new angle (0x46A8FC..0x46A91E).
  if (pigMayAct(core)) {
    sights.kick(asked.aim, state.holding)
    core.ownAim.set(pig, sights.angle())
    if (state.armsPose === ArmsPose.Down) state.armsPose = ArmsPose.Up
    const { index } = core.anim.overlayOf(pig)
    if (index >= 0) core.anim.overlay(pig, index, aimPhase(sights.angle()))
  }
  // The turn asks only whether it is off the ground or mid-attack (0x46AF38..0x46AF4A).
  // It is the heading alone, with no turning clip (0x46C378..0x46C395).
  if (asked.turn === 0 || offTheGround(core) || attacking(core)) return
  state.loco.heading = pig.heading + aimRadians(asked.turn)
  game.moveCurrentPig(pig.position.x, pig.position.y, pig.position.z, state.loco.heading)
}
