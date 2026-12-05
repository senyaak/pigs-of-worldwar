// THE PRICE OF A CRATE — the scorer 0x4423B0's kind 0x40, read whole
// (`ai/scorer-arms.md` § Kind 0x40, a crate, 0x442F35..0x442FFB).
//
// A crate within 8192 is worth 1800 to 5000 by its nearness; a health crate
// 1000 more when the pig is under half its health and nothing at full
// health; a JETPACK or AIR STRIKE crate 1000 more. Only the first eight
// crates since the turn's think are weighed. What the player sees is which
// crate the computer walks to, if any.
//
// Pure: the pig, the crate and the count so far in, a price and the count out.

import type { FieldPig } from './ai'
import type { CrateSpot } from './lister'
import { SKILL } from './skills'
import { exeDistance } from './targetPick'

/** What a crate is priced with. */
export interface CrateAsk {
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  crate: CrateSpot
  /** `[ai+0x4E8]`: the crates priced since the turn's think. */
  counted: number
}

/** A crate priced, and `[ai+0x4E8]` after it. */
export interface CratePrice {
  price: number
  counted: number
}

/** Farther than 0x2000 a crate is not priced (0x442F40). */
const CRATE_RANGE = 0x2000

/** `[ai+0x4E8]` at 8 prices no more crates (0x442F5F). */
export const CRATES_A_TURN = 8

/** **The price of kind 0x40**, 0x442F35..0x442FFB. 0 or less is not kept. */
export function priceCrate(ask: CrateAsk): CratePrice {
  const { me, crate } = ask
  // `d`, the head's 3-D distance pig to crate, masked to 16 bits.
  const d = exeDistance(me, crate)
  if (d > CRATE_RANGE) return { price: 0, counted: ask.counted }
  // The ninth on: none. A crate counts here, before its kind is looked at
  // (0x442F55..0x442F6D).
  if (ask.counted >= CRATES_A_TURN) return { price: 0, counted: ask.counted }
  const counted = ask.counted + 1
  // + 200 × (25 − d / 512) (0x442F73..0x442F97).
  let price = 200 * (25 - Math.trunc(d / 512))
  if (crate.skill === null) {
    // Kind 1, health: the pig's health in points at its ceiling or over, no
    // price; under half of it, +1000 (0x442FB0..0x442FD2).
    const health = Math.round(me.health * 128) >> 7
    const ceiling = Math.round(me.maxHealth * 128) >> 7
    if (health >= ceiling) return { price: 0, counted }
    if (health < Math.trunc(ceiling / 2)) price += 1000
  } else if (crate.skill === SKILL.AIR_STRIKE || crate.skill === SKILL.JETPACK) {
    // Kind 0, a skill: 58 AIR STRIKE or 50 JETPACK, +1000 (0x442FDF..0x442FF3).
    price += 1000
  }
  return { price, counted }
}
