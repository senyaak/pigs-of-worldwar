// PHASE 002 (domain) — the pad steers a let-go jetpack pilot under its canopy.
// Pure.
//
// Read whole in `weapons/jetpack-let-go.md` § The pad steers the canopy (the
// disasm repo): the arm 0x494945..0x495191 of the input call of modes 11 and
// 13. Every number asserted here says where it was read.

import { expect, test } from '@playwright/test'

import { CANOPY_KEY_STEP, CANOPY_STILL, canopyMoves, steerCanopy } from '../src/lib/game/canopySteer'
import type { CanopyInput } from '../src/lib/game/canopySteer'
import { WORLD_LIMIT } from '../src/lib/game/terrain'

const keys = (walk: number, turn: number): CanopyInput => ({ walk, turn, walkKeys: true, stick: [0, 0, 0, 0] })
const stick = (x: number, y: number): CanopyInput => ({ walk: 0, turn: 0, walkKeys: false, stick: [x, y, 0, 0] })

/** A heading of π/2 faces +x, which is the exe's yaw 0 (lib/game/targeting.ts
 * `yawOfHeading`): the one bearing whose table entry is exactly 1. LEFT
 * lowers the heading (lib/game/locomotion.ts), so its left is +z. */
const EAST = Math.PI / 2

test('R2 a key alone drifts it 8, forward, back or to a side of its facing', { tag: '@nodata' }, () => {
  // exe: 0x49499B, 0x494A73, 0x494B49, 0x494C43 — `push 8` before each 0x44E620.
  expect(CANOPY_KEY_STEP).toBe(8)
  // exe: 0x494952..0x49499D — UP: 8 along the yaw. 0x44E620 multiplies by the
  // cos and sin tables (0x44E634, 0x44E642) and truncates each axis
  // (0x4AE390): along yaw 0 that is the whole 8.
  expect(steerCanopy({ x: 100, z: 100 }, keys(1, 0), EAST)).toEqual({ x: 108, z: 100 })
  // exe: 0x494A33..0x494A75 — DOWN: along yaw − 0x800. The tables are filled
  // with i·2π/4096 off a 2π a hair over the true one (0x44E14B, the double at
  // 0x4BC710), so the entry for a half or a quarter turn is a hair under 1 and
  // 8 of it truncates to 7: back and to the sides it drifts 7.
  expect(steerCanopy({ x: 100, z: 100 }, keys(-1, 0), EAST)).toEqual({ x: 93, z: 100 })
  // exe: 0x494B1E..0x494B64 — LEFT: along yaw + 0x400, +z for a pig facing +x.
  expect(steerCanopy({ x: 100, z: 100 }, keys(0, -1), EAST)).toEqual({ x: 100, z: 107 })
  // exe: 0x494BFD..0x494C45 — RIGHT: along yaw − 0x400.
  expect(steerCanopy({ x: 100, z: 100 }, keys(0, 1), EAST)).toEqual({ x: 100, z: 93 })
  // …relative to the way the pig faces: turned to +z, UP drifts it along +z.
  expect(steerCanopy({ x: 100, z: 100 }, keys(1, 0), 0)).toEqual({ x: 100, z: 107 })
  // …and one of each axis at once is both moves.
  expect(steerCanopy({ x: 100, z: 100 }, keys(1, -1), EAST)).toEqual({ x: 108, z: 107 })
})

test('R2 both keys of a pair move nothing on that axis, and keys keep the stick out', { tag: '@nodata' }, () => {
  // exe: 0x49495D..0x494962, 0x494B11..0x494B18 — UP and DOWN together (the
  // steering set's `walk` 0 with a key down) skip the axis.
  expect(canopyMoves(keys(0, 0), 0)).toEqual([])
  // exe: 0x494CD9 — any of bits 0xF down: the stick is not read.
  expect(canopyMoves({ walk: 0, turn: 0, walkKeys: true, stick: [127, -127, 0, 0] }, 0)).toEqual([])
  // Hands off: nothing moves, and the place is left as it is.
  expect(steerCanopy({ x: 10.5, z: -3.25 }, CANOPY_STILL, 0)).toEqual({ x: 10.5, z: -3.25 })
})

test('R2 the stick drifts it up to 7 a frame', { tag: '@nodata' }, () => {
  // exe: 0x4947FB..0x494833 — the bytes halved toward zero, Y negated; then
  // each divided by 8 toward zero (0x494D24..0x494D30): a full push is
  // 127 → 63 → 7, handed to 0x44E620 as the distance.
  // Stick UP is Y negative (lib/game/stick.ts): forward, the whole 7 along yaw 0.
  expect(steerCanopy({ x: 0, z: 0 }, stick(0, -127), EAST)).toEqual({ x: 7, z: 0 })
  // DOWN: back, along yaw − 0x800 (0x494DCD..0x494EAB) — a hair under, so 6.
  expect(steerCanopy({ x: 0, z: 0 }, stick(0, 127), EAST)).toEqual({ x: -6, z: 0 })
  // X negative is LEFT, along yaw + 0x400 (0x494EBD..0x494F9C); X positive
  // RIGHT, along yaw − 0x400 (0x494FA1..0x49507D).
  expect(steerCanopy({ x: 0, z: 0 }, stick(-127, 0), EAST)).toEqual({ x: 0, z: 6 })
  expect(steerCanopy({ x: 0, z: 0 }, stick(127, 0), EAST)).toEqual({ x: 0, z: -6 })
  // A light push, 15: halved to 7, an eighth of that is nothing.
  expect(steerCanopy({ x: 0, z: 0 }, stick(0, -15), EAST)).toEqual({ x: 0, z: 0 })
  // 16 → 8 → 1.
  expect(steerCanopy({ x: 0, z: 0 }, stick(0, -16), EAST)).toEqual({ x: 1, z: 0 })
})

test('R2 each move lands on a whole number, inside the box of ±12288', { tag: '@nodata' }, () => {
  // exe: 0x4949CB..0x4949E7 — `ftol` of the position, the step added, stored back.
  expect(steerCanopy({ x: 10.75, z: -20.5 }, keys(1, 0), EAST)).toEqual({ x: 18, z: -20 })
  // exe: 0x4950C2..0x495187 — once anything moved, x and z held to ±12288.
  expect(WORLD_LIMIT).toBe(12288)
  expect(steerCanopy({ x: 12286, z: 0 }, keys(1, 0), EAST)).toEqual({ x: 12288, z: 0 })
  expect(steerCanopy({ x: 0, z: -12284 }, keys(0, 1), EAST)).toEqual({ x: 0, z: -12288 })
})
