// THE PILLBOX — the first thing in the game that has a weapon of its own.
//
// Everything else a pig fires belongs to the pig. These two do not: skills 45
// HEAVY M-GUN and 46 FLAME THROWER carry model **0** and attack clip **-1** in
// their records — nothing in the trotters, no firing animation — and their
// arms open on one test, `[pig+0x170]`, the thing the pig is sitting in
// (`weapons/emplaced.md`). Off a mount they do nothing at all: no round, no
// sound, no refusal.
//
// So this file asks the pair of questions the rest of the suite cannot: what
// the BUILDING offers, and what changes about a pig once it is inside one.

import { test, expect } from '@playwright/test'

import { barrelRange, buildingArmed, buildingSkills } from '../src/lib/game/buildings'
import { isEmplaced } from '../src/lib/game/barrel'
import { AIM_LIMIT, clampAim, readyAim } from '../src/lib/game/aim'
import { DAMAGE_UNIT, damageOf, isGun, projectileOf } from '../src/lib/game/projectile'
import { weaponLayer } from '../src/lib/game/controls'
import { skillFromCrate } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { press } from './weapons/kit'

test.describe('what the building offers', () => {
  test('the PILLBOX has two weapons, and the four tents and shelters none', { tag: '@nodata' }, () => {
    expect(buildingSkills(4)).toEqual([45, 46])
    expect(buildingArmed(4)).toBe(true)
    // The other four offer nothing to do — a shelter's menu is SKIP TURN and
    // nothing else, which is play's own reading of it. The BIG_GUN is below.
    for (const kind of [2, 3, 5, 6]) {
      expect(buildingSkills(kind), `kind ${kind}`).toEqual([])
      expect(buildingArmed(kind), `kind ${kind}`).toBe(false)
    }
  })

  test('…and the BIG GUN has a barrel that moves and its own shells', { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The gun owns the shells, 0x43F4B1 — its
    // first cell is {39, 3}, then {40, 1}, {41, 1}, {43, 1} and {44, 1}; 42
    // comes with its own build (unit/bigGun.spec.ts has the rest).
    expect(barrelRange(1)).not.toBeNull()
    expect(buildingSkills(1)).toEqual([39, 40, 41, 43, 44])
    expect(buildingArmed(1)).toBe(true)
  })
})

test.describe('the barrel, which belongs to the building and not to the pig', () => {
  test('only TWO kinds elevate, and the exe says so by clamping to zero', { tag: '@nodata' }, () => {
    // 0x440221: kind−1 of 0 gets [0, 0x200], of 3 gets [−0x200, 0x200], and
    // every other kind [0, 0] — the table's way of saying "no gun here".
    expect(barrelRange(1)).toEqual([0, 512])
    expect(barrelRange(4)).toEqual([-512, 512])
    for (const kind of [2, 3, 5, 6]) expect(barrelRange(kind), `kind ${kind}`).toBeNull()
  })

  test('SITTING IN A PILLBOX COSTS HALF THE ELEVATION', { tag: '@nodata' }, () => {
    const barrel = barrelRange(4)
    // On its feet a pig points anywhere in ±1023; at the gun, ±512.
    expect(clampAim(45, 900)).toBe(900)
    expect(clampAim(45, 900, barrel)).toBe(512)
    expect(clampAim(45, -900, barrel)).toBe(-512)
    expect(AIM_LIMIT).toBeGreaterThan(512)
    // …and the BIG GUN cannot depress at all.
    expect(clampAim(45, -300, barrelRange(1))).toBe(0)
  })

  test('the mount clamps AFTER the weapon, the way the exe stacks them', { tag: '@nodata' }, () => {
    // `Pig::ChangeAimAngle` does the pig's clamp and the per-skill floors, then
    // hands the same delta to `Building::ChangeAim` (0x46a8c1). 28 MORTAR
    // cannot point below 45° up — 512 — which is exactly the pillbox's ceiling,
    // so the two rules meet without contradicting.
    expect(clampAim(28, 0)).toBe(512)
    expect(clampAim(28, 0, barrelRange(4))).toBe(512)
  })

  test('both emplaced guns come up LEVEL', { tag: '@nodata' }, () => {
    // `Pig::ReadyWeapon` 0x46912c sends 6..18 and 45 and 46 to zero, where
    // everything else comes up at 45°.
    expect(readyAim(45)).toBe(0)
    expect(readyAim(46)).toBe(0)
    expect(readyAim(19)).toBeGreaterThan(0)
  })
})

test.describe('the two weapons themselves', () => {
  test('the HMG is the RIFLE at eight points instead of twenty', { tag: '@nodata' }, () => {
    expect(isGun(45)).toBe(true)
    expect(weaponLayer(45)).toBe('gun')
    const hmg = projectileOf(45)!
    const rifle = projectileOf(7)!
    expect(hmg.speed).toBe(rifle.speed)
    expect(damageOf(45)).toBe(8)
    expect(damageOf(7)).toBe(20)
    expect(hmg.damage).toBe(8 * DAMAGE_UNIT)
  })

  test('…and the FLAME THROWER is four, at half the speed', { tag: '@nodata' }, () => {
    const flame = projectileOf(46)!
    expect(flame.speed).toBe(150)
    expect(damageOf(46)).toBe(4)
  })

  test('NEITHER HAS A BLAST — the blast field is zero on both rows', { tag: '@nodata' }, () => {
    // exe: weapons/emplaced.md — the rows' blast field is zero, so a round of either
    // goes off with no blast. That field is not the round's knock: the hit
    // routine knocks every round of both with its own literal 48
    // (weapons/fire/hit-by-projectile.md, 0x478A9D; unit/pillboxBursts.spec.ts).
    expect(projectileOf(45)!.blast).toBe(0)
    expect(projectileOf(46)!.blast).toBe(0)
  })

  test('firing one ENDS the turn, like every other gun', { tag: '@nodata' }, () => {
    expect(endsTurn(45)).toBe(true)
    expect(endsTurn(46)).toBe(true)
  })
})

test.describe('THE GATE — off a mount they do nothing at all', () => {
  test('the emplaced skills are named, and the JETPACK is not one', { tag: '@nodata' }, () => {
    // exe: weapons/emplaced.md, and weapons/artillery.md 0x47B456 for 39, 41,
    // 43 and 44, 0x47B521 for 40 —
    // every arm opens on `[pig+0x170]`.
    for (const skill of [39, 40, 41, 43, 44, 45, 46, 47, 48, 49]) expect(isEmplaced(skill), `${skill}`).toBe(true)
    // 50 shares the empty model and has no such gate on its arm.
    expect(isEmplaced(50)).toBe(false)
    expect(isEmplaced(7)).toBe(false)
    expect(isEmplaced(null)).toBe(false)
  })

  test('on its feet a pig pressing FIRE with one gets NOTHING', { tag: '@nodata' }, () => {
    // Not a refusal message, not a click — the exe's arm jumps straight to the
    // "nothing happened" tail. And it is reachable: a crate hands both over.
    expect(press(0, 45)).toBe('inert')
    expect(press(0, 46)).toBe('inert')
    expect(skillFromCrate(41)).toBe(45)
    expect(skillFromCrate(42)).toBe(46)
  })

  test('…and from a SEAT the same press arms the gun', { tag: '@nodata' }, () => {
    expect(press(0, 45, true)).toBe('gun')
    expect(press(0, 46, true)).toBe('gun')
  })

  test('a seat does not turn an ordinary weapon into an emplaced one', { tag: '@nodata' }, () => {
    // The gate is on the SKILL, not on the seat: sitting in a pillbox with a
    // rifle is still a rifle.
    expect(press(0, 7, true)).toBe('gun')
    expect(press(0, 7)).toBe('gun')
  })
})
