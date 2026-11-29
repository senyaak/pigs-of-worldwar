// PHASE 002 (domain) — what a pig holds for the two LAUNCHERS. Pure.
//
// Read out of the exe (weapons/hand-models.md in the disasm repo): the hand
// model is `[0x51BC04 + 4 * model]`, the model being skill record +0x0C, and
// the loader 0x4863C1..0x4864AD fills the table by COUNT — 29 stores, slot k
// the k-th model triple of `Chars/WEAPONS.MAD` — so slots 28 and 29 are
// models like every other. Measured by weapons/hand-models.py: the 28th
// triple is `grenlau`, the 29th `rocklau`. The draw at 0x440D5F takes any
// slot without a bound, so 30 GRENADE LAUNCHER holds `grenlau` and 15 ROCKET,
// 16 GUIDED MISSILE and 34 HOMING MISSILE hold `rocklau`.

import { test, expect } from '@playwright/test'

import { WEAPON_MODEL, weaponModelName, weaponOf } from '../src/lib/game/weapons'

const ROCKET = 15
const GUIDED_MISSILE = 16
const GRENADE_LAUNCHER = 30
const HOMING_MISSILE = 34

test('the rocket, the guided missile and the homing missile hold rocklau', { tag: '@nodata' }, () => {
  for (const skill of [ROCKET, GUIDED_MISSILE, HOMING_MISSILE]) {
    // exe: weapons/missiles.md — record +0x0C of 15, 16 and 34 is 29.
    expect(weaponOf(skill).model, `skill ${skill}`).toBe(29)
    // exe: weapons/hand-models.md, 0x48646B (slot 29 = 0x51BC78) and the draw
    // 0x440D5F; measured by weapons/hand-models.py — the 29th triple is rocklau.
    expect(weaponModelName(skill), `skill ${skill}`).toBe('rocklau')
  }
})

test('the grenade launcher holds grenlau', { tag: '@nodata' }, () => {
  // exe: weapons/fire/fire-table-sized.md § 30 — record +0x0C of 30 is 28.
  expect(weaponOf(GRENADE_LAUNCHER).model).toBe(28)
  // exe: weapons/hand-models.md, 0x48646B (slot 28 = 0x51BC74); measured by
  // weapons/hand-models.py — the 28th triple is grenlau.
  expect(weaponModelName(GRENADE_LAUNCHER)).toBe('grenlau')
})

test('the list is the archive’s 29 models, 1-based, and every slot below 28 is unchanged', { tag: '@nodata' }, () => {
  // measured: weapons/hand-models.py — `Chars/WEAPONS.MAD` holds 29 triples, in
  // this order, and the loader 0x4863C1..0x4864AD stores exactly 29
  // (0x51BC08..0x51BC78). Index 0 is empty hands (0x440D58 skips a zero model).
  expect(WEAPON_MODEL).toEqual([
    '',
    'WE_KNIFE',
    'WE_SWORD',
    'WE_PROD',
    'WE_PIS',
    'WE_AUTP',
    'WE_RIF',
    'WE_TELR',
    'WE_MGUN',
    'WE_LEWIS',
    'WE_BLUND',
    'WE_FLAME',
    'WE_GREN',
    'WE_HEG',
    'WE_ROLL',
    'WE_TNT',
    'WE_SMOKE',
    'bazookr',
    'mortr',
    'airbrst',
    'WE_MINE',
    'WE_SPADE',
    'WE_RADIO',
    'WE_TELE',
    'WE_PARA',
    'RPACK',
    'WE_BANG',
    'WE_BALL',
    'grenlau',
    'rocklau'
  ])
})
