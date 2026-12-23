// A COMPUTER PIG IN A VEHICLE STRIKES WITH 0x43, and the turn is held — a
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
// turn (0x48F5DE).
//
// **A settle beat frees it** (0x495420, lib/game/battle/settleBeat.ts): the wait
// presses nothing, and on its way back to the turn it puts 0x43 away and lowers the
// flag (0x494729, 0x494763..0x494794 → 0x4944F0; the arm's other way out lowers it
// too, 0x4947DD), `letBlowGo`. The clock runs out on that step or in the wait
// itself, and either way the turn passes. The turn began with everything still
// (0x49529B..0x49530B) and the held hull does not move, so only what the computer
// set going just before its press can start one: a piece of scenery knocked loose
// earlier, which its hull touched as it turned (0x48EB46..0x48EE0D), and what stood
// on it. That un-hides a scout disguised there, his decoy woken and gone
// (0x48E758..0x48E76E, 0x48D779, 0x47D433), lands one of its pigs while another is
// still in the air (0x470B2F), or breaks the piece, whose map command makes a crate
// or a medal (0x4AA2BB, 0x4AA495, 0x4AA5CB). None of the three opens the beat here
// yet: the gaps are in docs/facts/computer-plan.md (#908, #1140, #1713). The other
// callers cannot come: a drop point answers a thing that enters another tile
// (0x4A7A2E, 0x4A7C72), and the way out of a vehicle or a building wants a press
// (0x47CAA0, 0x47CB51).

import { ClockHold } from '../clockHold'
import { HandRow } from '../handRow'
import type { BattleCore } from './core'
import { pigMayAct } from './mayAct'
import { belowEleven, normalMode } from './normalMode'

/** The wait, +0x18 of the record: 4 hundredths (0x494315). */
const BLOW_WAIT = 0.04

/** The fire routine's tail and the wait's arm (0x49425C..0x494377,
 * 0x4945A5..0x494631). */
export const blowFromVehicle = ({ game, state }: BattleCore): void => {
  state.blowPressed = true
  state.blowAnswered = true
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

/** The settle beat hands the turn back with the press flag up: 0x43 goes out of
 * the hand and the flag goes down (0x494763..0x494794 → 0x4944F0). */
export const letBlowGo = ({ game, state }: BattleCore): void => {
  if (!state.blowPressed) return
  state.blowPressed = false
  game.currentPig.holding = null
}

/**
 * The seconds the dashboard's clock shows: the time left, but the turn's length
 * less the wait after a step that pressed again (0x458B31..0x458B44, 0x4945F7).
 * A turn a blow has ended, or one in a settle beat, presses no more and shows
 * the time left. So does the
 * pause, which opens after the clock's block and ahead of the press
 * (0x4903C1..0x490402): the dashboard's paint asks for that itself.
 */
export const clockShown = (core: BattleCore): number =>
  core.state.blowPressed && belowEleven(core) ? core.game.turnSeconds - BLOW_WAIT : core.game.timeLeft
