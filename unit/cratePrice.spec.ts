// PHASE 002 (domain) — the price of a crate, the scorer's kind 0x40
// (lib/game/cratePrice.ts). Pure, no Electron.
//
// Every term is checked against the line of `ai/scorer-arms.md` § Kind 0x40,
// a crate (0x442F35..0x442FFB) that adds it.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { CRATES_A_TURN, priceCrate } from '../src/lib/game/cratePrice'
import type { CratePrice } from '../src/lib/game/cratePrice'
import { SKILL } from '../src/lib/game/skills'
import { fieldPig } from './scorerPig'

/** The pig: 50 points at full health unless told. */
const ME = (health = 50): FieldPig => fieldPig({ id: 1, side: 1, health, maxHealth: 50 })

const crate = (z: number, skill: number | null, me = ME(), counted = 0): CratePrice =>
  priceCrate({ me, crate: { x: 0, y: 0, z, skill }, counted })

test('R3: a crate within 8192 is worth 1800 to 5000 by its nearness', { tag: '@nodata' }, () => {
  // exe: 0x442F73..0x442F97 — + 200 × (25 − d / 512).
  expect(crate(0, SKILL.RIFLE).price).toBe(5000)
  expect(crate(511, SKILL.RIFLE).price).toBe(5000)
  expect(crate(512, SKILL.RIFLE).price).toBe(4800)
  expect(crate(8192, SKILL.RIFLE).price).toBe(1800)
  // exe: 0x442F40 — d above 0x2000: price 0, and not counted.
  expect(crate(8193, SKILL.RIFLE)).toEqual({ price: 0, counted: 0 })
})

test('R3: a JETPACK or AIR STRIKE crate is worth 1000 more', { tag: '@nodata' }, () => {
  // exe: 0x442FDF..0x442FF3 — [C+0x94] 0x3A or 0x32, +1000.
  expect(crate(1024, SKILL.JETPACK).price).toBe(4600 + 1000)
  expect(crate(1024, SKILL.AIR_STRIKE).price).toBe(4600 + 1000)
  expect(crate(1024, SKILL.BAZOOKA).price).toBe(4600)
})

test('R3: a health crate is 1000 more under half the pig’s health, and nothing at full health', { tag: '@nodata' }, () => {
  // exe: 0x442FB0..0x442FD2 — points at the ceiling or over: 0; under
  // ceiling / 2: +1000.
  expect(crate(1024, null, ME(50)).price).toBe(0)
  expect(crate(1024, null, ME(49)).price).toBe(4600)
  expect(crate(1024, null, ME(25)).price).toBe(4600)
  expect(crate(1024, null, ME(24.9)).price).toBe(4600 + 1000)
  // exe: the crate counts before its kind is looked at (0x442F6D), so a
  // health crate at full health uses one of the eight.
  expect(crate(1024, null, ME(50)).counted).toBe(1)
})

test('R3: only the first eight crates a turn are priced', { tag: '@nodata' }, () => {
  // exe: 0x442F55..0x442F6D — [ai+0x4E8] at 8 or more: price 0; else one more.
  expect(CRATES_A_TURN).toBe(8)
  expect(crate(0, SKILL.RIFLE, ME(), 7)).toEqual({ price: 5000, counted: 8 })
  expect(crate(0, SKILL.RIFLE, ME(), 8)).toEqual({ price: 0, counted: 8 })
})
