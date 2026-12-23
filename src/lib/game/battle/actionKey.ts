// ACTION // CANCEL in a battle, bit 0x10 of the input word, BACKSPACE by
// default: the door of a building or a vehicle, and, away from any door, the
// weapon put back. One press is one or the other, by where the pig stands:
//
// - the walking handler's arm is the door, in or out, for any skill in hand
//   but 57..59 (0x49293C..0x4929D9, 0x492EF6..0x492FC6); it empties the hands
//   first (0x49298C, 0x492F01, 0x492F61);
// - the press handler's arm puts the weapon away (0x4936D1..0x49372B), and at
//   a door or inside one only 57..59 (0x493694..0x4936CF); a skill that is not
//   drawn it leaves in the hand (0x4936EF). It runs in the aim
//   view and with a targeting view up as well, where the walking handler does
//   not (0x491580).
//
// Neither answers while a charge builds (0x492958, 0x4936E5): that control
// set has no such verb (lib/game/controls.ts). `turns/kept-turn.md`,
// `weapons/skill-in-hand.md`, `weapons/targeting.md`.

import type { Pig } from '../game'
import { putAwayRow } from '../handRow'
import { drawsWeapon } from '../weaponDraw'
import type { BattleCore } from './core'
import { stowsAloud } from './mayAct'
import { doorPlaying } from './waits'

/** What an ACTION press may do: both, or the put-away alone. */
export enum ActionPress {
  DoorOrPutAway = 'door-or-put-away',
  PutAway = 'put-away'
}

/** 57 SPECIAL OPS, 58 AIR STRIKE and 59 AIR BURST, which the door leaves alone
 * and the put-away takes anywhere (0x492968..0x492970, 0x4936C7..0x4936CF). */
const FIRST_CALL = 57
const LAST_CALL = 59
export const isCall = (skill: Pig['holding']): boolean =>
  skill !== null && skill >= FIRST_CALL && skill <= LAST_CALL

/** Answer the press, before the door does. The hands' own step sees the
 * change and does the rest (lib/game/battle/hands.ts). */
export const answerAction = (core: BattleCore, acting: Pig): void => {
  const { indoors, guided, jetpack, state, emit } = core
  const press = state.actionRequested
  state.actionRequested = null
  if (press === null) return
  // A missile in flight or a jetpack's canopy has the controls: the press is
  // the shot's and reaches neither handler (0x494829, 0x494839).
  if (guided.live() || jetpack.steerable()) return
  // …and with a door's clip running, the pad is not read (mode 11).
  if (doorPlaying(core)) return
  const atDoor = indoors.inside(acting) !== null || indoors.reachable(acting) !== null
  if (atDoor && !isCall(acting.holding)) {
    if (press !== ActionPress.DoorOrPutAway) return
    // In silence, going in as well as out: the pig is in state 3 or 4 while its
    // hands are emptied (0x492F57 before 0x492F61), so no clip is put on it.
    acting.holding = null
    state.doorRequested = true
    return
  }
  // Only a weapon that is OUT is put away, `[game+0x45C]` (0x4936EF..0x4936F7),
  // which taking in hand a skill that is not drawn never raises (0x493BD0 ahead
  // of 0x493BFB): 56 SHOCKWAVE stays in the hand, ready to fire.
  if (acting.holding === null || !drawsWeapon(acting.holding)) return
  if (stowsAloud(core, acting.holding)) emit({ kind: 'holstered', pig: acting.id })
  acting.holding = null
}

/**
 * The skill menu shut by ACTION // CANCEL: the skill the pig had is drawn
 * again (0x4934F3). Opening the menu put it away (0x492A6E), so the draw always
 * runs, its clip and its camera row with it (`turns/kept-turn.md` § Choosing
 * from the menu).
 */
export const drawAgain = (core: BattleCore): void => {
  const { state } = core
  state.handRow = putAwayRow(state.holding, state.handRow)
  state.holding = null
}
