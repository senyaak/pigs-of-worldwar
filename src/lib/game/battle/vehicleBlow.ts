// A COMPUTER PIG IN A VEHICLE STRIKES WITH 0x43, and the turn never ends — a
// defect of the exe's, built as the exe has it (docs/facts/exe-fixes.md).
//
// Read in `ai/vehicle-blow.md` and `turns/press-flag.md` (the disasm repo).
// What the player sees: the gauge comes up and the camera stands back, the pig
// presses, and nothing is fired. The camera comes back in, and the game stays in
// that turn.
//
// 0x43 is past the end of the fire routine's switch (0x493E8B), so the press
// comes to its tail 0x49425C, which reads the skill's record past the end of the
// table: a wait of 4 hundredths. That wait's arm sets the turn's time left to it,
// lets the clock go and brings the camera back (0x4945A5..0x494631). The press
// flag `[game+0x45D]` is left up, and with it up:
//
// - normal mode presses again on every step the pig may act (0x493B57);
// - the clock running out finds the press busy and ends nothing (0x490137).
//
// The arm puts the turn's ELAPSED time to the wait as well (0x4945F7), and the
// dashboard draws the length less that one (0x458B31..0x458B44): the clock drawn
// stands at the whole turn. The clock's block works it out again at the top of
// the next step, 4 hundredths on: the length exactly. So the tick finds nothing
// left and is silent (0x490825), and the run-out, which needs more than the
// length (0x48FFF3), is not met: a step here is shorter than those 4 hundredths.
//
// The rest of the battle runs on: the pause and leaving through it, the airship
// nobody asks for (0x4916D5), and a blow on the acting pig, which ends the turn
// from inside the damage (0x467C6B, 0x467D4F). The flag goes down with the next
// turn (0x48F5DE). A settle beat (0x495420) would lower it too, and nothing starts
// one here: a drop point asks a pig only as it enters another tile
// (0x4A8A4E..0x4A8AD8), and the held hull does not move; and nobody comes down
// from a fall (0x470B2F), the turn having begun with everybody down and no blow
// struck since.

import { ClockHold } from '../clockHold'
import { HandRow } from '../handRow'
import type { BattleCore } from './core'
import { pigMayAct } from './mayAct'
import { normalMode } from './normalMode'

/** The wait, +0x18 of the record: 4 hundredths (0x494315). */
const BLOW_WAIT = 0.04

/** The fire routine's tail and the wait's arm (0x49425C..0x494377,
 * 0x4945A5..0x494631). */
export const blowFromVehicle = ({ game, state }: BattleCore): void => {
  state.blowPressed = true
  game.hurryTurn(BLOW_WAIT)
  state.clockHold = ClockHold.Down
  // The camera's blade row (0x494614), and `[game+0x519]` (0x494627).
  state.handRow = HandRow.Blade
  state.chargeWait = true
}

/** The press found up again on every step of normal mode (0x493B57). */
export const blowAgain = (core: BattleCore): void => {
  if (!core.state.blowPressed) return
  if (normalMode(core) && pigMayAct(core)) blowFromVehicle(core)
}

/**
 * The seconds the dashboard's clock shows: the time left, but the turn's length
 * less the wait after a step that pressed again (0x458B31..0x458B44, 0x4945F7).
 * A turn a blow has ended presses no more and shows the time left. So does the
 * pause, which opens after the clock's block and ahead of the press
 * (0x4903C1..0x490402): the dashboard's paint asks for that itself.
 */
export const clockShown = (core: BattleCore): number =>
  core.state.blowPressed && normalMode(core) ? core.game.turnSeconds - BLOW_WAIT : core.game.timeLeft
