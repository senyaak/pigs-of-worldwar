// THE PRICE OF A HEAL — the scorer 0x4423B0's kind 0x10, read whole
// (`ai/scorer-arms.md` § Kind 0x10, a heal, 0x442D0F..0x442F16).
//
// An ORDERLY, MEDIC or SURGEON prices healing a friend by the friend's CLASS
// times 10, 32, 64 or 128 as it is down to three quarters, half, a quarter or
// an eighth of its health, so a hurt GRUNT is worth nothing for being hurt and
// a SURGEON or a hero a great deal. HEALING HANDS within 2048 is always on
// offer; the dart and the ball lose value with distance. The ball is priced
// as a lob is: 1000 more for every pig of another side near the friend and
// 1000 less for every one of its own — the shot's side sense, which the exe
// passes it (docs/facts/exe-fixes.md) — and the same count aims it, at the
// middle of the friend and those enemies. What the player sees is whom the
// medic goes to heal, with what, and where the ball comes down.
//
// Pure: the medic, the friend and the field in, a price and a point out.

import type { FieldPig } from './ai'
import type { Slot } from './inventory'
import { SKILL } from './skills'
import { crowd, crowdMiddle, exeDistance } from './targetPick'

/** What a heal is priced with. */
export interface HealAsk {
  /** The skill, `+0xC` of the record: 17, 33 or 52. */
  skill: Slot['skill']
  /** The acting pig, a medic, as the pig list holds it. */
  me: FieldPig
  /** The friend, `[ai+0x3C4]`: a pig of its side, or itself with 33. */
  target: FieldPig
  /** The pig list in its order (0x447640 walks it). */
  field: readonly FieldPig[]
}

/** A pig's health or ceiling in 128ths, `[pig+0x4C]` / `[pig+0x3B8]`. */
const raw = (points: number): number => Math.round(points * 128)

/**
 * **The friend's hurt**: its health `[F+0x4C]` against its ceiling
 * `[esp+0x44]`, both in 128ths, the first fraction it is at or under
 * (`fcompp`, C0 or C3, 0x442D4C..0x442DE8; the doubles at 0x4BC6C8..0x4BC6E0)
 * giving its class times its factor (0x442D66, 0x442D92, 0x442DBE, 0x442DEA).
 */
const HURT: readonly { fraction: number; factor: number }[] = [
  { fraction: 0.125, factor: 128 },
  { fraction: 0.25, factor: 64 },
  { fraction: 0.5, factor: 32 },
  { fraction: 0.75, factor: 10 }
]

/**
 * **The point a heal's record carries**: for 33 MEDICINE BALL the middle of
 * the friend and the enemies within 1536 of it, packed by the 0x447640 that
 * counts them for the price (0x442E99, 0x4478E0..0x447914); null for the
 * friend itself, with no enemy there and for 17 and 52, whose price never
 * calls 0x447640.
 */
export const healPoint = ({ skill, me, target, field }: HealAsk): { x: number; z: number } | null =>
  skill === SKILL.MEDICINE_BALL ? crowdMiddle(field, me, target) : null

/** **The price of kind 0x10**, 0x442D0F..0x442F16. 0 or less is not kept. */
export function priceHeal(ask: HealAsk): number {
  const { skill, me, target } = ask
  // `d'` = 0x4A8800(pig, F) & 0xFFFF, and `k'` = d' / 512 (0x442D15..0x442D20).
  const d = exeDistance(me, target)
  const k = Math.trunc(d / 512)
  // The friend in a building or a vehicle: no price (0x442D26..0x442D46).
  if (target.inside !== null) return 0
  let price = 0
  const health = raw(target.health)
  const ceiling = raw(target.maxHealth)
  const hurt = HURT.find((one) => health <= ceiling * one.fraction)
  if (hurt !== undefined) price += hurt.factor * target.rank
  // The medic's own health and ceiling in points, `>> 7` (the head's
  // `[esp+0x38]`, `[esp+0x24]`).
  const mine = raw(me.health) >> 7
  const myCeiling = raw(me.maxHealth) >> 7
  const half = myCeiling >> 1
  switch (skill) {
    case SKILL.MEDIC_DART:
      // − 25 × k'; the medic above half its ceiling and under half plus a
      // quarter, +200 (0x442ECB..0x442F0E).
      price -= 25 * k
      if (mine > half && mine < half + (myCeiling >> 2)) price += 200
      return price
    case SKILL.MEDICINE_BALL:
      // The friend the medic itself, −200; − 15 × k' (0x442E5B..0x442E95).
      if (target.id === me.id) price -= 200
      price -= 15 * k
      // 0x447640(pig, F, &price, rec, 1): 33 is lobbed, so the sum stays,
      // 1000 × (E − F) round the friend (0x442E99; `ai/scorer-arms.md`, the
      // ball's count is a shot's).
      price += 1000 * (crowd(ask.field, me, target) - 1)
      // The medic at half its ceiling or under, +500 (0x442EAC..0x442EBE).
      if (mine <= half) price += 500
      return price
    case SKILL.HEALING_HANDS:
      // Within 2048 +100; farther − 75 × k' (0x442E1F..0x442E51).
      return d <= 0x800 ? price + 100 : price - 75 * k
    default:
      // Any other skill: the exe's `jne` at 0x442E19 goes to the tail
      // 0x443F67 with the friend's class term still in the price, so it would
      // keep that term. The lister never offers one (0x442164..0x44221A: 17,
      // 33 or 52 only; `ai/skill-choice.md`), so the arm is unreachable, and a
      // skill that is no heal here is a bug of the caller.
      throw new RangeError(`skill ${skill} is no heal`)
  }
}
