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
// The rest of the battle runs on: the pause and leaving through it, the airship
// nobody asks for (0x4916D5), and a blow on the acting pig, which ends the turn
// from inside the damage (0x467C6B, 0x467D4F). The flag goes down with the next
// turn (0x48F5DE). A settle beat (0x495420) would lower it too, and nothing starts
// one here: a drop point answers only a pig down on the ground (0x4A78B4).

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

/**
 * The press found up again in normal mode (0x493B57). Done as the time it gave
 * runs out rather than on every step: a step of the exe's is those same 4
 * hundredths, and a step here is shorter.
 */
export const blowAgain = (core: BattleCore): void => {
  if (!core.state.blowPressed || core.game.timeLeft > 0) return
  if (normalMode(core) && pigMayAct(core)) blowFromVehicle(core)
}
