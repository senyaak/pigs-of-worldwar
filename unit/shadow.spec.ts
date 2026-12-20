// PHASE 002 (domain) — the shadow under a pig, a pickup and a projectile: how
// big, how it shrinks, where its pieces lie and who casts one. Pure, no
// Electron.
//
// Every number is the exe's, read in `library/shadow.md` (0x44EBA0 and its two
// callers, 0x440D42 and 0x45E38C) and `weapons/fire/collider-by-kind.md` (the
// collider each projectile kind is given) in the disasm repo.

import { test, expect } from '@playwright/test'

import { fromExeY, toExeY } from '../src/lib/game/terrain'
import {
  PIG_SHADOW_SIZE,
  PickupModel,
  SHADOW_ALPHA,
  SHADOW_LIFT,
  TRODDEN_MINE_KIND,
  layShadow,
  pickupModelOf,
  pickupShadowSize,
  pigCastsShadow,
  projectileKindOf,
  projectileShadowSize,
  shadowCuts,
  shadowOf,
  shadowRadius
} from '../src/lib/game/shadow'
import { ANIM } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { terrain } from './fixture'

/** The width of the disc: the square's side. */
const across = (size: number, aboveExe: number): number => 2 * shadowRadius(size, aboveExe)

/** Flat ground at elevation 0: game y 0 everywhere. */
const FLAT = (): number => 0

test('a pig on flat ground lays a disc 130 across', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § A pig — the pig box's corner radius, 195.96
  // for 160 × 320 × 160 (movement/collision-box.md, 0x4056E2), read whole at
  // 0x440A7E.
  expect(PIG_SHADOW_SIZE).toBe(195)
  // exe: library/shadow.md § The size, 0x44EBA6..0x44EC47 — r = 195/3 = 65.
  expect(across(PIG_SHADOW_SIZE, 0)).toBe(130)
  // …and the same through the whole of it, feet on the ground.
  expect(shadowOf({ x: 1000, y: 0, z: -3000 }, PIG_SHADOW_SIZE, FLAT).r).toBe(65)
})

test('a rising pig’s disc is 10 narrower for every 512 up, and 106 from 1229 up', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § The size — d = trunc(height / 512 · 5), r = size/3 − d,
  // never under trunc(size/4 + 5) = 53.
  // 5 a side for every 512: one a side for every 102.4.
  expect(across(PIG_SHADOW_SIZE, 102)).toBe(130)
  expect(across(PIG_SHADOW_SIZE, 103)).toBe(128)
  expect(across(PIG_SHADOW_SIZE, 512)).toBe(120)
  expect(across(PIG_SHADOW_SIZE, 1024)).toBe(110)
  expect(across(PIG_SHADOW_SIZE, 1228)).toBe(108)
  expect(across(PIG_SHADOW_SIZE, 1229)).toBe(106)
  expect(across(PIG_SHADOW_SIZE, 5000)).toBe(106)
  // The height is the exe's, which is twice ours (docs/facts/space-and-scale.md):
  // a pig 512 exe units up stands fromExeY(512) above the ground here.
  const up = fromExeY(512)
  expect(shadowOf({ x: 0, y: -up, z: 0 }, PIG_SHADOW_SIZE, FLAT).r).toBe(60)
  // A thing BELOW the ground gets a larger one (the same arithmetic, d < 0).
  expect(across(PIG_SHADOW_SIZE, -512)).toBe(140)
})

test('a grenade, a dart and a laid mine: two thirds of the collision diameter', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md — kind 24 (19 GRENADE) a sphere of 64,
  // kind 36 (17 MEDIC DART) the null point of 16, kind 38 (35 MINE) a box of 64;
  // the projectile passes twice its radius (0x45E351).
  const grenade = projectileKindOf(19)
  const dart = projectileKindOf(17)
  const mine = projectileKindOf(35)
  expect([grenade, dart, mine]).toEqual([24, 36, 38])
  const sizes = [grenade, dart, mine].map((kind) => projectileShadowSize(kind ?? -1))
  expect(sizes).toEqual([128, 32, 110])
  // exe: library/shadow.md § The size, the table: 84, 26, 72 across on the ground
  // (a grenade's centre 64 up and a mine's 32 up leave d at 0).
  expect(sizes.map((size) => across(size, 0))).toEqual([84, 26, 72])
  // …shrinking in flight to half the diameter plus 10: 74, 26, 64.
  expect(sizes.map((size) => across(size, 100_000))).toEqual([74, 26, 64])
  expect(across(128, 102)).toBe(84)
  expect(across(128, 103)).toBe(82)
  expect(across(128, 512)).toBe(74)
})

test('every projectile kind is sized off the collider its kind is given', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md, the byte map 0x432690 and the arms of
  // 0x43260C; a box's size is twice its corner radius made whole.
  const cases: [number, number][] = [
    [0, 270], // the AIRBURST's shell, 64×256×64
    [10, 156], // the BAZOOKA's, 64×128×64
    [11, 110], // the mortar's sub-shell, a box of 64
    [12, 32], // the pistol's, the null point (its birth box of 100 is replaced)
    [21, 256], // a sphere of 128
    [28, 128], // POISON, a sphere of 64 (0x432278)
    [34, 110], // the GUIDED MISSILE, a box of 64
    [40, 110], // a trodden mine, a box of 64 (its birth box of 32 re-sided)
    [46, 110], // the ROCKET
    [47, 156], // the jetpack's pack
    [52, 212], // skill 38's charge, 64×192×64
    [53, 156], // TNT, 64×128×64
    [54, 32], // the other dart
    [60, 128] // past 0x36: the sphere of 64
  ]
  for (const [kind, size] of cases) expect(projectileShadowSize(kind), `kind ${kind}`).toBe(size)
  expect(TRODDEN_MINE_KIND).toBe(40)
  expect(projectileKindOf(SKILL.GUIDED_MISSILE)).toBe(34)
  expect(projectileKindOf(SKILL.JETPACK)).toBe(47)
  expect(projectileKindOf(37)).toBe(53)
})

test('a skill crate, health, the medal and a drum lay 40, 36, 52 and 58', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § A pickup and a projectile — a third of the box's
  // corner radius (0x45E36F): 62, 52, 78, 87; on the ground r is 20, 18, 26, 29.
  const models = [PickupModel.Crate, PickupModel.Health, PickupModel.Medal, PickupModel.Drum]
  expect(models.map(pickupShadowSize)).toEqual([62, 52, 78, 87])
  expect(models.map((model) => across(pickupShadowSize(model), 0))).toEqual([40, 36, 52, 58])
  expect(pickupShadowSize(PickupModel.Crate4)).toBe(62)
  expect(pickupShadowSize(PickupModel.Drum2)).toBe(87)
  expect(pickupModelOf('propoint')).toBe(PickupModel.Medal)
  expect(pickupModelOf('TANK')).toBeNull()
})

test('the square is cut once per axis at the tile line it crosses', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § The cut at the tile edges, 0x44EC4D..0x44ED76.
  expect(shadowCuts(800, 49)).toEqual([751, 849])
  expect(shadowCuts(1000, 49 + 50)).toEqual([901, 1024, 1099])
  expect(shadowCuts(10, 49)).toEqual([-39, 0, 59])
  expect(shadowCuts(-10, 49)).toEqual([-59, 0, 39])
  expect(shadowCuts(-1000, 49)).toEqual([-1049, -1024, -951])
  // An edge exactly on a line is cut there anyway, into a piece of no width.
  expect(shadowCuts(463, 49)).toEqual([414, 512, 512])
  // One piece, two, or four.
  expect(layShadow(1000, 1000, 20, FLAT).pieces).toHaveLength(1)
  expect(layShadow(1020, 1000, 20, FLAT).pieces).toHaveLength(2)
  expect(layShadow(1020, 1020, 20, FLAT).pieces).toHaveLength(4)
})

test('every corner sits on the ground under it, 5 up, so a piece follows its tile', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § The pieces on the ground, 0x44EE45..0x44EE97 —
  // Map::SampleHeight at that corner, plus 5 (ours: fromExeY(5)).
  expect(SHADOW_LIFT).toBe(fromExeY(5))
  // A ridge along x = 1024: up 100 on one side of it per tile, flat on the other.
  const query = terrain((x) => (x > 1024 ? ((x - 1024) / 512) * 100 : 0))
  const ground = (x: number, z: number): number => query.height(x, z)
  const laid = layShadow(1000, 300, 49, ground)
  expect(laid.pieces).toHaveLength(2)
  for (const piece of laid.pieces) {
    for (const corner of piece) expect(corner.y).toBeCloseTo(ground(corner.x, corner.z) - SHADOW_LIFT, 6)
  }
  // The fold: the far piece's outer edge is up the slope, the near piece flat.
  const [near, far] = laid.pieces
  expect(near.every((corner) => corner.y === -SHADOW_LIFT)).toBe(true)
  expect(Math.min(...far.map((corner) => corner.y))).toBeLessThan(-SHADOW_LIFT)
  // The image runs over the whole square, each piece carrying its share.
  expect(near[0]).toMatchObject({ u: 0, v: 0 })
  expect(far[2]).toMatchObject({ u: 1, v: 1 })
  expect(near[2].u).toBeCloseTo((1024 - 951) / 98, 9)
})

test('a pig on a deck still lays it on the terrain below, smaller for the height', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § The size — the height is against Map::SampleHeight,
  // the terrain, and so are the corners: a bridge deck or a roof is in neither.
  const deck = fromExeY(300)
  const laid = shadowOf({ x: 2000, y: -deck, z: 2000 }, PIG_SHADOW_SIZE, FLAT)
  // 300 up: d = trunc(300/512·5) = 2.
  expect(2 * laid.r).toBe(126)
  for (const piece of laid.pieces) for (const corner of piece) expect(corner.y).toBe(-SHADOW_LIFT)
  expect(toExeY(deck)).toBe(300)
})

test('no shadow in a swim, the drowning stroke or the targeting view', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § A pig — `[pig+0x164]` is cleared for clips 5, 6
  // and 0x4A (0x440E6E..0x440E8C) and `Pig::Draw` lays it only when set
  // (0x440D26); camera mode 9 returns before it (0x440B2B).
  expect(pigCastsShadow(ANIM.SWIM, false)).toBe(false)
  expect(pigCastsShadow(6, false)).toBe(false)
  expect(pigCastsShadow(ANIM.DROWNING, false)).toBe(false)
  expect(pigCastsShadow(ANIM.IDLE, false)).toBe(true)
  expect(pigCastsShadow(null, false)).toBe(true)
  expect(pigCastsShadow(ANIM.IDLE, true)).toBe(false)
})

test('the disc is a quarter opaque', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § What the library does with it — alpha 0x40 on every
  // vertex (0x44EF4A), the ground showing through at 0.749.
  expect(1 - SHADOW_ALPHA).toBeCloseTo(0.749, 3)
})
