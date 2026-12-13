// The FLINCH in the battle: when the game is calm enough for the raiser, which
// side a pig the acting pig comes near is on, and the standing arm's frame
// (lib/game/flinch.ts).

import type { Pig } from '../game'
import type { FlinchStand } from '../flinch'
import type { BattleCore } from './core'
import { committed } from './waits'

/** Vehicle kinds whose pigs the side test counts as their own side's, as on
 * foot: AMLAUNCH and CARRY, `[veh+0xA4]` 0 or 4 (0x46F070..0x46F07D;
 * lib/game/vehicles.ts `VEHICLE_NAMES`). */
const OPEN_VEHICLES: ReadonlySet<number> = new Set([0, 4])

/**
 * The raiser's mode gate, the game's mode under 0xB (0x471DD7..0x471DDF), as
 * the battle that dresses its bystanders has it: not the beat after a blow
 * (the exe's waits, modes 11 and 14..16), and no blow committed — a press of
 * FIRE puts the game in mode 11 or 13 (`ai/targeting-arm-after.md` § The mode
 * each press leaves) — but for a gauge still filling or 34's targeting view,
 * both of which come before the press and are normal mode. The beats that
 * return before the dressing are the other modes from 11 up, and
 * `Flinch.settle` clears for those.
 */
export const flinchCalm = (core: BattleCore): boolean => {
  const { attack, homingAim, state } = core
  if (state.aftermath !== null) return false
  return !committed(core) || attack.charging() || homingAim.open()
}

/**
 * The side test (0x46F04D..0x46F07D): this pig's side `[pig+0x194]` the acting
 * pig's, and the acting pig on foot or in a building (state 4 takes 0x46F068),
 * or in a vehicle of kind 0 or 4. Anything else is the other side's arm.
 */
export const flinchOwnSide = (core: BattleCore, pig: Pig, acting: Pig): boolean => {
  const { game, indoors } = core
  const sideOf = (one: Pig): number => game.players.findIndex((player) => player.pigs.includes(one))
  if (sideOf(pig) !== sideOf(acting)) return false
  const mount = indoors.inside(acting)
  return mount === null || mount.mount === 'building' || OPEN_VEHICLES.has(mount.kind)
}

/** The standing arm's frame, with the picker and the mutter it may ask for. */
export const flinchStand = (core: BattleCore, pick: (pig: Pig) => void, roll: () => number): FlinchStand => ({
  anim: core.anim,
  clips: core.clips,
  roll,
  pick,
  muttered: (pig) => core.emit({ kind: 'flinchMuttered', pig: pig.id }),
  ownSide: (pig, acting) => flinchOwnSide(core, pig, acting)
})
