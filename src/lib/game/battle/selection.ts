// PIG SELECTION, mode 5 under the SELECT PIG option: the side's cursor moved
// off a pig that cannot play at the handover, the mode's step once the turn's
// card is over, and the pick that hands the turn to NORMAL (lib/game/
// selectPig.ts carries the read).

import { nobodyCanAct } from '../missedTurn'
import type { Pig } from '../game'
import { SELECTION_SECONDS, PASS_SECONDS, nextAble, openSelection as freshSelection, pigAfter, pigBefore, selectionPass } from '../selectPig'
import type { SelectionInput } from '../selectPig'
import { openingReact } from '../turnReact'
import type { BattleCore } from './core'
import { standIdle } from './dress'
import { focus } from './handover'
import { turnPass } from './turnPass'

/** Whether the pig may take the turn: standing on the field and not frozen —
 * `Pig::CanTakeTurn` (0x46A7C0) beside the dead test (0x48F87B, 0x491406). */
const ableOf =
  (core: BattleCore) =>
  (pig: Pig): boolean =>
    core.game.standingPig(pig) && !core.freeze.frozen(pig)

/** The acting side's cursor to its pig `at`, and the turn's camera and hands
 * onto that pig — `SetCurrentPig` then `SetSubject` (0x4926AF/0x4926C4 and
 * the five like them). */
const seat = (core: BattleCore, at: number): void => {
  if (at < 0) {
    console.warn(`${core.game.currentPlayer.name} has no pig for the cursor`)
    return
  }
  core.game.seatPig(at)
  focus(core, core.game.currentPig)
}

/**
 * **The option's arm of the handover** (0x48F870..0x48F8BB): the side keeps
 * the pig its cursor is on (lib/game/game.ts, `endTurn`), and only a pig that
 * is dead or cannot act is left, for the next that can (0x499400). A side
 * nobody of which can act goes to mode 3 whatever the option, its cursor
 * moved on by `Team::NextPig` (0x499120 at 0x48F830, 0x48F926..0x48F938).
 * Before the handover's `focus`, so this moves nothing but the cursor.
 */
export const seatSelected = (core: BattleCore): void => {
  const { game, freeze } = core
  const side = game.currentPlayer.pigs
  const cursor = game.currentPlayer.activePig
  // A pig off the field counts only outside the score game (`Game.sitsOut`),
  // as at the handover's own ask of 0x499120.
  const at = nobodyCanAct(side, freeze.frozen, (pig) => game.sitsOut(pig))
    ? pigAfter(side, cursor, (pig) => game.standingPig(pig))
    : ableOf(core)(side[cursor])
      ? cursor
      : nextAble(side, cursor, ableOf(core))
  if (at < 0) {
    console.warn(`${game.currentPlayer.name} is handed a turn with no pig to seat`)
    return
  }
  game.seatPig(at)
}

/** The turn goes into PIG SELECTION once its card is over (0x48FE61). */
export const openSelection = (core: BattleCore): void => {
  core.state.selection = freshSelection()
}

/**
 * The side's input this pass, for the mode's next step (0x491497 → 0x492660).
 *
 * **A press stands until a step reads it.** The exe reads the pad once a
 * frame, so a key down that frame and not the last always reaches mode 5
 * (0x49268D..0x49269B, 0x4926D5..0x4926EA, 0x49275E..0x49276E). The input
 * here comes once a DRAWN frame, more often than the steps — about 140 a
 * second against 60, measured in the running build, where half the presses
 * held 150 ms moved nothing (senyaak/pigs-of-worldwar#1392) — so the fresh
 * bits of passes no step has read yet are kept together, as FIRE's press is
 * (lib/game/attack.ts, `button`); what is held is this pass's.
 */
export const offerSelection = (core: BattleCore, input: SelectionInput): void => {
  const { selection } = core.state
  if (selection === null) return
  const unread = selection.input
  selection.input =
    unread === null
      ? input
      : {
          ...input,
          before: input.before || unread.before,
          after: input.after || unread.after,
          fire: input.fire || unread.fire
        }
}

/** Whether PIG SELECTION stands: set, and the card it follows is over. */
export const selecting = (core: BattleCore): boolean => core.state.selection !== null && !core.game.starting

/**
 * **THE PIG IS TAKEN** (0x491529..0x4914A1 for the clock, 0x492774..0x4927FD
 * for a key): a cursor on a pig that cannot act is moved to the next that can
 * (0x4914A4..0x4914D4, 0x49277D..0x4927AD), the game goes to NORMAL (0x4914E7,
 * 0x4927B8), the pig says its turn's line, `React(7)` (0x491516, 0x4927EF), and
 * the per-turn pass runs on it (0x491524, 0x4927FD) — the poison's ten
 * included, so a poisoned pig under eleven dies on being picked
 * (`turns/poison-death-turn-start.md` § Under SELECT PIG there is no test).
 */
const pick = (core: BattleCore): void => {
  const { game, state, emit, computerTurn, poison, indoors } = core
  const able = ableOf(core)
  if (!able(game.currentPig)) seat(core, nextAble(game.currentPlayer.pigs, game.currentPlayer.activePig, able))
  state.selection = null
  const pig = game.currentPig
  const opening = openingReact(computerTurn())
  core.anim.replay(pig, opening.clip, opening.passes)
  emit({
    kind: 'pigPicked',
    pig: pig.id,
    player: game.players.indexOf(game.currentPlayer),
    computer: computerTurn(),
    health: pig.health,
    voice: pig.voice,
    origin: pig.origin,
    poisoned: poison.poisoned(pig),
    sheltered: indoors.inside(pig) !== null
  })
  turnPass(core, pig)
}

/**
 * **PIG SELECTION's step**, mode 5's arm 0x4913B1..0x49152D; true while it has
 * the frame. The turn clock runs under it (`turns/clock-hold.md`): it is not
 * held here, and the clock's own beat runs ahead of this one.
 *
 * 1. The turn's elapsed time past `SELECTION_SECONDS`: the cursor's pig is
 *    taken (0x4913F3 → 0x4914A1).
 * 2. A cursor on a dead pig moves to the next that can act (0x491406..0x491435).
 * 3. A cursor on a pig that cannot act moves on every `PASS_SECONDS`
 *    (0x49143A..0x491490).
 * 4. The side's input (0x492660): the cursor's moves, then the pick.
 *
 * A computer side answers FIRE in mode 5 (0x441640..0x441650,
 * `ai/walk/turn.md`), so its cursor's pig is taken at once — the pig its last
 * turn played, which `NextTurn` keeps.
 */
export const selectionBeat = (core: BattleCore, delta: number): boolean => {
  const { game, state, anim } = core
  const selection = state.selection
  if (selection === null || game.starting) return false
  const input = selection.input
  selection.input = null
  selection.sincePass += delta
  const able = ableOf(core)
  const side = game.currentPlayer.pigs
  if (core.computerTurn() || game.turnSeconds - game.timeLeft > SELECTION_SECONDS) {
    pick(core)
    return true
  }
  if (!game.standingPig(game.currentPig)) seat(core, nextAble(side, game.currentPlayer.activePig, able))
  if (!able(game.currentPig) && selection.sincePass > PASS_SECONDS) {
    selection.sincePass = 0
    seat(core, nextAble(side, game.currentPlayer.activePig, able))
  }
  if (input !== null) {
    const pass = selectionPass(input)
    for (const by of pass.moves) {
      const standing = (pig: Pig): boolean => game.standingPig(pig)
      const cursor = game.currentPlayer.activePig
      seat(core, by < 0 ? pigBefore(side, cursor, standing) : pigAfter(side, cursor, standing))
      selection.sincePass = 0
    }
    if (pass.pick) {
      pick(core)
      return true
    }
  }
  // The pig on the cursor stands about, as it does under the card
  // (lib/game/battle/dress.ts, `startingBeat`).
  standIdle(core, game.currentPig)
  anim.overlay(game.currentPig, -1, 0)
  return true
}
