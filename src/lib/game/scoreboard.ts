// WHAT EACH PIG HAS DONE TO THE OTHER SIDES this battle: the exe's damage
// dealt to enemies, `[pig+0x1C8]`, and its kills, `[pig+0x1D0]`
// (`debrief/notes.md` § The battle → roster writeback; `damage/notes.md`
// § `Pig::TakeDamage`).
//
// The credit goes to the ACTING pig, whatever did the hurting: both tallies
// read the acting side's controller's pig, `[[game+0x4FC]+0x10]`, not an
// attacker handed in (0x467C17..0x467C1D, 0x467DB9..0x467DC5).
//
// - Every hurt past the zero test (0x467B7F) adds its amount to the acting
//   pig's damage dealt when the pig hurt is of another side (0x467C38); one of
//   its own side goes to another tally (0x467C30) that nothing here reads.
// - A death of another side's pig adds one to the acting pig's kills and to
//   its kills this turn, and the dead pig's health as it now stands, a point
//   or less, to its damage dealt (0x467E11..0x467E38).
// - A death of a pig of the acting pig's own side adds one to its friends
//   killed (0x467DD2..0x467DE0).
// - The turn's kills are folded into the pig's best turn, `[pig+0x1C6]`, and
//   zeroed when the turn is handed on (0x48F6F7..0x48F717), before the game
//   is asked whether it is over, so the last turn counts too.
// - In the score game each death moves the sides' scores, `[side+0x100]`,
//   never below 0: an enemy's gives the acting side 2 and then takes 1 off
//   the dead pig's side, one of its own side's takes 1 off that side
//   (0x499240; 0x467DFF..0x467E07, 0x467E4C..0x467E5B). The remake keeps the
//   score always and only a death match reads it (`debrief/death-match-page.md`).
//
// What reads them is the computer's target pick (lib/game/targetPick.ts):
// the COMMANDO goes for the most kills, the heroes for the most damage dealt.
// The skirmish table and the death match page read them all when the battle
// is over (lib/game/battleResults.ts).
//
// Pure: the battle hands each event in with the sides already looked up.

import type { Pig } from './game'

export interface Scoreboard {
  /** A pig of side `victim` took `amount` points while `acting` had the turn. */
  hurt(acting: Pig, actingSide: number, victim: number, amount: number): void
  /** A pig of side `victim` died with `health` left while `acting` had the turn. */
  killed(acting: Pig, actingSide: number, victim: number, health: number): void
  /** The turn is handed on: its kills are folded into each pig's best. */
  turnEnded(): void
  /** The points a pig has dealt to other sides. */
  dealt(pig: Pig['id']): number
  /** The pigs of other sides it has killed. */
  kills(pig: Pig['id']): number
  /** The pigs of its own side that died on its turns. */
  friends(pig: Pig['id']): number
  /** The most pigs of other sides it killed in one of its turns handed on —
   * a turn the battle is left in is not folded (0x48F6F7..0x48F717). */
  bestTurn(pig: Pig['id']): number
  /** A side's score-game score. */
  score(side: number): number
}

export function createScoreboard(): Scoreboard {
  const dealt = new Map<Pig['id'], number>()
  const kills = new Map<Pig['id'], number>()
  const friends = new Map<Pig['id'], number>()
  const thisTurn = new Map<Pig['id'], number>()
  const best = new Map<Pig['id'], number>()
  const scores = new Map<number, number>()
  const add = <K>(tally: Map<K, number>, key: K, amount: number): void => {
    tally.set(key, (tally.get(key) ?? 0) + amount)
  }
  /** 0x499240: the score moved by `amount`, then raised to 0 if below. */
  const scoreBy = (side: number, amount: number): void => {
    scores.set(side, Math.max(0, (scores.get(side) ?? 0) + amount))
  }
  return {
    hurt(acting, actingSide, victim, amount) {
      if (victim !== actingSide) add(dealt, acting.id, amount)
    },
    killed(acting, actingSide, victim, health) {
      if (victim === actingSide) {
        add(friends, acting.id, 1)
        scoreBy(victim, -1)
        return
      }
      add(kills, acting.id, 1)
      add(thisTurn, acting.id, 1)
      add(dealt, acting.id, health)
      scoreBy(actingSide, 2)
      scoreBy(victim, -1)
    },
    turnEnded() {
      for (const [pig, count] of thisTurn) best.set(pig, Math.max(best.get(pig) ?? 0, count))
      thisTurn.clear()
    },
    dealt: (pig) => dealt.get(pig) ?? 0,
    kills: (pig) => kills.get(pig) ?? 0,
    friends: (pig) => friends.get(pig) ?? 0,
    bestTurn: (pig) => best.get(pig) ?? 0,
    score: (side) => scores.get(side) ?? 0
  }
}

/** The scoreboard's reads alone — what the battle hands out when it is put
 * away. */
export type ScoreboardTally = Pick<Scoreboard, 'dealt' | 'kills' | 'friends' | 'bestTurn' | 'score'>
