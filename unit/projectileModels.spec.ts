// PHASE 002 (domain) — what the ROLLER, the gas grenades, the two hand-fired
// rockets, the two airbursts, the BIG_GUN's six shells and the tank's three
// fly as. Pure.
//
// exe: objects/name-table.md — a projectile's id (skill record +0x10 at
// 0x4D7900 + 0x50·(skill − 19)) indexes the object name table at 0x4D9680, and
// the model builder 0x45E3A0 finds that name in the MAP's own archive
// (0x45E3D3 → 0x4A6D00, weapons/laid-mine-draw.md). The archives' side is
// measured on the installed game by e2e/002/grenade-model.spec.ts.

import { test, expect } from '@playwright/test'

import { PROJECTILE_MODEL, SPAWNED_MODELS, projectileModel } from '../src/lib/game/ammo'
import { BOMBLET, SUB_SHELL, lobOf } from '../src/lib/game/grenade'
import { projectileOf } from '../src/lib/game/projectile'
import { turnsToFlight } from '../src/lib/game/projectilePose'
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

const AIRBURST = 31
const SUPER_AIRBURST = 32

test('the AIRBURST and the SUPER AIRBURST fly as WE_SUPAB, rows 388 and 389', { tag: '@nodata' }, () => {
  // exe: weapons/cluster.md — skill 31's record (0x4D7CB0) has +0x10 0x184 =
  // 388 and skill 32's (0x4D7D00) 0x185 = 389; objects/name-table.md, rows 388
  // and 389 of 0x4D9680 are both `WE_SUPAB`.
  expect(lobOf(AIRBURST)?.id).toBe(388)
  expect(lobOf(SUPER_AIRBURST)?.id).toBe(389)
  expect(projectileModel(AIRBURST)).toBe('WE_SUPAB')
  expect(projectileModel(SUPER_AIRBURST)).toBe('WE_SUPAB')
  // …and what is in the HAND for both is model 19, `airbrst` (weapons/cluster.md,
  // their one fire arm 0x47AF2A), which is the point of the entry.
  expect(weaponModelName(AIRBURST)).toBe('airbrst')
  expect(weaponModelName(SUPER_AIRBURST)).toBe('airbrst')
  // The super's two children are the airburst's own row 388 (weapons/cluster.md,
  // 0x433986), so each flies as WE_SUPAB by skill 31's entry.
  expect(lobOf(SUPER_AIRBURST)?.scatter?.child).toBe(AIRBURST)
  // It comes off the map: `WE_SUPAB` is in all 61 `Maps/*.MAD` and not in
  // `Chars/WEAPONS.MAD` (measured for #246), and no POG record places one.
  expect(SPAWNED_MODELS).toContain('WE_SUPAB')
})

test('the projectile models already wired are unchanged by the airbursts', { tag: '@nodata' }, () => {
  // exe: objects/name-table.md — 19, 20, 21, 27 `WE_GRE2` (412, 413, 417, 420),
  // 28 `WE_BAZZ` (430), 29 `WE_BAZZ` (398), 33 `WE_BALL` (425); the bomblet's
  // 421 `WE_SU_GR` and the sub-shell's 399 `WESUBB` (weapons/cluster.md).
  for (const skill of [19, 20, 21, 27]) expect(projectileModel(skill), `skill ${skill}`).toBe('WE_GRE2')
  expect(projectileModel(28)).toBe('WE_BAZZ')
  expect(projectileModel(29)).toBe('WE_BAZZ')
  expect(projectileModel(33)).toBe('WE_BALL')
  expect(projectileModel(BOMBLET)).toBe('WE_SU_GR')
  expect(projectileModel(SUB_SHELL)).toBe('WESUBB')
})

/** The BIG_GUN's six shells, by skill, with their projectile ids. */
const BIG_GUN_SHELLS: readonly [number, number][] = [
  [39, 394],
  [40, 395],
  [41, 392],
  [42, 393],
  [43, 397],
  [44, 396]
]

test('R1: the BIG_GUN\'s six shells fly as WE_REMO, rows 392..397, turned to their flight', { tag: '@nodata' }, () => {
  // exe: weapons/artillery.md — the shells' records +0x10 (0x4D7310 + 80·skill,
  // re-read at 0x4D7F40..0x4D80D0): 39 is 394, 40 395, 41 392, 42 393, 43 397,
  // 44 396; objects/name-table.md — rows 392..397 of 0x4D9680 all point at the
  // one string `WE_REMO` (0x4D9F84).
  for (const [skill, id] of BIG_GUN_SHELLS) {
    expect(lobOf(skill)?.id, `skill ${skill}`).toBe(id)
    expect(projectileModel(skill), `skill ${skill}`).toBe('WE_REMO')
    // exe: weapons/artillery.md, the shells' table — +0x26 = 1 on every shell
    // (row 0x4C2030 + 40·kind, read at 0x4361F2), so each is turned to its
    // movement every frame it moves (weapons/fire/projectile-pose.md).
    const row = lobOf(skill)
    expect(row === null ? null : turnsToFlight(row.kind), `skill ${skill}`).toBe(true)
    // …and nothing is in a HAND for any of them: the gun holds them
    // (weapons/artillery.md § The gun owns the shells), so without the entry
    // there was nothing to draw at all.
    expect(weaponModelName(skill), `skill ${skill}`).toBeNull()
  }
  // It comes off the map, like every projectile's (weapons/laid-mine-draw.md,
  // 0x45E3D3 → 0x4A6D00); no POG record places one. `WE_REMO` is in all 61
  // `Maps/*.MAD` and not in `Chars/WEAPONS.MAD` (measured,
  // e2e/002/shell-model.spec.ts).
  expect(SPAWNED_MODELS).toContain('WE_REMO')
})

test('R2: the tank\'s 47, 48 and 49 fly as the models of rows 436, 437 and 439', { tag: '@nodata' }, () => {
  // exe: weapons/emplaced.md, the rows table — 47 TANK AIRBURST is id 436
  // (kind 48), 48 TANK BAZOOKA id 437 (kind 49), 49 TANK MORTAR id 439
  // (kind 51); record +0x10 at 0x4D81C0, 0x4D8210 and 0x4D8260.
  expect([47, 48, 49].map((skill) => lobOf(skill)?.id)).toEqual([436, 437, 439])
  // exe: objects/name-table.md — row 436 of 0x4D9680 is `WE_SUPAB` (0x4D9F9C),
  // rows 437 and 439 are `WE_BAZZ` (0x4D9F7C).
  expect(projectileModel(47)).toBe('WE_SUPAB')
  expect(projectileModel(48)).toBe('WE_BAZZ')
  expect(projectileModel(49)).toBe('WE_BAZZ')
  for (const skill of [47, 48, 49]) {
    // exe: weapons/fire/projectile-pose.md — +0x26 is 1 on the tank's rounds,
    // so each turns to its flight.
    const row = lobOf(skill)
    expect(row === null ? null : turnsToFlight(row.kind), `skill ${skill}`).toBe(true)
    // The tank holds them (docs/facts/vehicles/magazine-and-eject.md); no hand.
    expect(weaponModelName(skill), `skill ${skill}`).toBeNull()
  }
  // Both names are the map's, already loaded for the airbursts and the bazooka.
  expect(SPAWNED_MODELS).toContain('WE_SUPAB')
  expect(SPAWNED_MODELS).toContain('WE_BAZZ')
})

const TNT = 37

test('R1 (#759): a laid TNT is the map\'s WE_TNT2, row 441; the hand keeps WE_TNT', { tag: '@nodata' }, () => {
  // exe: weapons/mines/tnt-super-tnt.md — skill 37's record +0x10 at 0x4D7EA0
  // is 0x1B9 = 441 (kind 53).
  expect(lobOf(TNT)?.id).toBe(441)
  // exe: objects/name-table.md — row 441 of 0x4D9680 is `WE_TNT2`.
  expect(projectileModel(TNT)).toBe('WE_TNT2')
  // UNCHANGED: what is in the HAND is model 15, `WE_TNT` (weapons/notes.md,
  // the weapon table's MODEL field: 37 TNT → 15).
  expect(weaponModelName(TNT)).toBe('WE_TNT')
  // It comes off the map (weapons/laid-mine-draw.md, 0x45E3D3 → 0x4A6D00); no
  // POG record places one, and `WE_TNT2` is in all 61 `Maps/*.MAD` and not in
  // `Chars/WEAPONS.MAD` (measured, `grep -l WE_TNT2.VTX`, 2026-12-21).
  expect(SPAWNED_MODELS).toContain('WE_TNT2')
})
