// THE FIRE BUTTON, seen from the turn: its one write, and what a use spends
// (lib/game/spend.ts). What the press sets going is lib/game/attack.ts.
//
// **NOTHING COUNTS A PIG'S USES OF A TURN.** After a skill that keeps the turn
// the pig is the player's again and may fire again, the same skill or
// another, as often as it has rounds, the clock runs and `Pig::MayAct` says
// yes (`turns/kept-turn.md` § FIRE again: the fire routine asks nothing of the
// turn before its switch, 0x493E40..0x493E9C). What stops a second blow is
// elsewhere: a skill that ends the turn ends it (`spent`, the beat swallows the
// press), a planted charge empties the hand (lib/game/attack.ts) and shuts the
// skill menu for the rest of the turn (`chargeWait`, lib/game/battle/view.ts).

import { STRIKE_CARGO } from '../airStrike'
import { ClockHold } from '../clockHold'
import type { Pig } from '../game'
import { firedRow } from '../handRow'
import { isMine } from '../mines'
import { pressBegins } from '../pressView'
import { PLANTED_SECONDS, endsTurn, hurryFor } from '../spend'
import { VEHICLE_BLOW } from '../weapons'
import type { BattleCore } from './core'
import { pigMayAct } from './mayAct'
import { endTurnBeat } from './turnEnd'
import { blowAgain, blowFromVehicle } from './vehicleBlow'
import { doorPlaying } from './waits'
import { usedOutOfHand } from './weaponOut'

/**
 * **`Pig::MayAct` ASKED OF THE CHARGE**, on every frame the gauge fills: the
 * press handler asks it before it looks at the button (0x493739). Refused, the
 * charge is lost and the clock's hold with it (0x493742..0x49376D;
 * `weapons/fire/may-act.md` § What a refusal does). Nothing has been used, so
 * the turn goes on; the button has to come up and go down again to charge.
 */
export const refuseCharge = (core: BattleCore): void => {
  const { attack, state } = core
  if (attack.charging() && !pigMayAct(core) && attack.loseCharge()) state.clockHold = ClockHold.Down
}

/**
 * A weapon USED: a press that fired at once, a gauge let go
 * (lib/game/battle/hands.ts) or a skill the menu fired
 * (lib/game/battle/menuFire.ts) — the fire routine 0x493E40 every way.
 * `pressed` is the skill the press was made with.
 */
export const useWeapon = (core: BattleCore, acting: Pig, pressed: Pig['holding']): void => {
  const { game, state } = core
  // The computer's 0x43 fires nothing, and none of what follows is its: that is
  // `Pig::Fire`'s, or an arm's of the fire routine's switch.
  if (pressed === VEHICLE_BLOW) {
    blowFromVehicle(core)
    return
  }
  // A USE, which the skip-turn ladder counts: SKIP TURN one more pass in a
  // row, anything else back to nought (0x469610; lib/game/skipLadder.ts).
  core.skipLadder.used(acting.id, pressed)
  // The PRESS VIEW goes up on the press of a mine, a charge or a hero or
  // scout skill: `Pig::Fire` asks for camera mode 0x10 before anything its
  // arms do (lib/game/pressView.ts). Nothing for anything else.
  state.press = pressBegins(pressed)
  // …gliding, whatever a pause did to the last one's camera.
  state.pressCut = null
  // …and a shot down the barrel cam puts the barrel back on the picture
  // (0x493B7A..0x493B8C; lib/game/hiddenBarrel.ts).
  core.hiddenBarrel.show()
  // …and what the fire does to mode 4's row: a mine or a charge leaves the
  // blade row, SHOCKWAVE the thrown one (lib/game/handRow.ts).
  state.handRow = firedRow(pressed, state.handRow)
  // The exe counts it here too — this is the arm its own fire dispatcher
  // increments `[gameMode+0x334]` from (0x493E7A).
  state.weaponUses++
  // 58 or 59 called: `[game+0x536]` (0x494208).
  if (STRIKE_CARGO.has(pressed)) state.airCalled = true
  // A weapon that WENT OFF spends the turn, unless it is one of the
  // thirteen that do not — the planted explosives and the skills that are not
  // blows (lib/game/spend.ts). Asked of the skill PRESSED, whose record the
  // fire routine's tail copies (0x494315..0x494340): the hand is empty by now
  // when the press spent its last slot, as 57's does.
  if (endsTurn(pressed)) state.spent = true
  // A MINE keeps the turn, and the fire routine counts the mines laid this
  // turn, `[game+0x534]` (0x493ED9): from the SECOND on — or on any mine
  // laid with under four seconds left, which is #933's — the tail forces
  // the wait to 400 hundredths and `[game+0x516]` up (0x4942E6..0x494359):
  // four seconds, and the turn runs out at their end
  // (`turns/mine-four-seconds.md`).
  else if (isMine(pressed)) {
    state.minesLaid++
    if (state.minesLaid >= 2) {
      game.hurryTurn(PLANTED_SECONDS)
      // …the wait forced, and with it `[game+0x519]` (0x494627).
      state.chargeWait = true
    }
  }
  // A PLANTED charge keeps the turn and takes the clock down to four seconds
  // instead: enough to get clear of the thing, and not enough to do anything
  // else with. TNT's own fuse is nearer six, so it goes off in the beat the
  // turn ends through (lib/game/walkAway.ts waits for it).
  else if (hurryFor(pressed) > 0) {
    game.hurryTurn(hurryFor(pressed))
    // `[game+0x519]` goes up in the same arm as the clock's cut (0x494627).
    state.chargeWait = true
  }
  // …and some uses take the weapon out of the hand themselves.
  usedOutOfHand(core, acting, pressed)
}

/** The press answered; true when it was SKIP TURN and the turn is ending. */
export const fireButton = (core: BattleCore, acting: Pig): boolean => {
  const { emit, attack, state } = core
  blowAgain(core)
  // **THE GATE**, `Pig::MayAct` at 0x493739 (lib/game/mayAct.ts): a press it
  // refuses is dropped — SKIP TURN's included, whose answer is the same press
  // (`Pig::Attack`, 0x46963A). A press that goes to what the pig already has
  // in the world is not the pig's own and is not asked it (0x494829).
  // Nor is one read while a door's clip runs (`doorPlaying`): the press handler
  // runs in mode 6 alone (0x491580..0x49158C).
  if (doorPlaying(core) || (!attack.elsewhere(acting) && !pigMayAct(core))) attack.swallow()

  // What the fire button set going — the whole of it, including WHICH weapon
  // answers (lib/game/attack.ts). SKIP TURN is the one answer this frame has
  // to act on itself, because ending a turn is the battle's business.
  // The skill pressed, asked BEFORE the press is answered: a heal can spend
  // the last charge and empty the hand inside it.
  const pressed = acting.holding
  const answered = attack.begin(acting, state.holding)
  // …and a press that went anywhere stops the turn clock: the press raises
  // the hold the moment its charge is above nought (0x493B50) — at once for a
  // skill with no gauge (0x493A98), from the first frame of the charge for
  // one with a gauge. Only the shot lets it go again (lib/game/clockHold.ts).
  if (answered !== 'none') state.clockHold = ClockHold.Up
  if (answered === 'skip') {
    // One more pass in a row (0x469610; lib/game/skipLadder.ts).
    core.skipLadder.used(acting.id, pressed)
    emit({ kind: 'skillUsed' })
    // Through the same beat the clock running out goes through: a skipped turn
    // is still a turn ending.
    endTurnBeat(core)
    return true
  }
  if (answered === 'used') useWeapon(core, acting, pressed)
  return false
}
