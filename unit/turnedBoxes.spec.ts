// PHASE 002 (domain) — WHICH COLLISION BOXES ARE TURNED (#791).
//
// Read (exe: movement/turned-bodies.md): a placed prop's constructor ends by
// writing its body's 3x3 as Ry((field 5 − 0x400) & 0xFFF) (0x48D54C), a
// building's does the same (0x43F3B8), and a vehicle hull's writes
// Ry((−0x400 − field 5) & 0xFFF) (0x499C90). § A pig: never — a pig's body
// keeps the identity 3x3 from birth to end, whichever way it faces, walking,
// thrown or landing (0x4065FA; movement/collision-box.md § A pig's box is not
// turned).
//
// The box's i axis in the world is column i of its 3x3
// (movement/collision-box.md, the face picker's columns), and the exe's Ry(a)
// is (c 0 s / 0 1 0 / −s 0 c) (weapons/fire/projectile-pose.md § The rotation
// builders, 0x40F020), so a box turned by a has its own x along (cos a, 0,
// −sin a) and its own z along (sin a, 0, cos a).
//
// Each record is built from its 31 POG fields through the loader's own decoder
// (lib/formats/pog.ts, `objectFromFields`), so field 5 is the stored word.

import { test, expect } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { pigBox } from '../src/lib/game/bodyTouch'
import type { Pig } from '../src/lib/game/game'
import { ObstacleField, orientedOf } from '../src/lib/game/obstacles'
import type { Oriented, Vec } from '../src/lib/game/orientedBox'

/** A turn of 4096ths in radians. */
const radians = (units: number): number => (units / 4096) * 2 * Math.PI

/** A record `name` at the origin, its field 5 `yaw`, its box 64ths in POG
 * fields 10, 9 and 8 (x, y, z), standing on the ground (field 1 is its
 * middle's elevation). */
function record(name: string, yaw: number, box: { x: number; y: number; z: number }): MapObject {
  const fields = new Int16Array(31)
  fields[1] = (box.y * 64) / 2
  fields[3] = 7
  fields[5] = yaw
  fields[8] = box.z
  fields[9] = box.y
  fields[10] = box.x
  fields[13] = 0x0f
  return objectFromFields(name, fields)
}

/** The one box a record makes in the collision world, as an oriented box. */
const boxOf = (object: MapObject): { field: ObstacleField; oriented: Oriented } => {
  const field = new ObstacleField([object])
  expect(field.obstacles, `${object.name} is in the collision world`).toHaveLength(1)
  return { field, oriented: orientedOf(field.obstacles[0]) }
}

const expectAxis = (axis: Vec, expected: Vec, what: string): void => {
  expect(axis.x, `${what} x`).toBeCloseTo(expected.x, 9)
  expect(axis.y, `${what} y`).toBeCloseTo(expected.y, 9)
  expect(axis.z, `${what} z`).toBeCloseTo(expected.z, 9)
}

/** The box's three axes are those of Ry(`units`) of 4096: its columns. */
const expectTurnedBy = (axes: readonly Vec[], units: number, what: string): void => {
  const a = radians(units)
  expectAxis(axes[0], { x: Math.cos(a), y: 0, z: -Math.sin(a) }, `${what} own x`)
  expectAxis(axes[1], { x: 0, y: 1, z: 0 }, `${what} own y`)
  expectAxis(axes[2], { x: Math.sin(a), y: 0, z: Math.cos(a) }, `${what} own z`)
}

/** A FENCE, a breakable (movement/turned-bodies.md § A placed prop: name
 * indexes 28..379 but 75 and 76 are the breakable class 0x48D000), 1024 long,
 * 384 high, 64 through. */
const FENCE = { x: 16, y: 6, z: 1 }

test.describe('R1 a placed prop\'s and a building\'s box turns by (field 5 − 0x400) & 0xFFF', () => {
  for (const yaw of [0x400, 0x800, 0x600, 0x300, 2736, 0, -0x200]) {
    test(`WHEN a prop's field 5 is ${yaw} THEN its box is turned by (F − 0x400) & 0xFFF`, { tag: '@nodata' }, () => {
      // exe: movement/turned-bodies.md § A placed prop, 0x4A59BC (field 5, signed)
      // and 0x48D51F..0x48D54C — 0x4A95A0(0, (yaw − 0x400) & 0xFFF, 0) on the body.
      expectTurnedBy(boxOf(record('FENCE', yaw, FENCE)).oriented.axes, (yaw - 0x400) & 0xfff, 'FENCE')
    })
  }

  test('WHEN a building\'s field 5 is F THEN its box is turned by the same (F − 0x400) & 0xFFF', { tag: '@nodata' }, () => {
    for (const yaw of [0x400, 0x900, 2736, 100]) {
      // exe: movement/turned-bodies.md § The other classes, building — field 5
      // pushed at 0x4A5923, the call 0x43F3B8.
      expectTurnedBy(boxOf(record('PILLBOX', yaw, { x: 8, y: 6, z: 6 })).oriented.axes, (yaw - 0x400) & 0xfff, `PILLBOX ${yaw}`)
    }
  })

  test('…and the turned box is what stops a pig: a FENCE stands across x at 0x400 and across z at 0x800', { tag: '@nodata' }, () => {
    // exe: 0x48D54C — at F = 0x400 the 3x3 is the identity, the fence's 1024
    // along the world's x; at 0x800 it is Ry(0x400), its own x along (0, 0, −1).
    // The pig's box is 80 each side (movement/collision-box.md, 0x466F19) and
    // the fence 32 each side of its line, so 400 off its line along the other
    // axis is clear.
    const along = boxOf(record('FENCE', 0x400, FENCE)).field
    expect(along.blocks(400, 0, 0, 64), 'on the line, 0x400').toBe(true)
    expect(along.blocks(0, 400, 0, 64), 'off the line, 0x400').toBe(false)
    const across = boxOf(record('FENCE', 0x800, FENCE)).field
    expect(across.blocks(0, 400, 0, 64), 'on the line, 0x800').toBe(true)
    expect(across.blocks(400, 0, 0, 64), 'off the line, 0x800').toBe(false)
  })
})

test.describe('R2 a vehicle\'s box turns by (−0x400 − field 5) & 0xFFF', () => {
  for (const yaw of [0, 0x400, 2736, 300, 3500]) {
    test(`WHEN a vehicle's field 5 is ${yaw} THEN its box is turned by (−0x400 − F) & 0xFFF`, { tag: '@nodata' }, () => {
      // exe: movement/turned-bodies.md § The other classes, vehicle hull — Ry((−0x400
      // − field 5) & 0xFFF) at 0x499C90; objects/vehicle-yaws.md § Field 5 is the yaw.
      // The box is the kind's (objects/vehicle-collision.md § The body and its
      // box), level as the hull is born.
      expectTurnedBy(boxOf(record('TANK', yaw, { x: 10, y: 6, z: 6 })).oriented.axes, (-0x400 - yaw) & 0xfff, `TANK ${yaw}`)
    })
  }

  test('…which is not the prop\'s turn: at F = 0 both are −0x400, at F = 0x400 they are a half turn apart', { tag: '@nodata' }, () => {
    // exe: 0x499C90 against 0x48D54C — (−0x400 − 0x400) & 0xFFF = 0x800, (0x400 −
    // 0x400) & 0xFFF = 0.
    expectTurnedBy(boxOf(record('TANK', 0x400, { x: 10, y: 6, z: 6 })).oriented.axes, 0x800, 'TANK')
    expectTurnedBy(boxOf(record('FENCE', 0x400, FENCE)).oriented.axes, 0, 'FENCE')
  })
})

test.describe('R3 a pig\'s box never turns', () => {
  /** A pig standing at `x, z` on the ground, facing `heading`. */
  const pigAt = (x: number, z: number, heading: number): Pig =>
    ({ id: 1, position: { x, y: 0, z }, heading }) as unknown as Pig

  test('WHEN a pig faces any way THEN the box a round or a hull meets lies along the world\'s axes', { tag: '@nodata' }, () => {
    for (const heading of [0, 0.7, Math.PI / 4, Math.PI / 2, 2, Math.PI, 4, 5.5]) {
      // exe: movement/turned-bodies.md § A pig: never — the identity 3x3 from the
      // body constructor (0x412587), its facing kept apart at [pig+0x174]; no
      // turner reaches a pig (Pig::Turn 0x46AF30 does not touch the body).
      expectTurnedBy(pigBox(pigAt(0, 0, heading)).axes, 0, `heading ${heading}`)
    }
  })

  /** A post 128 across standing at the origin, turned 45 degrees by its field 5:
   * (0x600 − 0x400) & 0xFFF = 0x200. Its corner is 64·√2 = 90.5 out along x. */
  const POST = { x: 2, y: 6, z: 2 }

  test('WHEN a pig walks at a turned post THEN its own box, unturned, is what meets it', { tag: '@nodata' }, () => {
    // exe: 0x4065FA — the pig's box is along the world's axes, its face 80 from
    // its middle (0x466F19); the post's corner is 90.5 out. So 165 out the two
    // overlap and 175 out they are clear; a pig's box turned 45 degrees with the
    // post would reach 113 and be in it at 175 too.
    const { field } = boxOf(record('LAMP', 0x600, POST))
    expect(field.blocks(165, 0, 0, 64), '165 out').toBe(true)
    expect(field.blocks(175, 0, 0, 64), '175 out').toBe(false)
  })

  test('WHEN a pig is thrown at a turned post THEN it meets it in the air with the same unturned box', { tag: '@nodata' }, () => {
    // exe: movement/turned-bodies.md § A pig: never — the physics step of the
    // pig's body class 0x4BC238 (0x410DE0) writes velocity and position only, so
    // "a thrown pig flies and lands with its box on the world's axes". A flying
    // pig's contacts are its box against the object (0x402610).
    const { field } = boxOf(record('LAMP', 0x600, POST))
    const from = { x: 400, y: -100, z: 0 }
    expect(field.touches({ x: 165, y: -100, z: 0 }, from), '165 out').not.toHaveLength(0)
    expect(field.touches({ x: 175, y: -100, z: 0 }, from), '175 out').toHaveLength(0)
  })
})
