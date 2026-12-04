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
// - A death of another side's pig adds one to the acting pig's kills and the
//   dead pig's health as it now stands, a point or less, to its damage dealt
//   (0x467E11..0x467E38).
//
// What reads them is the computer's target pick (lib/game/targetPick.ts):
// the COMMANDO goes for the most kills, the heroes for the most damage dealt.
//
// Pure: the battle hands each event in with the sides already looked up.

import type { Pig } from './game'

export interface Scoreboard {
  /** A pig of side `victim` took `amount` points while `acting` had the turn. */
  hurt(acting: Pig, actingSide: number, victim: number, amount: number): void
  /** A pig of side `victim` died with `health` left while `acting` had the turn. */
  killed(acting: Pig, actingSide: number, victim: number, health: number): void
  /** The points a pig has dealt to other sides. */
  dealt(pig: Pig['id']): number
  /** The pigs of other sides it has killed. */
  kills(pig: Pig['id']): number
}

export function createScoreboard(): Scoreboard {
  const dealt = new Map<Pig['id'], number>()
  const kills = new Map<Pig['id'], number>()
  const add = (tally: Map<Pig['id'], number>, pig: Pig['id'], amount: number): void => {
    tally.set(pig, (tally.get(pig) ?? 0) + amount)
  }
  return {
    hurt(acting, actingSide, victim, amount) {
      if (victim !== actingSide) add(dealt, acting.id, amount)
    },
    killed(acting, actingSide, victim, health) {
      if (victim === actingSide) return
      add(kills, acting.id, 1)
      add(dealt, acting.id, health)
    },
    dealt: (pig) => dealt.get(pig) ?? 0,
    kills: (pig) => kills.get(pig) ?? 0
  }
}
