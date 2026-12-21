// THE SKIP-TURN LADDER: a computer pig that keeps passing is handed crates
// (`skills/crate-makers.md` § The skip-turn ladder, 0x496E00, 0x496EB7..0x4972F9).
//
// Every pig counts the turns in a row it ended with 65 SKIP TURN: the exe's
// attack routine 0x469610 adds one when the skill in hand is 65 (0x46963F) and
// puts the count back to nought for any other skill used (0x46964E). A turn
// the clock runs out on uses nothing and leaves the count where it was.
//
// At the START OF TURN (mode 4, 0x496EC5) the exe looks at the pig whose turn it
// is, and only when all of these hold:
//
// - the score game is off (`[game+0x33D] == 0`, 0x496EB7): never in a death
//   match (lib/game/deathMatch.ts);
// - its side is the COMPUTER's: the team answers 2 from vtbl+0x18 (0x496ED6;
//   `army/team-kind.md`, 0 the local human, 1 a remote one, 2 the computer);
// - it holds fewer than fifteen slots (`[pig+0x2E8]` against 0xF, 0x496EEA);
// - fewer pickups are alive than the cap (`[0x51ED94]` against `[game+0x42C]`,
//   0x496EFD).
//
// Then the rung the pig has reached picks the test, each an EQUALITY on the
// count, and a match puts one crate at the pig's own position (model 0x14,
// CRATE1), steps the rung and zeroes the count (0x4970F4, 0x4971F1, 0x4972F2):
// four passes for an unlimited 29 BAZOOKA, three more for two 57 SPECIAL OPS,
// three more for an unlimited 50 JETPACK, two more for five 58 AIR STRIKE. The
// air-strike arm does one thing more: it raises the game's flag that frees the
// computer's price for 58 and 59 from the early rounds (0x4972F9;
// lib/game/battle/state.ts, `airCalled`). A pig on rung four has no test left
// (0x4971FD..0x497201) and gets no more crates.
// Because the tests are equalities, a count that went past its mark while a
// gate was shut never matches again until another skill puts it back to nought.
//
// Pure: the counts in, the crate to make out. Where the crate goes is the
// scenery's (lib/game/scenery.ts, `handOut`).

import type { Pig } from './game'
import { MAX_SLOTS, UNLIMITED } from './inventory'
import { SKILL } from './skills'

/** One rung: the passes in a row it waits for, and the crate it hands out. */
export interface Rung {
  skips: number
  skill: number
  amount: number
}

/** The four rungs, in order (`skills/crate-makers.md`). */
export const RUNGS: readonly Rung[] = [
  // 0x496F1D `cmp [pig+0x1DA], 4`; 0x496FD3..0x496FD5 pushes −1, 0x1D.
  { skips: 4, skill: SKILL.BAZOOKA, amount: UNLIMITED },
  // 0x49700B against 3; 0x4970C5..0x4970C6 pushes `ebp` (2), 0x39.
  { skips: 3, skill: SKILL.SPECIAL_OPS, amount: 2 },
  // 0x497109 against 3; 0x4971BF..0x4971C1 pushes −1, 0x32.
  { skips: 3, skill: SKILL.JETPACK, amount: UNLIMITED },
  // 0x497207 against `ebp` (2); 0x4972C0..0x4972C2 pushes 5, 0x3A.
  { skips: 2, skill: SKILL.AIR_STRIKE, amount: 5 }
]

/** How many pickups may be alive for the ladder to make one: the game's
 * constructor writes 20 (0x48F168)… */
export const PICKUP_CAP = 20
/** …and the battle's setup 10 in a game of more than one player (0x430895, on
 * its `[0x5206F0] > 1` branch, 0x430862). */
export const PICKUP_CAP_PLAYERS = 10

/** The cap for a game of this many players (`Game.playerCount`). */
export const pickupCap = (players: number): number =>
  players > 1 ? PICKUP_CAP_PLAYERS : PICKUP_CAP

/** What the start of a turn knows that the ladder asks about. */
export interface LadderTurn {
  /** Whether the side whose turn it is is the computer's. */
  computer: boolean
  /** Pickups alive on the map — the exe's `[0x51ED94]`. */
  pickups: number
  /** `pickupCap` for this game. */
  cap: number
  /** Whether this is the score game (`Game.scoreGame`), which shuts the
   * ladder (0x496EB7). */
  scoreGame: boolean
}

export interface SkipLadder {
  /** A pig used a skill (the exe's 0x469610): SKIP TURN counts, anything else
   * puts the count back to nought. */
  used(pig: Pig['id'], skill: number | null): void
  /** A pig's turn starts: the crate it is handed, or null. */
  turnStarted(pig: Pig, turn: LadderTurn): Rung | null
}

export function createSkipLadder(): SkipLadder {
  /** `[pig+0x1DA]`, the passes in a row. */
  const skips = new Map<Pig['id'], number>()
  /** `[pig+0x1DC]`, the rung reached. */
  const rungs = new Map<Pig['id'], number>()
  return {
    used(pig, skill) {
      skips.set(pig, skill === SKILL.SKIP_TURN ? (skips.get(pig) ?? 0) + 1 : 0)
    },
    turnStarted(pig, turn) {
      if (turn.scoreGame) return null
      if (!turn.computer) return null
      if (pig.carrying.length >= MAX_SLOTS) return null
      if (turn.pickups >= turn.cap) return null
      const rung = RUNGS[rungs.get(pig.id) ?? 0]
      if (rung === undefined || (skips.get(pig.id) ?? 0) !== rung.skips) return null
      rungs.set(pig.id, (rungs.get(pig.id) ?? 0) + 1)
      skips.set(pig.id, 0)
      return rung
    }
  }
}
