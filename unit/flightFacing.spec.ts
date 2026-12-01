// PHASE 002 (domain) — which way a flying rocket is turned: the two angles its
// update hands the body each frame it moves. Pure.
//
// exe: weapons/fire/projectile-pose.md (the disasm repo) — 0x4361F2..0x436297:
// yaw = atan2(dz, dx), tilt = atan2(flat, up), each times the double at
// 0x4BC458 (−651.8986, a hair short of −2048/π) and cut toward zero
// (0x4AE390); straight up is (0, 0), straight down (0, 0x800); no movement
// leaves the pose. Slot +0x48 (0x4A95A0) builds Ry(yaw) · Rz(tilt) from them,
// and the draw puts a model point v at M · v (0x45E1FA..0x45E246); the model
// is Y-flipped by its builder (0x45E3F5), so the file's −y end, the rocket's
// nose, is +y in the exe's y-up world.

import { test, expect } from '@playwright/test'

import { facingRadians, flightFacing } from '../src/lib/game/flightFacing'

type Matrix = number[][]

/** The builders as 0x40EE30 and 0x40EEC0 write them, row-major. */
const ry = (a: number): Matrix => [
  [Math.cos(a), 0, Math.sin(a)],
  [0, 1, 0],
  [-Math.sin(a), 0, Math.cos(a)]
]
const rz = (a: number): Matrix => [
  [Math.cos(a), -Math.sin(a), 0],
  [Math.sin(a), Math.cos(a), 0],
  [0, 0, 1]
]
const mul = (a: Matrix, b: Matrix): Matrix =>
  a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]))
const apply = (m: Matrix, v: number[]): number[] => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2])

test('a level flight along x is yaw 0 and a tilt of −1023', { tag: '@nodata' }, () => {
  // atan2(300, 0) · −651.8986 = −1023.99997, cut toward zero (0x4AE390).
  expect(flightFacing(300, 0, 0)).toEqual({ yaw: 0, tilt: -1023 })
  // …and along z, the yaw is the same quarter turn, negated (0x4BC458).
  expect(flightFacing(0, 0, 300)).toEqual({ yaw: -1023, tilt: -1023 })
})

test('straight up is (0, 0), straight down (0, 0x800), and no movement keeps the pose', { tag: '@nodata' }, () => {
  // 0x43620A..0x43621E, 0x436287: dx and dz both 0. Game space is y-down, so
  // up is a negative dy.
  expect(flightFacing(0, -249, 0)).toEqual({ yaw: 0, tilt: 0 })
  expect(flightFacing(0, 249, 0)).toEqual({ yaw: 0, tilt: 0x800 })
  // 0x4361DF: nothing moved, nothing is written.
  expect(flightFacing(0, 0, 0)).toBeNull()
})

test('the exe’s turn puts the nose along the movement', { tag: '@nodata' }, () => {
  const moves = [
    [300, 0, 0],
    [0, 0, -300],
    [-300, 0, 0],
    [200, -150, -90],
    [-176, -176, 120],
    [60, 240, 30],
    [212, 0, 212]
  ]
  for (const [dx, dy, dz] of moves) {
    const facing = flightFacing(dx, dy, dz)
    if (facing === null) throw new Error('a movement was taken for none')
    // In the exe's y-up world: M = Ry(yaw) · Rz(tilt), and the nose is +y.
    const m = mul(ry(facingRadians(facing.yaw)), rz(facingRadians(facing.tilt)))
    const nose = apply(m, [0, 1, 0])
    const length = Math.hypot(dx, dy, dz)
    const along = (nose[0] * dx + nose[1] * -dy + nose[2] * dz) / length
    expect(along, `moving ${dx}, ${dy}, ${dz}`).toBeGreaterThan(0.99999)
  }
})
