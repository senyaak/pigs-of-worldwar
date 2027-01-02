// WHAT COMES DOWN AT THE TOP OF A TURN: the crates that waited for this handover,
// the skip-turn ladder's among them, then the pigs that start off the field, by
// aeroplane and under a canopy.
//
// `[exe]` `objects/pickup-turn.md`, `turns/crate-turn-camera.md`,
// `parachute/drop-heights.md` § The arrival, `army/final-army.md` § 5:
// `Game::NextTurn` picks the turn's pig and then runs 0x496E00, on every handover
// that does not end the battle, a missed or a lost turn's among them. It walks the
// pickups (0x497353..0x497394; lib/game/crateHandovers.ts), then the waiting pigs
// (0x4973A2..0x49743C; lib/game/game.ts, `letIn`), and gives each one it lets go to
// the camera, so the last has it. `[game+0x535]` goes up with any of them, and the
// start of the turn waits for a still world before a key or the time-out can end its
// card (mode 4's arm, 0x491119..0x4911E0). A missed turn's card waits for nothing: the
// byte outlives it, and the next turn waits.

import { beginAftermath, watchAftermath } from '../aftermath'
import { fromExeFrames } from '../ballistics'
import { awakeCount } from './awake'
import type { BattleCore } from './core'
import { flyOn } from './flight'
import { sargeUp } from './sargeVoice'
import type { Point } from '../pose'
import type { MapObject } from '../../formats/pog'

/** The still frames mode 4's arm asks for before it goes on (`0x415420(5)` at
 * 0x491177). */
const STILL_SECONDS = fromExeFrames(5)

/** How long the camera stays on one pig under its canopy: 125 hundredths (0x49127E). */
const HOP_SECONDS = 125 / 100

/** What a sum of steps may miss a whole number of frames by. */
const ROUNDING = 1e-9

/** Where a pickup is, in the air or down; null once it has been taken, in a death match
 * too, where the camera on it is let go (0x464772..0x46479F). */
const whereIs = ({ airDrops, scenery }: BattleCore, id: MapObject['id']): Point | null => {
  if (scenery.pickupModel(id) === null || scenery.heldAt(id) !== null) return null
  const at = scenery.at(id)
  const falling = airDrops.live().find((one) => one.id === id)
  return at === null || falling === undefined ? at : { ...at, y: falling.drop.y }
}

/** Bring in whatever this handover brings: `[game+0x40C]` has just been counted. */
export const bringIn = (core: BattleCore): void => {
  const { game, scenery, dropIn, state } = core
  // The hop's stamp starts with every handover (`[game+0x4B8]`).
  state.arrivalHop = 0
  state.arrivalStill = 0
  const crates = scenery.handedOver(game.handovers)
  const pigs = game.letIn()
  // A pig the score game sent back gives its point up and comes down from
  // where the respawn left it (0x46784B, lib/game/respawn.ts).
  for (const pig of pigs) dropIn.arrive(pig, core.respawns.arrived(pig))
  if (pigs.length > 0) {
    // The last pig let in, in mode 3 (0x4973FE, 0x49740C).
    state.visited = pigs[pigs.length - 1]
  } else if (crates.length > 0) {
    // The last crate (0x497382), in mode 0 (0x49738F).
    const id = crates[crates.length - 1]
    const at = whereIs(core, id)
    if (at === null) throw new Error(`crate ${id} was sent down from nowhere`)
    state.crateLook = { id, look: beginAftermath(at, `crate:${id}`) }
  }
  if (crates.length > 0 || pigs.length > 0) state.arriving = true
}

/** Whether the start of the turn is waiting for what came down: not while a missed
 * turn's card, or the turn end a poisoned pig's death opened in its place, has the
 * battle. */
export const arrivalHolds = ({ state }: Pick<BattleCore, 'state'>): boolean =>
  state.arriving && state.missed === null && state.walkAway === null && state.hurtWatch === null && state.sarge === null

/** The pigs that came in fall on, whichever beat has the frame, and the camera goes
 * down with its crate. The canopies are cut on a press at the start of a turn and in
 * no other mode (0x491126..0x49116D). */
export const arrivalsFall = (core: BattleCore, delta: number): void => {
  const { dropIn, state } = core
  if (!state.arriving) return
  const cut = state.cutRequested && arrivalHolds(core)
  state.cutRequested = false
  dropIn.update(delta, cut)
  if (state.crateLook === null) return
  const { id, look } = state.crateLook
  const at = whereIs(core, id)
  if (at !== null) watchAftermath(look, at, `crate:${id}`)
}

/**
 * Whether the world has stood still for `STILL_SECONDS` with no line of the
 * sergeant's up. The count starts again after a line as after a movement: 0x415420
 * puts it back to nought when it answers, and only then is he asked after (0x491192).
 */
export const stillEnough = (core: BattleCore, delta: number): boolean => {
  const { state } = core
  if (awakeCount(core) > 0) {
    state.arrivalStill = 0
    return false
  }
  state.arrivalStill += delta
  if (state.arrivalStill < STILL_SECONDS - ROUNDING) return false
  state.arrivalStill = 0
  return !sargeUp(state)
}

/** Every 125 hundredths the camera goes from its pig to the next one of the list still
 * under a canopy (0x491270..0x4912C0, 0x496CF0). On a crate it stays (0x4912B1), and on
 * nobody, its pig taken off the field on the way down (0x467228). */
const hop = (core: BattleCore, delta: number): void => {
  const { game, dropIn, state } = core
  state.arrivalHop += delta
  if (state.arrivalHop <= HOP_SECONDS + ROUNDING) return
  state.arrivalHop -= HOP_SECONDS
  if (state.crateLook !== null || core.shotCamera.view() !== null) return
  const next = game.nextOnList((state.visited ?? game.currentPig).id, (pig) => dropIn.underCanopy(pig))
  if (next !== null) state.visited = next
}

/**
 * The wait at the top of a turn; true while it has the frame. On the step it is over
 * the camera is the acting pig's again (0x4911A5..0x4911CB). No turn clock and no
 * driving meanwhile. The world's own step goes on, so it is held below the frame's
 * every-pig updates (lib/game/battle.ts).
 */
export const arrivalWait = (core: BattleCore, delta: number): boolean => {
  const { attack, emit, state } = core
  // The acting pig's own flight, if a pig coming down threw it; everybody else's is
  // stepped in every frame (lib/game/tumble.ts).
  flyOn(core, delta)
  attack.swallow()
  if (!stillEnough(core, delta)) {
    hop(core, delta)
    return true
  }
  state.arriving = false
  state.crateLook = null
  state.visited = null
  // …and from nobody, where a death match took the pig it was on off the field again
  // (0x467228; lib/game/battle/hitCamera.ts, `respawned`).
  core.shotCamera.clear()
  emit({ kind: 'cameraReset' })
  return false
}
