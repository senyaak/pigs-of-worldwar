// MODE 3, "CAN'T SELECT ANY PIGS THIS TURN" — the card ">S MISSES A TURN!" and
// how long it stays up.
//
// `Game::NextTurn` asks `Pig::CanTakeTurn` of the side's next pig (0x48F8E0),
// and a frozen pig cannot act (lib/game/freeze.ts): the game goes to mode 3
// (0x48F904..0x48F91F) instead of mode 4's GET READY. A pig that CAN act still
// goes there when it is poisoned and on ten points or fewer (0x48F8F2..0x48F902,
// `missesTurn` below): the pass mode 3 runs on it is where the poison kills it. The card is gtext 167
// with the side's name in it (0x45BD43). Its arm (0x491004) counts hundredths
// from the mode's start: past **0xC8 = 200** (0x491079) any input but the pause
// bit leaves, and past the mode's own limit, **498** hundredths, it leaves by
// itself (0x491093) — both through `Game::NextTurn` (0x4910A1), which is the
// NEXT SIDE's turn. So the whole side loses that turn, not just the pig
// (`weapons/gas.md` § FREEZE in the disasm repo).
//
// The beat that holds the battle while the card is up is
// lib/game/battle/missedTurn.ts; this is the card's own clock.
//
// Pure, like the rest of lib/game.

import type { PigId } from './events'
import type { Pig } from './game'

/** The poisoned pig's line: on 0x500 128ths — ten points — or fewer it goes to
 * mode 3 (`cmp [pig+0x4C], 0x500` then `jg` past it, 0x48F8FB). */
export const POISONED_MISS_HEALTH = 0x500 / 128

/**
 * Whether the side's next pig sends the turn to mode 3 rather than playing it:
 * frozen (`Pig::CanTakeTurn` false, 0x48F8E0), or poisoned on ten points or
 * fewer (0x48F8F2..0x48F902) — `weapons/gas.md` § FREEZE in the disasm repo.
 */
export const missesTurn = (frozen: boolean, poisoned: boolean, health: Pig['health']): boolean =>
  frozen || (poisoned && health <= POISONED_MISS_HEALTH)

/**
 * Whether NO PIG OF THE SIDE CAN ACT — 0x499120, asked at 0x48F830 before the
 * side's next pig is: each is in state 8 (gone) or fails `Pig::CanTakeTurn`
 * (0x46A7C0: frozen, or in state 1, still off the field). Mode 3 then comes
 * the other way round: the pass on the pig the cursor moves to first
 * (0x48F946), mode 3 written after it (0x48F95B), and mode 3 ends in
 * `NextTurn` with no pass (0x4910A1), so a pig that pass's poison killed is
 * left lying, unmarked (`turns/lost-turn-corpse.md` § The lost turn;
 * lib/game/corpses.ts, `mark`).
 */
export const nobodyCanAct = (
  side: readonly Pig[],
  frozen: (pig: Pig) => boolean,
  offField: (pig: Pig) => boolean
): boolean => side.every((pig) => pig.gone || frozen(pig) || offField(pig))

/** How long the card stays up when nobody presses anything: 498 hundredths. */
export const MISSED_TURN_SECONDS = 498 / 100

/** …and how much of it no key can cut: 0xC8 hundredths, two seconds. */
export const MISSED_TURN_FLOOR_SECONDS = 0xc8 / 100

export interface MissedTurn {
  /** The pig whose slot it was: frozen, or poisoned on ten points or fewer. */
  readonly pig: PigId
  /** Seconds since the card went up. */
  seconds: number
  /** A key cut it short, past the floor. */
  cut: boolean
  /** Whether the turn ends through the pass when the card goes: the poison
   * killed the pig, and not on a LOST turn, so mode 13 is what the death left
   * the game in (0x467D4F, 0x4944DA; `turns/lost-turn-corpse.md`, way 1). */
  readonly died: boolean
}

export const missTurn = (pig: PigId, died = false): MissedTurn => ({ pig, seconds: 0, cut: false, died })

/** Any key: true when it counts — past the floor — and the card is to go. */
export const cutMissedTurn = (missed: MissedTurn): boolean => {
  if (missed.seconds <= MISSED_TURN_FLOOR_SECONDS) return false
  missed.cut = true
  return true
}

/** One step of the card; true on the step it is over, cut or run out. */
export const missedTurnOver = (missed: MissedTurn, delta: number): boolean => {
  missed.seconds += delta
  return missed.cut || missed.seconds > MISSED_TURN_SECONDS
}
