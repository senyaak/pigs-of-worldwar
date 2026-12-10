// THE FIRE BUTTON, seen from the turn: its one write, ONE BLOW A TURN, and what
// a use spends (lib/game/spend.ts). What the press sets going is
// lib/game/attack.ts.

import { ClockHold } from '../clockHold'
import type { Pig } from '../game'
import { firedRow } from '../handRow'
import { isMine } from '../mines'
import { pressBegins } from '../pressView'
import { SKILL } from '../skills'
import { MINE_HURRY_SECONDS, endsTurn, hurryFor } from '../spend'
import type { BattleCore } from './core'
import { endTurnBeat } from './turnEnd'

/** The press answered; true when it was SKIP TURN and the turn is ending. */
export const fireButton = (core: BattleCore, acting: Pig): boolean => {
  const { game, grenades, jetpack, guided, emit, attack, state } = core
  // ONE BLOW A TURN: a pig that has already used a weapon answers the fire key
  // with nothing at all. Everything that ENDS the turn takes care of itself —
  // the beat is running by then and swallows the press anyway — so this is here
  // for the charges, which keep the turn and must not be planted twice.
  //
  // **Except while something it THREW is still live.** Play: "ты сломал взрывание
  // гранаты — больше нельзя нажать F чтобы подорвать по желанию." Right: the
  // hand-detonator lives inside `attack.begin`, so swallowing the press took the
  // grenade's own second use with it. Setting off what is already in the air is
  // not a second blow — it is the end of the first one.
  // …and neither is a HEAL: the hands are not a blow (they never set `struck`
  // below), and a pig that HAS struck — a charge planted, say — may still lay
  // them on inside the same turn. A MINE needs no exemption: the FIRST lay
  // does not set `struck` at all, and the SECOND sets it deliberately —
  // that is the "нельзя больше ничего использовать" half of its budget.
  if (
    state.struck &&
    acting.holding !== SKILL.SKIP_TURN &&
    acting.holding !== SKILL.HEALING_HANDS &&
    // A pocket picked is not a blow either — the exe's record keeps the
    // turn whole (lib/game/pickpocket.ts).
    acting.holding !== SKILL.PICK_POCKET &&
    // …and neither is putting a passenger out of a carrier: 62 keeps the turn
    // and costs nothing of its own (lib/game/spend.ts, lib/game/ejectPig.ts).
    acting.holding !== SKILL.EJECT_PIG &&
    // The exemption is the shot the press GOES to, `[pig+0x16C]`, not a shot
    // in the air: with none parked the press is the pig's own (0x494829) and
    // this rule answers it — an AIRBURST's sub-shells falling make no second
    // blow (lib/game/lobs.ts `parked`).
    !grenades.parked(acting.id) &&
    // …and letting go of a JETPACK is the end of the ride, not a second blow.
    !jetpack.bailable() &&
    // …nor is blowing up the GUIDED MISSILE in flight.
    !guided.live()
  ) {
    attack.swallow()
  }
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
    // HEALING HANDS is the one use that is not a BLOW: the turn is not spent
    // (lib/game/spend.ts), and it does not take the turn's one strike either —
    // heal, walk on, and the rifle still answers. What it cannot do twice is
    // covered by its own bookkeeping: the charge only goes on a heal that
    // LANDED (lib/game/healing.ts). A MINE spends no strike either — its
    // budget below closes the hand itself, on the second lay.
    // …and neither does the JETPACK: a pilot that let go keeps its turn and
    // may fire again, the same skill or another, as the exe counts no uses
    // (`turns/kept-turn.md` § FIRE again); the pack's burst with its pilot on
    // is what ends the turn (lib/game/spend.ts).
    if (
      acting.holding !== SKILL.HEALING_HANDS &&
      acting.holding !== SKILL.PICK_POCKET &&
      acting.holding !== SKILL.EJECT_PIG &&
      acting.holding !== SKILL.JETPACK &&
      !isMine(acting.holding)
    )
      state.struck = true
    // The exe counts it here too — this is the arm its own fire dispatcher
    // increments `[gameMode+0x334]` from (0x493E7A).
    state.weaponUses++
    if (endsTurn(acting.holding)) state.spent = true
    // A MINE has a BUDGET instead of a bill, and the numbers are PLAY's
    // (lib/game/spend.ts): the FIRST lay of a turn is free and the clock
    // runs on; the SECOND squeezes the clock to five seconds and closes
    // the hand — `struck` from here, so nothing else is used this turn
    // ("вторая мина уже не бесплатна - остаётся 5 секунд и нельзя больше
    // ничего использовать").
    else if (isMine(acting.holding)) {
      state.minesLaid++
      if (state.minesLaid >= 2) {
        game.hurryTurn(MINE_HURRY_SECONDS)
        // …the wait forced, and with it `[game+0x519]` (0x494627).
        state.chargeWait = true
        state.struck = true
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
