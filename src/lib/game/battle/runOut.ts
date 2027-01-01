// WHAT THE TURN CLOCK RUNNING OUT DOES BESIDE ENDING THE TURN: the camera, and
// the end put off when the pig is in the middle of something.
//
// Read in `turns/run-out-camera.md` and `turns/clock-hold.md` (the disasm repo),
// the clock block 0x48FEAE..0x4901FC. Its step is `runClock`'s and what follows
// it `clockBeat`'s (lib/game/battle/turnEnd.ts); these are the arms they take:
//
// - with a laid charge still lying, the camera goes to it (0x490055..0x49009D),
//   once a turn like the run-out's sound;
// - with the pig in a clip, or the wait after one running, the end of the turn
//   is put off to the end of it and no camera moves (0x4900FF..0x4901E3);
// - otherwise the turn ends there, with the camera every end of a turn has
//   (lib/game/battle/endTurnCamera.ts).

import { PressAfter } from '../pressView'
import type { BattleCore } from './core'

/**
 * The camera to the charge the acting pig laid, if one still lies: only from
 * the pig (0x49006E), so not while the camera is on what a blow left.
 */
export const cameraToCharge = ({ game, grenades, chargeCamera, state }: BattleCore): void => {
  const charge = grenades.laid(game.currentPig.id)
  if (charge !== null && state.aftermath === null) chargeCamera.take(charge, game.currentPig)
}

/**
 * The end of the turn put off to the end of what the pig is doing.
 *
 * - A MINE's clip hands the pig its four seconds all the same: under four were
 *   left at its press, so the fire routine forced its wait, and the clip's end
 *   takes that arm before the run-out's (0x494598, ahead of 0x494641).
 * - 52 HEALING HANDS and 54 PICK POCKET go to the turn's end from their clip
 *   with no call of a camera (0x494641), where the pig handed back would have
 *   had mode 4: the press view stays up until the next turn.
 * - Anything else, a door's clip among it, is waited out as a spent turn is.
 */
export const putOffTheEnd = ({ state }: BattleCore): void => {
  if (state.mineLay !== null) {
    state.mineLay.owed = true
    state.endsWithMove = true
    return
  }
  state.spent = true
  if (state.press !== null) state.press = { ...state.press, after: PressAfter.Still }
}

/**
 * A jump over in the four seconds of a mine whose clip the clock ran out in
 * (lib/game/battle/mineLay.ts). The run-out left `[game+0x517]` and
 * `[game+0x518]` up and a jump fires nothing, so its end is the way to the turn's
 * end and not back to the pig (0x494641, 0x494678; `turns/mine-four-seconds.md`
 * § The run-out inside the gesture). Nothing of the camera's goes with it.
 *
 * The launch is not asked for: the press alone puts mode 11, and only a crouch
 * holds it. So a running jump whose step ends in the water ends the turn as well,
 * with no jump (`turns/run-away-modes.md` § The jump's mode 11).
 */
export const endAfterMove = ({ state }: BattleCore): void => {
  if (state.endsWithMove) state.spent = true
}

/**
 * A door, in or out, taken in them: it is fired as a weapon is (0x4935E5), and the
 * fire routine writes the door's own record over the two flags, nought in both
 * (0x49432E..0x494340). So the climb gives the pig back with the time it has left
 * (0x494729), and so does a jump after it. What keeps the run-out's sound to once
 * a turn stays up.
 */
export const doorTaken = ({ state }: BattleCore): void => {
  state.endsWithMove = false
}
