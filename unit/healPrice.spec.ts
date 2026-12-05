// PHASE 002 (domain) — the price of a heal, the scorer's kind 0x10
// (lib/game/healPrice.ts). Pure, no Electron.
//
// Every term is checked against the line of `ai/scorer-arms.md` § Kind 0x10,
// a heal (0x442D0F..0x442F16) that adds it.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { priceHeal } from '../src/lib/game/healPrice'
import { SKILL } from '../src/lib/game/skills'
import { fieldPig } from './scorerPig'

const ORDERLY = 11
const MEDIC = 12
const SURGEON = 13

/** The medic: a MEDIC of 100 points at full health unless told. */
const ME = (over: Partial<FieldPig> = {}): FieldPig =>
  fieldPig({ id: 1, side: 1, rank: MEDIC, health: 100, maxHealth: 100, ...over })
/** A friend of 80 points, `z` off, at `health`. */
const FRIEND = (z: number, health: number, over: Partial<FieldPig> = {}): FieldPig =>
  fieldPig({ id: 2, side: 1, z, rank: SURGEON, health, maxHealth: 80, ...over })

const price = (skill: number, me: FieldPig, target: FieldPig, field: FieldPig[] = [me, target]): number =>
  priceHeal({ skill, me, target, field })

test('R2: the friend’s class × 128, 64, 32 or 10 as it is down to an eighth, a quarter, a half or three quarters', { tag: '@nodata' }, () => {
  // exe: 0x442D4C..0x442DFA — [F+0x4C] at or under the ceiling × 0.125,
  // 0.25, 0.5, 0.75 (the doubles at 0x4BC6C8..0x4BC6E0), the first that holds,
  // + F's class [F+0x19C] × 128, 64, 32, 10. HEALING HANDS within 2048 adds
  // 100 (0x442E51).
  const hands = (health: number, rank = SURGEON): number =>
    price(SKILL.HEALING_HANDS, ME(), FRIEND(1024, health, { rank }))
  expect(hands(10)).toBe(128 * 13 + 100)
  expect(hands(10.5)).toBe(64 * 13 + 100)
  expect(hands(20)).toBe(64 * 13 + 100)
  expect(hands(40)).toBe(32 * 13 + 100)
  expect(hands(60)).toBe(10 * 13 + 100)
  expect(hands(61)).toBe(100)
  // exe: the class is F's own, not its tier: a GRUNT gets nothing for it.
  expect(hands(10, 0)).toBe(100)
  expect(hands(10, ORDERLY)).toBe(128 * 11 + 100)
})

test('R2: HEALING HANDS within 2048 is always offered; farther it loses 75 for every 512', { tag: '@nodata' }, () => {
  // exe: 0x442E1F..0x442E51 — d' ≤ 0x800 +100, else − 75 × (d' / 512).
  expect(price(SKILL.HEALING_HANDS, ME(), FRIEND(2048, 79))).toBe(100)
  expect(price(SKILL.HEALING_HANDS, ME(), FRIEND(3072, 79))).toBe(-75 * 6)
  expect(price(SKILL.HEALING_HANDS, ME(), FRIEND(3072, 10))).toBe(128 * 13 - 75 * 6)
})

test('R2: the dart loses 25 for every 512, and is worth 200 from a medic between half and three quarters', { tag: '@nodata' }, () => {
  // exe: 0x442ECB..0x442F0E — − 25 × k'; the medic's points above c >> 1
  // and under (c >> 1) + (c >> 2), +200.
  const dart = (mine: number): number => price(SKILL.MEDIC_DART, ME({ health: mine }), FRIEND(2048, 40))
  expect(dart(100)).toBe(32 * 13 - 100)
  expect(dart(51)).toBe(32 * 13 - 100 + 200)
  expect(dart(74)).toBe(32 * 13 - 100 + 200)
  expect(dart(50)).toBe(32 * 13 - 100)
  expect(dart(75)).toBe(32 * 13 - 100)
})

test('R2: the ball is priced with the shot’s side sense, and 500 more from a medic at half its health', { tag: '@nodata' }, () => {
  // exe: 0x442E5B..0x442EBE — − 15 × k'; 0x447640(pig, F, …, 1): 1000 for
  // every pig of another side within 1536 of F and −1000 for every one of its
  // own, F skipped, the medic not (an exe defect, docs/facts/exe-fixes.md).
  const me = ME()
  const friend = FRIEND(3072, 40)
  const foe = fieldPig({ id: 3, side: 0, x: 512, z: 3072 })
  const mate = fieldPig({ id: 4, side: 1, x: -512, z: 3072 })
  expect(price(SKILL.MEDICINE_BALL, me, friend)).toBe(32 * 13 - 90)
  expect(price(SKILL.MEDICINE_BALL, me, friend, [me, friend, foe])).toBe(32 * 13 - 90 + 1000)
  expect(price(SKILL.MEDICINE_BALL, me, friend, [me, friend, foe, mate])).toBe(32 * 13 - 90)
  // exe: the medic's points at c >> 1 or under, +500 (0x442EAC..0x442EBE).
  const hurt = ME({ health: 50 })
  expect(price(SKILL.MEDICINE_BALL, hurt, friend, [hurt, friend])).toBe(32 * 13 - 90 + 500)
  // exe: F the medic itself, −200 (0x442E5B..0x442E5F); its own count skips it.
  const self = ME({ health: 40 })
  expect(price(SKILL.MEDICINE_BALL, self, self, [self])).toBe(32 * 12 - 200 + 500)
})

test('R2: a friend inside a building or a vehicle is not healed', { tag: '@nodata' }, () => {
  // exe: 0x442D26..0x442D46 — [F+0x2EC] 4 or 3, or [F+0x170] set: price 0.
  const inside = FRIEND(1024, 10, { inside: { mount: 'vehicle', kind: 3 } })
  expect(price(SKILL.HEALING_HANDS, ME(), inside)).toBe(0)
})

test('R2: a skill that is no heal is not priced as one', { tag: '@nodata' }, () => {
  // exe: the lister offers kind 0x10 only with 17, 33 or 52 (0x442164..0x44221A;
  // `ai/skill-choice.md`), so the scorer's other-skill exit at 0x442E19 is never
  // reached; a caller that asks for one is a bug, and it is said, not priced.
  expect(() => price(SKILL.RIFLE, ME(), FRIEND(1024, 10))).toThrow(RangeError)
})
