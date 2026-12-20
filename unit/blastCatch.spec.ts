// PHASE 002 (domain) — WHO a blast catches (lib/game/blastCatch.ts). Pure.
//
// `[exe]` movement/box-sphere.md (the disasm repo): nothing in a blast's sweep limits
// the distance but the pair test of its sphere against the body's own collider, and the
// one a box gets, 0x404200, is a square past the box's edges. Every number below is that
// note's, from its script's run of the exe's own sweep, or the size of a collider.

import { test, expect } from '@playwright/test'

import { catches, catchesPig } from '../src/lib/game/blastCatch'
import { JETPACK_KIND, packBody } from '../src/lib/game/jetpack'
import type { Oriented } from '../src/lib/game/orientedBox'
import { PIG_HALF } from '../src/lib/game/pigBox'
import type { Point } from '../src/lib/game/pose'
import { UNTURNED, bodyOf } from '../src/lib/game/projectileBody'
import { fromExeY } from '../src/lib/game/terrain'

const GRENADE = 1024
const TNT = 2048

/** Whether a blast of `radius` at `at` catches a pig with its feet at `feet`. */
const pigCaught = (radius: number, at: Point, feet: Point): boolean =>
  catchesPig({ at, radius }, { position: feet })

/** The middle of one cell of the map's grid, so that a blast of 1024 never reaches
 * out of the nine its sweep looks in. */
const MID: Point = { x: 1024, y: 0, z: 1024 }
const from = (x: number, z: number, y = 0): Point => ({ x: MID.x + x, y: MID.y + y, z: MID.z + z })

test('R1 a pig on the ground is caught inside a square of the radius and 80, its sides along the world\'s axes', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md § A pig's box, 0x466F19 → 0x405650.
  expect(PIG_HALF).toEqual([80, 160, 80])
  // exe: movement/box-sphere.md § What the player sees, 0x404200 — on the ground beside
  // it, R + 80 along the world's x and along its z, strictly inside.
  for (const way of [1, -1]) {
    expect(pigCaught(GRENADE, MID, from(way * 1103.9, 0))).toBe(true)
    expect(pigCaught(GRENADE, MID, from(way * 1104, 0))).toBe(false)
    expect(pigCaught(GRENADE, MID, from(0, way * 1103.9))).toBe(true)
    expect(pigCaught(GRENADE, MID, from(0, way * 1104))).toBe(false)
  }
  // exe: the same — along a diagonal up to 1561 for a 1024 blast, "where a round blast
  // would stop at 1137".
  const corner = (distance: number, sx: number, sz: number): Point =>
    from((sx * distance) / Math.SQRT2, (sz * distance) / Math.SQRT2)
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      expect(pigCaught(GRENADE, MID, corner(1500, sx, sz)), 'the repro').toBe(true)
      expect(pigCaught(GRENADE, MID, corner(1561, sx, sz))).toBe(true)
      expect(pigCaught(GRENADE, MID, corner(1562, sx, sz))).toBe(false)
    }
  }
})

test('R1 a burst level with the pig\'s centre catches a little less of the corner, one overhead catches it 160 past the radius', { tag: '@nodata' }, () => {
  // exe: movement/box-sphere.md § When it hits — the closed form the note's script holds
  // the exe's 0x404200 to: past the box on two axes the top and bottom faces answer, each
  // `plane` off the burst, out to √(R² − plane²) past the side. Level with the centre
  // both are 160 off.
  const level = fromExeY(160)
  const at = (distance: number): Point => from(distance / Math.SQRT2, distance / Math.SQRT2)
  // R 512: 80 + √(512² − 160²) = 566.4 along x and along z, 800.9 on the diagonal.
  expect(pigCaught(512, { ...MID, y: -level }, at(800))).toBe(true)
  expect(pigCaught(512, { ...MID, y: -level }, at(801.5))).toBe(false)
  // Straight over the head: the top is 320 of the exe's units over the feet, and the
  // sphere's 1024 over that.
  expect(pigCaught(GRENADE, { ...MID, y: -fromExeY(320 + 1023) }, MID)).toBe(true)
  expect(pigCaught(GRENADE, { ...MID, y: -fromExeY(320 + 1025) }, MID)).toBe(false)
})

test('R1 nothing past the burst\'s own 2048 cell and the eight round it is caught', { tag: '@nodata' }, () => {
  // exe: movement/sweep.md § The candidates, 0x4A75B0, 0x40686D..0x4068C2 — cells of 2048
  // from −0x4000; weapons/fire/blast-past-r.md: "for R 2048 that cuts part of the far
  // corners, by where in its cell the burst falls; for R 1024 it never does".
  const ground = (x: number): Point => ({ x, y: 0, z: 1024 })
  // 2100 off either way, inside the square of 2128: one cell over, and two.
  expect(pigCaught(TNT, ground(10), ground(2110))).toBe(true)
  expect(pigCaught(TNT, ground(10), ground(-2090))).toBe(false)
  expect(pigCaught(TNT, ground(2038), ground(-62))).toBe(true)
  expect(pigCaught(TNT, ground(2038), ground(4138))).toBe(false)
})

test('R2 the flying jetpack\'s box: the note\'s table', { tag: '@nodata' }, () => {
  // exe: movement/box-sphere.md § The flying jetpack's box — half-extents 32, 64, 32
  // (0x4322A2), the farthest centre the exe's whole sweep still hits, box frame.
  const box: Oriented = { centre: { x: 1024, y: 0, z: 1024 }, axes: UNTURNED, half: [32, 64, 32] }
  const caught = (radius: number, way: Point, distance: number): boolean => {
    const share = distance / Math.hypot(way.x, way.y, way.z)
    return catches({ at: from(way.x * share, way.z * share, fromExeY(way.y * share)), radius }, { box })
  }
  const table: [Point, number, number][] = [
    [{ x: 0, y: 1, z: 0 }, 1088, 264], // along the long axis
    [{ x: 1, y: 0, z: 0 }, 1056, 232], // across, face on
    [{ x: 1, y: 0, z: 1 }, 1490.6, 313.2], // between the two short axes
    [{ x: 1, y: 1, z: 0 }, 1492.7, 324.5], // between the long and a short axis
    [{ x: 1, y: 2, z: 1 }, 1200.1, 297.5] // toward a corner of the box
  ]
  for (const [way, big, small] of table) {
    for (const [radius, edge] of [
      [1024, big],
      [200, small]
    ]) {
      expect(caught(radius, way, edge - 0.2), `R ${radius}, ${JSON.stringify(way)}`).toBe(true)
      expect(caught(radius, way, edge + 0.2), `R ${radius}, ${JSON.stringify(way)}`).toBe(false)
    }
  }
})

test('R2 the region turns with the pack: its long reach lies along its flight', { tag: '@nodata' }, () => {
  // exe: movement/box-sphere.md § The flying jetpack's box — "The region turns with the
  // pack's pose"; weapons/fire/projectile-pose.md, row 47's +0x26 of 1.
  const alongX = packBody(MID, { x: 100, y: 0, z: 0 })
  expect(catches({ at: from(1087, 0), radius: GRENADE }, alongX)).toBe(true)
  expect(catches({ at: from(1089, 0), radius: GRENADE }, alongX)).toBe(false)
  expect(catches({ at: from(0, 1055), radius: GRENADE }, alongX)).toBe(true)
  expect(catches({ at: from(0, 1057), radius: GRENADE }, alongX)).toBe(false)
})

test('a ball is caught nearer than the two radii, strictly; a bullet\'s point never', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-push-projectile.md § 5, 0x408D60 — out to R + 64, strictly.
  const grenade = (x: number) => bodyOf(24, from(x, 0), UNTURNED)
  expect(catches({ at: MID, radius: GRENADE }, grenade(1087.9))).toBe(true)
  expect(catches({ at: MID, radius: GRENADE }, grenade(1088))).toBe(false)
  // exe: weapons/projectile-contacts.md § Meeting a blast, 0x4087B0 → 0x408C59 — at its
  // own centre included.
  expect(catches({ at: MID, radius: GRENADE }, bodyOf(12, MID, UNTURNED))).toBe(false)
  expect(catches({ at: MID, radius: GRENADE }, bodyOf(JETPACK_KIND, MID, UNTURNED))).toBe(true)
})
