// PHASE 002 (domain) — a projectile touches with its own kind's collider. Pure.
//
// Read in `weapons/fire/collider-by-kind.md` (the disasm repo): every
// projectile is born with a box of side 35 (0x4A8ED5) and then given its
// kind's own collider by the switch at 0x432211 — a box re-sided, a sphere or
// the null point — and it is that shape that touches, by the pair test of the
// two classes: a box against a sphere 0x404200 (`movement/box-sphere.md`), a
// box against a box 0x402610 (`movement/box-box.md`), a box against a point
// 0x4084C0. Every number asserted here says where it was read.

import { test, expect } from '@playwright/test'

import { pigBox, pigTouching } from '../src/lib/game/bodyTouch'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { JETPACK_KIND, packBody } from '../src/lib/game/jetpack'
import { sphereTouches } from '../src/lib/game/orientedBox'
import type { Oriented } from '../src/lib/game/orientedBox'
import type { Point } from '../src/lib/game/pose'
import { UNTURNED, bodyOf, flightAxes, meetsBox } from '../src/lib/game/projectileBody'
import { toExeY } from '../src/lib/game/terrain'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

/** A GRENADE (row 19) and a CLUSTER (row 20) are kinds 24 and 25
 * (lib/game/grenade.ts); a pistol's round is kind 12 (lib/game/projectile.ts). */
const GRENADE_KIND = 24
const CLUSTER_KIND = 25
const PISTOL_KIND = 12

/** A pig with the middle of its box at the origin, its feet 160 under it (exe:
 * movement/collision-box.md, 0x466F19, 0x479860). */
const standing = (): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['target'] }],
    spawns: [{ x: 0, y: 160, z: 0, heading: 0, pigClass: 0 }]
  })
  return game.players[0].pigs[0]
}

test('#483 the box-and-sphere test reaches a square past a box\'s edges', { tag: '@nodata' }, () => {
  // exe: weapons/fire/lob-pig-touch.md § How far the ball reaches the pig —
  // the exe's own 0x404200, run by its script on a standing pig's box (half
  // 80, 160, 80, centre 160 over the ground) and a ball of 64: 144 straight
  // out from a side, 177.1 toward a corner lying on the ground, 384 over the
  // ground over the head, and 203.6 toward a corner level with the top face.
  const pig: Oriented = { centre: { x: 0, y: 160, z: 0 }, axes: UNTURNED, half: [80, 160, 80] }
  const touches = (x: number, y: number, z: number): boolean => sphereTouches(pig, { x, y, z }, 64)
  expect(touches(143.9, 63, 0)).toBe(true)
  expect(touches(144.1, 63, 0)).toBe(false)
  const diagonal = 177.1 / Math.SQRT2
  expect(touches(diagonal - 0.1, 63, diagonal - 0.1)).toBe(true)
  expect(touches(diagonal + 0.1, 63, diagonal + 0.1)).toBe(false)
  expect(touches(0, 383.9, 0)).toBe(true)
  expect(touches(0, 384.1, 0)).toBe(false)
  const square = 203.6 / Math.SQRT2
  expect(touches(square - 0.1, 320, square - 0.1)).toBe(true)
  expect(touches(square + 0.1, 320, square + 0.1)).toBe(false)
  // …and a ball wholly inside, farther than 64 from every face plane, is no
  // touch: a centre 70 up on the pig's axis (§ How far the ball reaches).
  expect(touches(0, 70, 0)).toBe(false)
})

test('#483 each kind\'s body is its collider: a sphere, a box, the null point', { tag: '@nodata' }, () => {
  const at: Point = { x: 10, y: -20, z: 30 }
  // exe: weapons/fire/collider-by-kind.md § Every kind — 24 and 25 a sphere of
  // 64 (0x4322AE: MakeCollider(2, 64, 64, 64), its fourth argument the
  // radius, 0x4AAA95); the heights in the exe's space, doubled (`toExeY`).
  for (const kind of [GRENADE_KIND, CLUSTER_KIND]) {
    expect(bodyOf(kind, at, UNTURNED)).toEqual({ sphere: { x: 10, y: toExeY(-20), z: 30 }, radius: 64 })
  }
  // exe: kind 47's arm 0x4322A2, MakeCollider(0, 0x40, 0x80, 0x40) at
  // 0x4322B8, halved by 0x405650 at 0x4AA990: half-extents 32, 64, 32.
  const pack = bodyOf(JETPACK_KIND, at, UNTURNED)
  if (!('box' in pack)) throw new Error('the pack is not a box')
  expect(pack.box.half).toEqual([32, 64, 32])
  // exe: 0x432243 — the guns' rounds the null point (0x4AAF45).
  expect(bodyOf(PISTOL_KIND, at, UNTURNED)).toEqual({ point: { x: 10, y: toExeY(-20), z: 30 } })
})

test('#483 a body turned to its flight lies its long side along the move', { tag: '@nodata' }, () => {
  // exe: weapons/fire/projectile-pose.md § Every frame it moves — the update
  // turns the body by Ry(a2) · Rz(a3) of the frame's move (0x4361F2..0x436297)
  // and its own y, the nose, comes out along the move. Game space is y-down
  // and the move's height is the exe's, doubled.
  const close = (a: Point, b: Point): void => {
    expect(a.x).toBeCloseTo(b.x, 2)
    expect(a.y).toBeCloseTo(b.y, 2)
    expect(a.z).toBeCloseTo(b.z, 2)
  }
  for (const move of [
    { x: 0, y: 0, z: 5 },
    { x: 3, y: 0, z: -4 },
    { x: 0, y: -7, z: 0 },
    { x: 0, y: 7, z: 0 },
    { x: 1, y: -1, z: 1 }
  ]) {
    const axes = flightAxes(move)
    if (axes === null) throw new Error('a move gave no pose')
    const along = { x: move.x, y: toExeY(move.y), z: move.z }
    const length = Math.hypot(along.x, along.y, along.z)
    close(axes[1], { x: along.x / length, y: along.y / length, z: along.z / length })
  }
  // exe: 0x4361DF — no move, the pose is left as it was.
  expect(flightAxes({ x: 0, y: 0, z: 0 })).toBeNull()
})

test('#483 R1 a GRENADE touches a pig as a sphere of 64', { tag: '@nodata' }, () => {
  // The Repro: a grenade passing 50 off a pig's box, its centre never within
  // 17.5 of it. exe: 0x432211 → 0x4322AE, a sphere of 64, against the pig's
  // box (80, 160, 80 about its middle, movement/collision-box.md, 0x466F19) by 0x404200: straight out from a face it reaches
  // its radius past the face. So 50 off touches, and 70 off does not.
  const pig = standing()
  const grenade = (off: number) => bodyOf(GRENADE_KIND, { x: PIG_SIDE + off, y: 0, z: 0 }, UNTURNED)
  expect(pigTouching(grenade(50), undefined, false, [pig])).toBe(pig)
  expect(pigTouching(grenade(70), undefined, false, [pig])).toBeNull()
  // …and over the pig's head it reaches 64 of the exe's height over the box's
  // top: 32 of this world's (`toExeY`).
  const over = (off: number) => bodyOf(GRENADE_KIND, { x: 0, y: -160 - off, z: 0 }, UNTURNED)
  expect(pigTouching(over(31), undefined, false, [pig])).toBe(pig)
  expect(pigTouching(over(33), undefined, false, [pig])).toBeNull()
})

test('#483 R2 the flying pack is a box 64 × 128 × 64, long along its flight', { tag: '@nodata' }, () => {
  // exe: 0x4322B8 MakeCollider(0, 0x40, 0x80, 0x40), halved by 0x405650 at
  // 0x4AA990 — half-extents 32, 64, 32 — its long axis along each frame's
  // move (row 47 +0x26 = 1, 0x4C27AE; 0x4361F2..0x436297), meeting the pig's
  // box by 0x402610 (`movement/box-box.md`): they touch while they overlap.
  // Flying level along z, it reaches 64 ahead and 32 to either side.
  const pig = standing()
  const box = pigBox(pig)
  const level = { x: 0, y: 0, z: 1 }
  const ahead = (off: number) => packBody({ x: 0, y: 0, z: -(PIG_SIDE + off) }, level)
  const beside = (off: number) => packBody({ x: PIG_SIDE + off, y: 0, z: 0 }, level)
  expect(meetsBox(ahead(60), box)).toBe(true)
  expect(meetsBox(ahead(68), box)).toBe(false)
  expect(meetsBox(beside(28), box)).toBe(true)
  expect(meetsBox(beside(36), box)).toBe(false)
  // …and flying across x, the same box lies the other way.
  const across = { x: 1, y: 0, z: 0 }
  expect(meetsBox(packBody({ x: PIG_SIDE + 60, y: 0, z: 0 }, across), box)).toBe(true)
  expect(meetsBox(packBody({ x: 0, y: 0, z: PIG_SIDE + 60 }, across), box)).toBe(false)
})
