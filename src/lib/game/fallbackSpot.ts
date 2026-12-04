// THE MAP SCRIPT'S FALLBACK SPOT — a campaign pig's place to go back to:
// what `Map::Load` gives a marker's pig, what each turn's end counts, and the
// chooser that takes it, 0x448440 (`ai/walk-choice.md` § The map script's
// point: 0x448440 and `[pig+0x1F0..0x1F8]`).
//
// In a game of one player the chooser takes the spot on the pig's first turn
// (a spot whose turn number is 0), under 30% health, or under 50% from a
// given game turn on; once taken it is taken every turn after. A pig the map
// gave no spot is taken under 30% all the same, to whatever point the line of
// its last shot left (0x448570, read before it in the same pass). Taking it
// is a write of the pig's own state, whether or not the path search then finds
// a way there.
//
// When in a turn the shot's walk takes this chooser is the order of the
// choosers, senyaak/pigs-of-worldwar#437.
//
// Pure: a pig's state in, the answer and the state after out.

import type { MapObject } from '../formats/pog'
import type { PathObject } from './pathSearch'
import { cornerOf } from './mapCells'
import { found } from './thirdOfTheWay'

/** A pig's fallback state: `[pig+0x1F0..0x1F2]`, `[pig+0x1F4]`, `[pig+0x1F8]`. */
export interface Fallback {
  /** The spot's tile, `[pig+0x1F1]`, `[pig+0x1F2]`, when `[pig+0x1F0]` is 1;
   * null for a pig the map gave none. */
  tile: { tx: number; tz: number } | null
  /** `[pig+0x1F4]`, a signed word: −1 takes the spot under 30% health, 0
   * while the pig has ended no turn, a game turn N under 30% or from turn N
   * on under 50%. */
  when: number
  /** `[pig+0x1F8]`: the turns the pig has ended, −1 just after a take. */
  ended: number
}

/** What `Pig::Pig` leaves: no spot, −1, no turn ended (0x466BEC..0x466C07). */
export const NO_FALLBACK: Fallback = { tile: null, when: -1, ended: 0 }

/** Field 28's bit that gives a marker's pig its spot (`test byte [esi+0x58],
 * 0x10`, 0x4A61D2). */
const GIVES_SPOT = 0x10

/**
 * **`Map::Load`'s write, 0x4A61B2..0x4A6224**: a marker whose field 14 is
 * not 1 or 7..13 and whose field 28 has bit 4 gives its pig the tile of
 * (field 25, field 27), each `(v + 0x4000) >> 9`; and when field 15's low
 * byte is set, its high byte is `[pig+0x1F4]`.
 */
export function fallbackOf(marker: MapObject): Fallback {
  const opcode = marker.fields[14] & 0xffff
  if (opcode === 1 || (opcode >= 7 && opcode <= 13)) return NO_FALLBACK
  if ((marker.fields[28] & GIVES_SPOT) === 0) return NO_FALLBACK
  const label = marker.fields[15] & 0xffff
  return {
    tile: { tx: (marker.fields[25] + 0x4000) >> 9, tz: (marker.fields[27] + 0x4000) >> 9 },
    when: (label & 0xff) !== 0 ? label >> 8 : -1,
    ended: 0
  }
}

/** `Game::NextTurn`: one more on the pig whose turn is ending (0x48F726..
 * 0x48F72D). */
export const turnEnded = (state: Fallback): Fallback => ({ ...state, ended: state.ended + 1 })

/** The two ratios, the doubles at 0x4BC6F0 and 0x4BC6D8. */
const LOW = 0.3
const HALF = 0.5

/** What 0x448440 answers, and what it leaves. */
export interface FallbackAnswer {
  /** True when the spot was taken and the path search to it, (4, 1), found
   * a path (0x448547..0x448557). */
  answer: boolean
  /** `[ai+0x464]`, `[ai+0x468]` after it: the spot's corner for a pig that has
   * one, written before any test (0x448493..0x4484B6), else what was there. */
  point: { x: number; z: number }
  /** The pig's state after: on a take, `[pig+0x1F4]` = 0 and `[pig+0x1F8]` =
   * −1 (0x44851C..0x448525). */
  state: Fallback
}

/**
 * **0x448440.** `left` is the point already in `[ai+0x464]`, the one 0x448570
 * chose a moment before; `health` and `maxHealth` are the pig's in points;
 * `gameTurn` is `[game+0x40C]`.
 */
export function fallbackSpot(
  paths: PathObject,
  state: Fallback,
  health: number,
  maxHealth: number,
  players: number,
  gameTurn: number,
  left: { x: number; z: number }
): FallbackAnswer {
  // Health over its ceiling in whole points, stored as a float
  // (0x44844B..0x448480).
  const ratio = Math.fround(Math.trunc(health) / Math.trunc(maxHealth))
  // Answered false in a game of more than one player, before anything is
  // written (0x448484).
  if (players > 1) return { answer: false, point: left, state }
  const point = state.tile === null ? left : { x: cornerOf(state.tile.tx), z: cornerOf(state.tile.tz) }
  const taken =
    (ratio < LOW && state.when !== 0) ||
    (state.when === 0 && state.ended === 0) ||
    (state.when > 0 && gameTurn >= state.when && ratio < HALF)
  if (!taken) return { answer: false, point, state }
  const after = { ...state, when: 0, ended: -1 }
  return { answer: found(paths.find(point, 4, true, null)) !== null, point, state: after }
}
