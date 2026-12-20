// PHASE 002 (domain) — the price of the late drop's list, the scorer's kind
// 0x20000 (lib/game/standPrice.ts). Pure, no Electron.
//
// Every term is a line of `ai/late-drop.md` § What it lists, and the price
// (the arm 0x443E32..0x443F5D); the rows' damages are the exe's own words,
// read with `tools/xdis.py dwords` at 0x4C203C + (id − 388)·40.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { SKILL } from '../src/lib/game/skills'
import { BIG_GUN, rowDamage } from '../src/lib/game/shotPrice'
import { priceStand } from '../src/lib/game/standPrice'
import type { StandAsk } from '../src/lib/game/standPrice'
import { PILLBOX } from '../src/lib/game/targetPick'

/** A pig on flat ground at `z` along the axis: a GRUNT on foot. */
const pig = (id: number, side: number, z: number): FieldPig => ({
  id,
  x: 0,
  y: 0,
  z,
  side,
  nation: side,
  rank: 0,
  health: 50,
  maxHealth: 50,
  inside: null,
  hidden: false,
  poisoned: false,
  frozen: false,
  mad: false,
  feetDown: true,
  swimming: false,
  kills: 0,
  dealt: 0
})

const ME = pig(0, 0, 0)

/** The price of `skill` at a target `z` away, on foot in the campaign's first
 * round unless told. */
const price = (skill: number, z: number, over: Partial<StandAsk> = {}): number =>
  priceStand({ skill, me: ME, inside: null, target: pig(1, 1, z), picked: null, round: 0, players: 1, ...over })

/** (50 − d / 512) × 100 at 3000: 3000 / 512 is 5 to zero (0x443F39..0x443F59). */
const NEAR_3000 = (50 - 5) * 100

test('a lob: 1000, a quarter of its row, and a hundred for each 512 nearer than 25600', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md, 0x443E54..0x443E8F and 0x443F0F — 19..34 are
  // lobbed, +1000; 0x443F19..0x443F37 — row 412's damage 0xF00 (`dwords
  // 4C23FC 1`) / 4.
  expect(price(SKILL.GRENADE, 3000)).toBe(1000 + 0xf00 / 4 + NEAR_3000)
  // exe: 33 MEDICINE BALL's record holds row 425 (`dwords 4D7D60 1`), damage
  // 0x1400 (`dwords 4C2604 1`), and 33 is in 19..34.
  expect(price(SKILL.MEDICINE_BALL, 3000)).toBe(1000 + 0x1400 / 4 + NEAR_3000)
})

test('a heal that is not lobbed: its row and the nearness alone', { tag: '@nodata' }, () => {
  // exe: 17 MEDIC DART's record holds row 424 (`dwords 4D7860 1`), whose
  // damage is 0 (`dwords 4C25DC 1`).
  expect(price(SKILL.MEDIC_DART, 3000)).toBe(NEAR_3000)
  // exe: ai/late-drop.md § 52 HEALING HANDS through the aim — 52's record
  // holds the grenade's row 412 (`dwords 4D8350 1`), damage 0xF00; 52 is
  // outside the lobbed set, so no +1000.
  expect(rowDamage(SKILL.HEALING_HANDS)).toBe(0xf00)
  expect(price(SKILL.HEALING_HANDS, 3000)).toBe(0xf00 / 4 + NEAR_3000)
})

test('far enough off, every deed is priced out', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md — a record is kept only above 0 (0x443F7F..0x443F85),
  // and (50 − d / 512) × 100 is −2800 at 40000 (78 × 512 = 39936).
  expect(price(SKILL.GRENADE, 40000)).toBe(1000 + 0xf00 / 4 - 2800)
  expect(price(SKILL.GRENADE, 40000)).toBeLessThanOrEqual(0)
  // exe: 0x4424BA..0x4424CA — the distance is masked to 16 bits, so 70000 is
  // priced as 70000 − 65536 = 4464: 8 × 512.
  expect(price(SKILL.GRENADE, 70000)).toBe(1000 + 0xf00 / 4 + (50 - 8) * 100)
})

test('31 and 32 in the campaign before round 15 have no price unless just picked up', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md, 0x443EAD..0x443ED8 — 31 AIRBURST or 32 SUPER not
  // `[ai+0x4E4]`, the round `[game+0x410]` under 15, `[0x5206F0]` = 1: no
  // price.
  for (const skill of [31, 32]) {
    expect(price(skill, 3000)).toBe(0)
    // exe: 0x443F30..0x443F35 — otherwise the damage / 2, and both are lobbed.
    const priced = 1000 + Math.trunc(rowDamage(skill) / 2) + NEAR_3000
    expect(price(skill, 3000, { picked: skill })).toBe(priced)
    expect(price(skill, 3000, { round: 15 })).toBe(priced)
    expect(price(skill, 3000, { players: 2 })).toBe(priced)
  }
})

test('39 in a BIG_GUN gains 1500 at any range', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md, 0x443EDE..0x443F09 — 39 in a building whose kind
  // `[[pig+0x170]+0xD4]` is 0, the BIG_GUN: +1500; 39 is lobbed (39..44),
  // row 394's damage 7680 (`ai/scorer-shot.py --rows`).
  const shell = 1000 + 7680 / 4
  expect(price(39, 3000, { inside: { mount: 'building', kind: BIG_GUN } })).toBe(1500 + shell + NEAR_3000)
  expect(price(39, 40000, { inside: { mount: 'building', kind: BIG_GUN } })).toBe(1500 + shell - 2800)
  // Not in a PILLBOX, not in a vehicle, and not for the other shells.
  expect(price(39, 3000, { inside: { mount: 'building', kind: PILLBOX } })).toBe(shell + NEAR_3000)
  expect(price(39, 3000, { inside: { mount: 'vehicle', kind: 0 } })).toBe(shell + NEAR_3000)
  expect(price(40, 3000, { inside: { mount: 'building', kind: BIG_GUN } })).toBe(1000 + 3200 / 4 + NEAR_3000)
})

test('#566 R4: for a friend the ball comes before the hands, and the hands before the dart', { tag: '@nodata' }, () => {
  // exe: ai/scorer-arms.md § Kinds 0x10000 and 0x20000 — the heals priced as
  // shots: 33 by 5120 / 4 + 1000 lobbed, 52 by row 412's 3840 / 4, 17 by its
  // row's 0, each + (50 − d / 512) × 100.
  const friend = { target: { ...pig(1, 0, 3000) } }
  const ball = price(SKILL.MEDICINE_BALL, 3000, friend)
  const hands = price(SKILL.HEALING_HANDS, 3000, friend)
  const dart = price(SKILL.MEDIC_DART, 3000, friend)
  expect([ball, hands, dart]).toEqual([1280 + 1000 + NEAR_3000, 960 + NEAR_3000, NEAR_3000])
  expect(ball).toBeGreaterThan(hands)
  expect(hands).toBeGreaterThan(dart)
})
