// PHASE 002 (domain) — what the ROLLER, the gas grenades and the two hand-fired
// rockets fly as. Pure.
//
// exe: objects/name-table.md — a projectile's id (skill record +0x10 at
// 0x4D7900 + 0x50·(skill − 19)) indexes the object name table at 0x4D9680, and
// the model builder 0x45E3A0 finds that name in the MAP's own archive
// (0x45E3D3 → 0x4A6D00, weapons/laid-mine-draw.md). The archives' side is
// measured on the installed game by e2e/002/grenade-model.spec.ts.

import { test, expect } from '@playwright/test'

import { PROJECTILE_MODEL, SPAWNED_MODELS, projectileModel } from '../src/lib/game/ammo'
import { lobOf } from '../src/lib/game/grenade'
import { projectileOf } from '../src/lib/game/projectile'
import { weaponModelName } from '../src/lib/game/weapons'

const ROLLER = 22
/** 23 CONFUSION, 24 FREEZE, 25 MADNESS, 26 POISON. */
const GAS = [23, 24, 25, 26]

test('the roller flies as WE_ROLL, row 419', { tag: '@nodata' }, () => {
  // exe: objects/name-table.md — skill 22's record +0x10 is 419, and row 419 of
  // 0x4D9680 is `WE_ROLL`.
  expect(lobOf(ROLLER)?.id).toBe(419)
  expect(projectileModel(ROLLER)).toBe('WE_ROLL')
})

test('the gas grenades fly as WE_SMOK2, rows 414..416', { tag: '@nodata' }, () => {
  // exe: objects/name-table.md — 24 is id 414, 25 is 415, 23 and 26 share 416,
  // and rows 414, 415 and 416 of 0x4D9680 are all `WE_SMOK2`. 23 has no lob
  // row of its own: no player can get it (docs/facts/weapons/reachable.md,
  // #222 closed not planned), so only 24..26 are thrown.
  expect([24, 25, 26].map((skill) => lobOf(skill)?.id)).toEqual([414, 415, 416])
  for (const skill of GAS) expect(projectileModel(skill), `skill ${skill}`).toBe('WE_SMOK2')
  // …and what is in the HAND for all four is another model, `WE_SMOKE`
  // (weapons/hand-models.md, WEAPON_MODEL 16), which is the point of the entry.
  for (const skill of GAS) expect(weaponModelName(skill), `skill ${skill}`).toBe('WE_SMOKE')
})

test('both come off the map, so the map loader is told about both', { tag: '@nodata' }, () => {
  // exe: weapons/laid-mine-draw.md, 0x45E3D3 → 0x4A6D00 — the map's own table,
  // whatever `Chars/WEAPONS.MAD` carries under the same name; no POG record
  // places either, so without the entry the map never loads them.
  expect(SPAWNED_MODELS).toContain('WE_ROLL')
  expect(SPAWNED_MODELS).toContain('WE_SMOK2')
  // The grenade family's entries are untouched (#39).
  for (const skill of [19, 20, 21, 27]) expect(PROJECTILE_MODEL[skill], `skill ${skill}`).toBe('WE_GRE2')
})

test('the ROCKET and the GUIDED MISSILE fly as WE_ROCKT, rows 434 and 422', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, the rows table — 15 ROCKET is object id 434
  // (kind 46), 16 GUIDED MISSILE id 422 (kind 34), and both name `WE_ROCKT`;
  // objects/name-table.md, rows 434 and 422 of 0x4D9680.
  expect(projectileOf(15)).toMatchObject({ id: 434 })
  expect(projectileModel(15)).toBe('WE_ROCKT')
  expect(projectileModel(16)).toBe('WE_ROCKT')
  // …and what is in the HAND for both is the launcher, `rocklau`
  // (weapons/hand-models.md, WEAPON_MODEL 29), which is the point of the entry.
  expect(weaponModelName(15)).toBe('rocklau')
  expect(weaponModelName(16)).toBe('rocklau')
  // It comes off the map, like every projectile's (weapons/laid-mine-draw.md,
  // 0x45E3D3 → 0x4A6D00); no POG record places one.
  expect(SPAWNED_MODELS).toContain('WE_ROCKT')
})
