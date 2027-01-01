// WHERE THE CAMERA GOES AS A TURN ENDS: `Game::EndTurn`'s own two moves
// (0x494434..0x494466), the same whoever ends it (`turns/run-out-camera.md`,
// `damage/hit-cancels-attack.md` § The turn):
//
// - the clock run out with nothing put off (0x49015A, lib/game/battle/turnEnd.ts);
// - a blow on the pig being played (0x467C6B), a hurt the training ground lets it
//   live through (0x467C9D) and one that takes it apart (0x467CC5);
// - its death in the water (0x467D4F), for want of a shore (0x47320F), crushed in a
//   wall (0x46D7BB) or past the map's edge (0x46D039);
// - its jetpack bursting under it (0x434F81), whose press is still under way.
//
// A death under the follow camera, up on something else, has a call of the death's own
// besides, which gives the dying pig the view (0x468AAE..0x468ADE):
// senyaak/pigs-of-worldwar#1503.
//
// The pig the turn's end finds on nothing is not among them: that is the pass's, once
// the turn is over (lib/game/battle/hurtWatch.ts).

import type { Aftermath } from '../aftermath'
import { handling } from '../events'
import type { BattleEvent } from '../events'
import type { Pig } from '../game'
import { HAND_LOOK, NO_LOOK } from '../handLook'
import { HandRow } from '../handRow'
import { TakenArm, putAwayStamps, takenArm } from '../inHandSwitch'
import { StrikeLook } from '../strikeCamera'
import type { BattleCore } from './core'
import { pressUp } from './waits'

/** Whether a wait's look is on no thing of its own but the pig: the bare spot a blow
 * left is nothing the exe's camera goes to. */
const onPigOrSpot = (look: Aftermath, pig: Pig): boolean => look.on === null || look.on === `pig:${pig.id}`

/** Whether the camera's subject is the pig being played, whatever view it is in
 * (0x494434..0x494459): not its shot or the place that left, a strike, a charge, a
 * crate coming down or another pig. */
const cameraOn = (core: BattleCore, pig: Pig): boolean => {
  const { chargeCamera, shotCamera, strikeCamera, state } = core
  const strike = strikeCamera.view()
  const look = state.aftermath ?? state.crateLook?.look ?? null
  return (
    chargeCamera.view() === null &&
    !shotCamera.holds() &&
    (strike === null || (strike.look === StrikeLook.Pig && strike.pig === pig.id)) &&
    (state.visited === null || state.visited === pig) &&
    (look === null || onPigOrSpot(look, pig))
  )
}

/**
 * `Game::EndTurn`'s camera. `held` is the weapon the end of the turn puts away, null
 * with none out or with its shot under way.
 *
 * - On anything but the pig the follow camera is not asked for (0x494456). The put-away's
 *   own view is not modelled there: the hand is empty by then.
 * - It goes to mode 2 on the pig from wherever it stands (0x49445E), or stays in mode
 *   2. With nothing to put away that is all.
 * - A weapon in hand is then put away (0x494466), which stamps mode 4's blade row and
 *   asks for mode 4: behind the pig with a cut, or for a skill with a targeting view,
 *   back from there with a glide (0x493CD3..0x493D38; lib/game/inHandSwitch.ts).
 *
 * Either way the sight the pig was looking down is gone, the aim key held or not: it
 * was the old mode's.
 */
export const endTurnCamera = (core: BattleCore, held: Pig['holding']): void => {
  const { game, blastCamera, strikeCamera, homingAim, sights, emit, state } = core
  const pig = game.currentPig
  if (blastCamera.open() || !cameraOn(core, pig)) return
  sights.refuse()
  state.visited = null
  state.hitLying = null
  strikeCamera.clear()
  if (held === null || !putAwayStamps(held)) {
    state.spotUnseen = false
    state.leftLook = NO_LOOK
    blastCamera.follow(pig)
    return
  }
  state.spotUnseen = true
  state.handRow = HandRow.Blade
  state.leftLook = HAND_LOOK
  homingAim.putAway()
  if (takenArm(held) !== TakenArm.Targeting) emit({ kind: 'cameraReset' })
}

/** What the wait after a blow shows: nothing of its own while the spot is not the
 * camera's, until a crate or another pig takes it, or the crate turn leaves the chase
 * on the pig (`keeps`). */
export const waitLook = ({ game, state }: BattleCore): Aftermath | null => {
  const look = state.aftermath ?? state.crateLook?.look ?? null
  return look !== null && state.spotUnseen && look.keeps === null && onPigOrSpot(look, game.currentPig) ? null : look
}

/** What the pig being played has to put away: the weapon it has out, unless it was
 * used or its press is under way (`[game+0x45D]`, 0x493D18). */
const putAwayNow = ({ game, ownAim, state }: BattleCore, pressed: boolean): Pig['holding'] =>
  state.spent || pressed || !ownAim.out(game.currentPig) ? null : game.currentPig.holding

/** The deaths that end the turn themselves: every one but a pig the turn's end finds
 * on nothing. */
const endsTurn = ({ gibbed, drowned, crushed, noShore }: Extract<BattleEvent, { kind: 'killed' }>): boolean =>
  gibbed === true || drowned === true || crushed === true || noShore !== undefined

/** What the camera hears on the battle's bus. Registered ahead of the listeners that
 * call the press off (lib/game/battle/attackCut.ts) and mark the turn `spent`
 * (lib/game/battle/listeners.ts): it reads both as they stood. */
export const listenEndTurnCamera = (core: BattleCore): void => {
  const { game, state } = core
  const hit = (): void => {
    endTurnCamera(core, putAwayNow(core, state.pressedAtHurt))
    state.pressedAtHurt = false
  }
  core.bus.on(
    handling({
      // The hurt is heard before its blow is, and calls the press off between.
      hurt: ({ pig }) => {
        if (pig === game.currentPig.id) state.pressedAtHurt = pressUp(core)
      },
      damaged: ({ pig, blow }) => {
        if (blow === true && pig === game.currentPig.id) hit()
      },
      spared: ({ pig }) => {
        if (pig === game.currentPig.id) hit()
      },
      // Heard ahead of the pack's blast, which has thrown nobody yet (0x434FDB).
      pilotThrown: ({ pig }) => {
        if (pig === game.currentPig.id) endTurnCamera(core, null)
      },
      killed: (death) => {
        if (death.pig === game.currentPig.id && endsTurn(death)) endTurnCamera(core, putAwayNow(core, pressUp(core)))
      }
    })
  )
}
