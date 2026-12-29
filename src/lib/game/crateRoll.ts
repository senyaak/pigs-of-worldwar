// WHAT A CRATE HANDS OVER, the roll of one with nothing written in it included.
//
// `[exe]` `skills/random-drop.md` § What a skill crate of −1 hands over and § The health
// crate's roll (the disasm repo), the hand-over 0x465485..0x4655C7 and 0x465931..0x465970.
// The loader makes a pickup of every record of the crate kinds; one whose field 14 is not
// 19 has −1 for its skill and its amount (0x4A5B99), and the hand-over rolls both:
//
// - a weapon crate the AMOUNT first, 1, 2 or 3 at seven, two and one in ten, then the
//   skill, one of 31, each as likely;
// - a health crate 10, 20 or 50 points at ten, five and one in sixteen. That draw is made
//   for EVERY health crate, and one with an amount written in it only throws it away.
//
// The roll stays in the hand-over and is never written into the crate, so one that comes
// back holds nothing still.
//
// Pure: the crate and the battle's `rand()` in, the hand-over out.

import { UNWRITTEN } from './pickups'
import type { Pickup } from './pickups'
import type { Rand } from './random'

/** What a crate gives: a skill and how many, or null and the health points. */
export type CrateGift = Pick<Pickup, 'skill' | 'amount'>

/** The 31 skills, in the order the draw counts them (0x465A28). */
export const ROLLED_SKILLS = [
  6, 5, 8, 9, 10, 14, 15, 16, 17, 18, 20, 21, 22, 24, 25, 26, 28, 29, 31, 32, 33, 34, 35, 36, 37, 38, 50, 56, 57, 58, 59
] as const

/** 0x46548E..0x4654B2. */
const rolledAmount = (rand: Rand): number => {
  const drawn = rand() % 10
  if (drawn < 7) return 1
  return drawn < 9 ? 2 : 3
}

/** 0x46593E..0x465960. */
const rolledHealth = (drawn: number): number => {
  if (drawn < 10) return 10
  return drawn < 15 ? 20 : 50
}

/** What this crate hands over now, its draws made. */
export function openCrate({ skill, amount }: CrateGift, rand: Rand): CrateGift {
  if (skill === null) {
    const drawn = rand() & 15
    return { skill, amount: amount === UNWRITTEN ? rolledHealth(drawn) : amount }
  }
  if (skill !== UNWRITTEN) return { skill, amount }
  const rolled = rolledAmount(rand)
  return { skill: ROLLED_SKILLS[rand() % ROLLED_SKILLS.length], amount: rolled }
}
