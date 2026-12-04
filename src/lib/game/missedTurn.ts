// MODE 3, "CAN'T SELECT ANY PIGS THIS TURN" — the card ">S MISSES A TURN!" and
// how long it stays up.
//
// `Game::NextTurn` asks `Pig::CanTakeTurn` of the side's next pig (0x48F8E0),
// and a frozen pig cannot act (lib/game/freeze.ts): the game goes to mode 3
// (0x48F904..0x48F91F) instead of mode 4's GET READY. The card is gtext 167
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

/** How long the card stays up when nobody presses anything: 498 hundredths. */
export const MISSED_TURN_SECONDS = 498 / 100

/** …and how much of it no key can cut: 0xC8 hundredths, two seconds. */
export const MISSED_TURN_FLOOR_SECONDS = 0xc8 / 100

export interface MissedTurn {
  /** The frozen pig whose slot it was. */
  readonly pig: PigId
  /** Seconds since the card went up. */
  seconds: number
  /** A key cut it short, past the floor. */
  cut: boolean
}

export const missTurn = (pig: PigId): MissedTurn => ({ pig, seconds: 0, cut: false })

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
