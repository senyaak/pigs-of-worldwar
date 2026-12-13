// PHASE 002 (domain) — what a pig standing about plays: `Pig::ChooseIdleAnim`,
// 0x472040, read whole in `anim/idle.md` (disasm repo). Pure, no Electron.
//
// Every roll is handed in, so each arm is driven with the exact `rand()` the exe
// would have drawn.

import { test, expect } from '@playwright/test'

import { COWER, isHero, pickIdle, STAND } from '../src/lib/game/idlePick'
import type { IdleFacts, Roll } from '../src/lib/game/idlePick'
import { idleColdFor } from '../src/lib/game/sky'

/** A clean, healthy, empty-handed grunt on a hot map, standing about. */
const plain: IdleFacts = {
  hidden: false,
  thinking: false,
  aiming: false,
  flinching: false,
  boxed: false,
  inHand: false,
  afflicted: false,
  wounded: false,
  hero: false,
  cold: false
}

/** The rolls, in the order the picker draws them. */
const rolls = (...values: number[]): Roll => {
  const left = [...values]
  return () => {
    const next = left.shift()
    if (next === undefined) throw new Error('the picker drew a roll more than the arm does')
    return next
  }
}

test('R1: a pig with a weapon in hand and no status stands in clip 27', { tag: '@nodata' }, () => {
  // exe: anim/idle.md, 0x4721CE — `[pig+0x58]`, a model in hand, gives 0x1B.
  expect(pickIdle({ ...plain, inHand: true }, rolls()).clip).toBe(27)
  // exe: 0x472139 — a drawn weapon whose record aims (+0x15, 0x4D7315) gives
  // 0x1B before anything below it is asked: hurt and poisoned alike.
  expect(pickIdle({ ...plain, aiming: true, inHand: true, afflicted: true, wounded: true }, rolls()).clip).toBe(27)
  expect(STAND).toBe(27)
})

test('R1: an empty-handed, unhurt, clean pig draws rand % 45 through the byte map', { tag: '@nodata' }, () => {
  const counts = new Map<number, number>()
  for (let draw = 0; draw < 45; draw++) {
    // The coin of arm 0 (0x472263) is drawn second; an even one here.
    const { clip } = pickIdle(plain, rolls(draw, 0))
    counts.set(clip, (counts.get(clip) ?? 0) + 1)
  }
  // exe: 0x47222D, the map 0x472310 — 00 00 00 03 03 03 03 03 03 03 01 03 03 03
  // 03 02, and any draw over 15 takes arm 3 (0x47223D): clip 27 for 3..9, 11..14
  // and 16..44, forty of the forty-five.
  expect(counts.get(27)).toBe(40)
  // …0..2 arm 0, the coin: an even roll clip 28 (0x47226E..0x472271).
  expect(counts.get(28)).toBe(3)
  // …15 arm 2, clip 0x38 (0x4722A4).
  expect(counts.get(56)).toBe(1)
  // …10 arm 1, the hot map's 0x4C (0x472290..0x472299).
  expect(counts.get(76)).toBe(1)
  expect([...counts.keys()].sort((a, b) => a - b)).toEqual([27, 28, 56, 76])
  // exe: 0x472268..0x472271 — `and al, 1`, then `neg; sbb; and 3; add 0x1C`: an
  // odd coin is clip 31, LOOKING AROUND.
  expect(pickIdle(plain, rolls(1, 1)).clip).toBe(31)
  expect(pickIdle(plain, rolls(1, 0)).clip).toBe(28)
  // exe: 0x472232..0x472238 — `cdq; idiv 45`, so the whole of rand() counts:
  // 45 + 15 lands on arm 2 as 15 does.
  expect(pickIdle(plain, rolls(60)).clip).toBe(56)
})

test('R1: a hero poses on draws 0..2, and the map says which stand draw 10 is', { tag: '@nodata' }, () => {
  // exe: 0x47224E..0x47227C — class `[pig+0x19C]` 14, 15 or 16 takes clip 0x1E,
  // no coin drawn.
  for (const draw of [0, 1, 2]) expect(pickIdle({ ...plain, hero: true }, rolls(draw)).clip).toBe(30)
  expect([13, 14, 15, 16, 17].map(isHero)).toEqual([false, true, true, true, false])
  // exe: 0x472290..0x472299 — `[game+0x328]` 1 is 0x4B (75), else 0x4C (76).
  expect(pickIdle({ ...plain, cold: true }, rolls(10)).clip).toBe(75)
  expect(pickIdle({ ...plain, cold: false }, rolls(10)).clip).toBe(76)
})

test('R1: the map byte the cold stand reads follows the mood', { tag: '@nodata' }, () => {
  // exe: anim/idle.md; the switch at 0x496878 over the mission's mood (table
  // 0x496C70): 0x49687F writes 1 for moods 0, 2, 3, 4, 5, 7, 0x496888 writes 0
  // for 1, 6, 8 and anything above. DEMO2 is mood 0 (cold), ISLAND 7
  // (sunrise), ONEWAY 1 (desert), RIDGE 8 (sunset) — lib/game/sky.ts's table.
  expect(idleColdFor('DEMO2')).toBe(true)
  expect(idleColdFor('ISLAND')).toBe(true)
  expect(idleColdFor('ONEWAY')).toBe(false)
  expect(idleColdFor('RIDGE')).toBe(false)
})

test('R2: a pig with a status bit up and empty hands sneezes or looks gormless', { tag: '@nodata' }, () => {
  const sick = { ...plain, afflicted: true }
  for (let roll = 0; roll < 16; roll++) {
    // exe: anim/idle.md, 0x4721D9..0x472201 — `and eax, 0xF; cmp 2; jg`: 0..2
    // clip 0x25 SNEEZE, 3..15 clip 0x20 LOOKING GORMLESS.
    expect(pickIdle(sick, rolls(roll)).clip, `rand & 0xF = ${roll}`).toBe(roll <= 2 ? 37 : 32)
  }
  // exe: 0x4721E8 — only the low nibble is read.
  expect(pickIdle(sick, rolls(0x7ff2)).clip).toBe(37)
  // exe: 0x4721CE precedes 0x4721D9 — something in hand stands it in 27 …
  expect(pickIdle({ ...sick, inHand: true }, rolls()).clip).toBe(27)
  // … and 0x4721D9 precedes 0x472210: the sick stance wins over the hurt one.
  expect(pickIdle({ ...sick, wounded: true }, rolls(5)).clip).toBe(32)
})

test('R3: a hurt or winded pig, empty-handed and clean, stands in clip 29', { tag: '@nodata' }, () => {
  // exe: anim/idle.md, 0x472210 / 0x47221D — health ≤ 0x500 or `[pig+0x1B8]` ≥
  // 250 jump to 0x4722B0, clip 0x1D, with no roll drawn.
  expect(pickIdle({ ...plain, wounded: true }, rolls()).clip).toBe(29)
  // exe: 0x4721CE precedes it — an armed pig stands its ordinary stand.
  expect(pickIdle({ ...plain, wounded: true, inHand: true }, rolls()).clip).toBe(27)
})

test("R4: the computer's acting pig, before its brain has a plan", { tag: '@nodata' }, () => {
  const thinking = { ...plain, thinking: true }
  // exe: anim/idle.md, 0x4720C4..0x472118 — the acting pig, its side's kind 2
  // (the computer, `[vtbl+0x18]`, 0x4720ED) and `[team+0x10C]` clear: `[pig+0x58]`
  // non-zero gives 0x1B, zero gives 0x38.
  expect(pickIdle(thinking, rolls()).clip).toBe(56)
  expect(pickIdle({ ...thinking, inHand: true }, rolls()).clip).toBe(27)
  // It is asked before everything but the bush: sick or hurt, it is still 56.
  expect(pickIdle({ ...thinking, afflicted: true, wounded: true, aiming: true }, rolls()).clip).toBe(56)
})

test('the bush sneezes one pick in 32 and stands in clip 27', { tag: '@nodata' }, () => {
  const hidden = { ...plain, hidden: true, afflicted: true, thinking: true }
  // exe: anim/idle.md, 0x47204D..0x4720B8 — `[pig+0x3B2]` 1, `rand & 0x1F` zero
  // plays sound 0x55, and either way the clip is 0x1B: nothing below is asked.
  expect(pickIdle(hidden, rolls(0x20))).toEqual({ clip: 27, sneeze: true })
  expect(pickIdle(hidden, rolls(0x21))).toEqual({ clip: 27, sneeze: false })
  let sneezes = 0
  for (let roll = 0; roll < 0x8000; roll++) if (pickIdle(hidden, rolls(roll)).sneeze) sneezes++
  expect(sneezes).toBe(0x8000 / 32)
})

test('a flinching or boxed pig cowers in clip 33, after the aim and before the hand', { tag: '@nodata' }, () => {
  // exe: anim/idle.md, 0x472180..0x4721B2 — `[pig+0x178]` 1 and `[pig+0x179]` 0
  // store 0x21 and go to the tail; 0x4721B7..0x4721C9 — `[pig+0x180]` 1 the
  // same. No roll is drawn.
  expect(COWER).toBe(33)
  expect(pickIdle({ ...plain, flinching: true }, rolls()).clip).toBe(33)
  expect(pickIdle({ ...plain, boxed: true }, rolls()).clip).toBe(33)
  // exe: 0x4721CE comes after both: something in hand, sick or hurt, it still
  // cowers.
  expect(pickIdle({ ...plain, boxed: true, inHand: true, afflicted: true, wounded: true }, rolls()).clip).toBe(33)
  // exe: 0x472139 comes before them: a weapon drawn that aims holds clip 27 …
  expect(pickIdle({ ...plain, flinching: true, aiming: true, inHand: true }, rolls()).clip).toBe(27)
  // … and 0x47204D before everything: the bush stands its pig in 27.
  expect(pickIdle({ ...plain, boxed: true, hidden: true }, rolls(1))).toEqual({ clip: 27, sneeze: false })
})
