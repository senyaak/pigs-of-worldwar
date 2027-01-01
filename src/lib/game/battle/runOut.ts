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

import { isMine } from '../mines'
import { PressAfter } from '../pressView'
import { PLANTED_SECONDS } from '../spend'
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
  if (state.press !== null && isMine(state.press.skill)) {
    state.mineOwed = true
    return
  }
  state.spent = true
  if (state.press !== null) state.press = { ...state.press, after: PressAfter.Still }
}

/**
 * A mine's clip over with its four seconds owed: the clock set to them afresh
 * and the skill menu shut (0x4945C9..0x4945F7, 0x494627;
 * `turns/mine-four-seconds.md`). The run-out was this turn's, so their end
 * neither sounds nor moves the camera to a charge.
 */
export const payMine = ({ game, attack, state }: BattleCore): void => {
  if (!state.mineOwed || attack.busy()) return
  state.mineOwed = false
  game.hurryTurn(PLANTED_SECONDS)
  state.chargeWait = true
}
