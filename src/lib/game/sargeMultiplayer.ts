// THE SERGEANT IN A GAME OF MORE THAN ONE PLAYER: the "hurry up" line as the
// turn clock runs down, and the praise and commiseration each side hears in
// its own nation's voice.
//
// `turns/sarge-multiplayer.md` in the disasm repo. Both of his routines send a
// game of more than one player (`[0x5206F0]` > 1) to arms of their own —
// 0x497FF6 at the top of a turn, 0x4983AC at its end — and the clock's line
// is said in no other game (0x4915E9). None of the three asks whose turn it
// is: a computer's side hears them too.
//
// Pure: what the battle saw in, a line out. The battle gathers the facts
// (lib/game/battle/sargeMultiplayer.ts).

import type { PigId } from './events'
import type { SargeLine } from './sergeant'

/** The "hurry up" pool's section: 12, whose lines past eight spill into the
 * next, so files 13 and 14 are one pool of sixteen (0x491672, 0x4917E9). */
export const SARGE_CLOCK = 12
/** How many lines the pool holds: `[game+0x540]` goes back to 1 past 16
 * (0x491687, 0x4917FE). */
export const SARGE_CLOCK_LINES = 16
/** A turn must be longer than this, in seconds, for the line at all:
 * `[game+0x490]` > 1500 hundredths (0x4915FC, 0x491773). */
export const CLOCK_LINE_TURN = 15
/** The window, seconds left, both ends OPEN: elapsed over the length less
 * 1000 hundredths and under the length less 600 (0x491621, 0x49162A). */
export const CLOCK_LINE_OPENS = 10
export const CLOCK_LINE_CLOSES = 6
/** With the skill menu up (mode 10) the block runs one step in eight:
 * `rand() & 7` nought (0x491753..0x491758). Normal mode has no roll. */
export const CLOCK_MENU_ODDS = 8

/** The nation sections start here: section 14 + the acting pig's SKIN, files
 * 15 (British) to 21 (Lard) (0x4982A1, 0x498513, 0x4985B2). */
export const SARGE_NATION = 14
/** The praise is lines 1..4 of the file, the commiseration 5..8, each side
 * keeping its own place: `[side+0x105]` seeded 1 and back to 1 past 4,
 * `[side+0x104]` seeded 5 and back to 5 past 8 (the side's constructor
 * 0x498C97, 0x498CA4; 0x4982C6, 0x498532, 0x4985D7). */
export const PRAISE_LINES = { first: 1, last: 4 } as const
export const COMMISERATION_LINES = { first: 5, last: 8 } as const
/** At the top of a turn the praise is one turn in eight: `rand() & 7`
 * (0x498280). */
export const NATION_START_ODDS = 8
/** At the end of one, the fall-back for each is one turn in four:
 * `rand() & 3` (0x4984E8, 0x498591). */
export const NATION_END_ODDS = 4
/** A foe left hurt counts below this many points: `[pig+0x4C]` < 0xA00, in
 * 128ths (0x49771E). */
export const WOUNDED_UNDER = 20

/** What the clock's line looks at, one battle step. */
export interface ClockField {
  /** `[0x5206F0]`: how many players the game is for. */
  players: number
  /** The training ground, `[game+0x329]`. */
  training: boolean
  /** The turn's length and what is left of it, seconds. */
  length: number
  left: number
  /** Whether the skill menu is up: the exe's mode 10, against normal mode 6. */
  menu: boolean
  /** The fire gauge charging, `[game+0x4E4]` not nought. */
  charging: boolean
  /** The turn clock held, `[game+0x4D8]` (lib/game/clockHold.ts). */
  held: boolean
  /** A line of his still playing, `0x43BB10() == 3`. */
  speaking: boolean
}

/** The clock line's two bytes: `[game+0x539]`, said this turn — lowered by
 * `Game::NextTurn` (0x48F75F) — and `[game+0x540]`, the next of the sixteen,
 * seeded 1 by the game's constructor once a battle (0x48F430). */
export interface ClockLatch {
  said: boolean
  line: number
}

export const freshClockLatch = (): ClockLatch => ({ said: false, line: 1 })

/**
 * The "hurry up" line, or null for a step he says nothing on — the block of
 * normal mode (0x4915CF..0x491699) or of the skill menu (0x491745..0x491810),
 * gate by gate in the exe's order, so the menu's roll is drawn where its
 * is: after the training ground and before everything else.
 *
 * A line returned has stepped the pool and latched the turn. **With SPEECH
 * off the line is still spent**: the block does not ask, the builder does
 * and refuses (0x43B856..0x43B86B), and the step and the latch follow the
 * call whatever it did — so the caller stays silent and keeps the step.
 *
 * `[game+0x519]`, a planted charge's wait, is the one gate not asked: while
 * it is up the time left is the charge's four seconds, under the window
 * (`turns/kept-turn.md`), so the window refuses first.
 */
export function sargeClock(field: ClockField, latch: ClockLatch, roll: () => number): SargeLine | null {
  if (field.training) return null
  if (field.menu && roll() >= 1 / CLOCK_MENU_ODDS) return null
  if (field.players <= 1) return null
  if (field.length <= CLOCK_LINE_TURN) return null
  if (field.charging) return null
  if (!(field.left < CLOCK_LINE_OPENS && field.left > CLOCK_LINE_CLOSES)) return null
  if (latch.said || field.held || field.speaking) return null
  const line = latch.line
  latch.line = line + 1 > SARGE_CLOCK_LINES ? 1 : line + 1
  latch.said = true
  return { section: SARGE_CLOCK, line }
}

/** One side's two line bytes, `[side+0x105]` and `[side+0x104]`. */
export interface NationLines {
  praise: number
  commiseration: number
}

/** As the side's constructor leaves them, once a battle (0x498C97, 0x498CA4). */
export const freshNationLines = (): NationLines => ({
  praise: PRAISE_LINES.first,
  commiseration: COMMISERATION_LINES.first
})

const praise = (skin: number, lines: NationLines): SargeLine => {
  const line = lines.praise
  lines.praise = line + 1 > PRAISE_LINES.last ? PRAISE_LINES.first : line + 1
  return { section: SARGE_NATION + skin, line }
}

const commiseration = (skin: number, lines: NationLines): SargeLine => {
  const line = lines.commiseration
  lines.commiseration = line + 1 > COMMISERATION_LINES.last ? COMMISERATION_LINES.first : line + 1
  return { section: SARGE_NATION + skin, line }
}

/**
 * The top of a turn (0x498276..0x4982E6): the acting side praised in its own
 * nation's file when it leads on health (`value` 1, lib/game/sergeant.ts
 * `winOrLose`), one turn in eight. A line said here is the turn's one
 * remark: the caller raises the end-of-turn routine's byte `[game+0x538]`
 * (0x4982D2), so the end of this turn says nothing.
 *
 * `skin` is the acting pig's SKIN, `[pig+0x1E4]` (lib/game/nations.ts,
 * `skinOf`). The gates over the whole routine are the caller's
 * (lib/game/battle/handover.ts, `announceTurn`).
 */
export function sargeNationAtTurnStart(
  value: number,
  skin: number,
  lines: NationLines,
  roll: () => number
): SargeLine | null {
  if (value !== 1) return null
  if (roll() >= 1 / NATION_START_ODDS) return null
  return praise(skin, lines)
}

/**
 * What the turn-end pass counted, the five globals the end-of-turn arm reads
 * (`turns/sarge-multiplayer.md` § The five counters).
 */
export interface NationTally {
  /** A foe died this turn: `[0x537F14]` or `[0x537F08]`. */
  kills: number
  /** The acting side's own that died at a DEATH SITE, `[0x537F18]`: a corpse in
   * the water, which marks itself (0x46F5FD), and a body the dispatcher took at
   * once — an overkill, one past the map's edge, a crush, no shore in reach
   * (0x467CFE, 0x46D064, 0x46D88D, 0x473105). The pass never finds one of them. */
  atSite: number
  /** …and the ones the pass found dying, `[0x537F0C]` (0x4977DF): a pig brought
   * to nothing that ends on dry ground (`damage/dying-body.md`). Another count,
   * not a part of `atSite`: one death is in one of the two. */
  found: number
  /** Foes the pass found hurt this turn and under `WOUNDED_UNDER` points,
   * `[0x537F20]`. */
  wounded: number
}

/**
 * What the battle keeps over a turn to answer `wounded`, `found` and `atSite`:
 * the pigs that took damage — the exe's `[pig+0x1AC]`, which the pass reads and
 * zeroes (0x467ECA, 0x467EFD) — the acting side's own corpses whose dying began
 * on dry ground, the ones the pass marks, and its own that died where the pass
 * never looks (lib/game/battle/listeners.ts, `killed` and `dying`).
 */
export interface PassTally {
  hurt: Set<PigId>
  found: number
  atSite: number
}

export const noPassTally = (): PassTally => ({ hurt: new Set(), found: 0, atSite: 0 })

/** The end-of-turn arm's answer: the line, and whether it is the praise —
 * the caller's `out` word, 1 the pig cheers (react 15), 2 it slumps (16). */
export interface NationRemark {
  said: SargeLine
  praise: boolean
}

/**
 * The end of a turn (0x4984AA..0x4985FD), or null for a turn he sits out.
 *
 * Only while another side still has a pig on the map, or in the score game,
 * which lets him speak without (`others`: 0x4984AA..0x4984B6 test
 * `[game+0x33D]` first, then the count of 0x498361). Then:
 *
 * - **ahead** (`value` 1): praise for a foe killed; else, with a foe left
 *   wounded, one turn in four;
 * - **behind** (`value` −1): commiseration when no foe died and pigs of its
 *   own died BOTH ways, one the pass found and one at a death site
 *   (0x498571..0x498581); else, with NO foe left wounded, one turn in four —
 *   whether or not it lost anything. Deaths of one kind alone, however many,
 *   leave it to the roll.
 *
 * The roll is drawn only on those fall-backs, where the exe draws it.
 */
export function sargeNationAfterTurn(
  tally: NationTally,
  value: number,
  others: boolean,
  skin: number,
  lines: NationLines,
  roll: () => number
): NationRemark | null {
  if (!others) return null
  if (value === 1) {
    if (tally.kills > 0) return { said: praise(skin, lines), praise: true }
    if (tally.wounded <= 0) return null
    if (roll() >= 1 / NATION_END_ODDS) return null
    return { said: praise(skin, lines), praise: true }
  }
  if (value === -1) {
    if (!(tally.kills === 0 && tally.atSite > 0 && tally.found > 0)) {
      if (tally.wounded !== 0) return null
      if (roll() >= 1 / NATION_END_ODDS) return null
    }
    return { said: commiseration(skin, lines), praise: false }
  }
  return null
}
