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

import { ClockHold } from '../clockHold'
import type { Pig } from '../game'
import { firedRow } from '../handRow'
import { isMine } from '../mines'
import { pressBegins } from '../pressView'
import { SKILL } from '../skills'
import { PLANTED_SECONDS, endsTurn, hurryFor } from '../spend'
import type { BattleCore } from './core'
import { endTurnBeat } from './turnEnd'

/** The press answered; true when it was SKIP TURN and the turn is ending. */
export const fireButton = (core: BattleCore, acting: Pig): boolean => {
  const { game, jetpack, emit, attack, state } = core
  // **A JETPACK NOT ON THE BACK DOES NOT FIRE.** `Pig::MayAct` refuses 50
  // unless the pack is worn (0x467A49..0x467A61, asked at 0x493739): after a
  // let-go pilot's landing on dry ground the press does nothing until 50 is
  // taken in hand again (`weapons/jetpack-let-go.md`, lib/game/jetpack.ts
  // `worn`).
  if (acting.holding === SKILL.JETPACK && !jetpack.worn(acting)) attack.swallow()
  // **NOTHING IS FIRED STANDING IN THE WATER.** `Pig::MayAct` refuses every
  // press while `[pig+0x384]`, the frames in water, is above 0 (0x467A88,
  // asked at 0x493739; `weapons/fire/may-act.md`) — SKIP TURN's included,
  // whose answer is the same press (`Pig::Attack`, 0x46963A). A doused or
  // let-go jetpack pilot handed back in the water flies again only once it is
  // out (`weapons/jetpack-doused.md` § The turn comes back in the water).
  if (core.drowning.soaked(acting) > 0) attack.swallow()

  // What the fire button set going — the whole of it, including WHICH weapon
  // answers (lib/game/attack.ts). SKIP TURN is the one answer this frame has
  // to act on itself, because ending a turn is the battle's business.
  // The skill pressed, asked BEFORE the press is answered: a heal can spend
  // the last charge and empty the hand inside it.
  const pressed = acting.holding
  const answered = attack.begin(acting, state.holding)
  // A USE, which the skip-turn ladder counts: SKIP TURN one more pass in a
  // row, anything else back to nought (0x469610; lib/game/skipLadder.ts).
  if (answered !== 'none') core.skipLadder.used(acting.id, pressed)
  // …and a press that went anywhere stops the turn clock: the press raises
  // the hold the moment its charge is above nought (0x493B50) — at once for a
  // skill with no gauge (0x493A98), from the first frame of the charge for
  // one with a gauge. Only the shot lets it go again (lib/game/clockHold.ts).
  if (answered !== 'none') state.clockHold = ClockHold.Up
  if (answered === 'skip') {
    emit({ kind: 'skillUsed' })
    // Through the same beat the clock running out goes through: a skipped turn
    // is still a turn ending.
    endTurnBeat(core)
    return true
  }
  // …and a weapon that WENT OFF spends the turn, unless it is one of the
  // thirteen that do not — the planted explosives and the skills that are not
  // blows (lib/game/spend.ts). Asked of the PIG rather than of the cached
  // `holding`, which is only synced further down the frame and is a frame stale
  // here.
  if (answered === 'used') {
    // The PRESS VIEW goes up on the press of a mine, a charge or a hero or
    // scout skill: `Pig::Fire` asks for camera mode 0x10 before anything its
    // arms do (lib/game/pressView.ts). Nothing for anything else.
    state.press = pressBegins(pressed)
    // …and what the fire does to mode 4's row: a mine or a charge leaves the
    // blade row, SHOCKWAVE the thrown one (lib/game/handRow.ts).
    state.handRow = firedRow(pressed, state.handRow)
    // The exe counts it here too — this is the arm its own fire dispatcher
    // increments `[gameMode+0x334]` from (0x493E7A).
    state.weaponUses++
    if (endsTurn(acting.holding)) state.spent = true
    // A MINE keeps the turn, and the fire routine counts the mines laid this
    // turn, `[game+0x534]` (0x493ED9): from the SECOND on — or on any mine
    // laid with under four seconds left, which is #933's — the tail forces
    // the wait to 400 hundredths and `[game+0x516]` up (0x4942E6..0x494359):
    // four seconds, and the turn runs out at their end
    // (`turns/mine-four-seconds.md`).
    else if (isMine(acting.holding)) {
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
    else if (hurryFor(acting.holding) > 0) {
      game.hurryTurn(hurryFor(acting.holding))
      // `[game+0x519]` goes up in the same arm as the clock's cut (0x494627).
      state.chargeWait = true
    }
  }
  return false
}
