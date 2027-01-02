// PHASE 002 (domain) — which way a lob's model is turned in the air: the pose
// its constructor gives it, and nose first along its movement for a row that
// turns. Pure, no Electron: the rule and a bare scene node.
//
// exe: weapons/fire/projectile-pose.md (the disasm repo). The draw places the
// model by the body's own 3×3 (0x45E1FA..0x45E246). The constructor 0x431F00
// calls slot +0x48, 0x4A95A0, at 0x432371 with (pitch & 0xFFF, yaw & 0xFFF, 0)
// (0x43234D, 0x432369), which writes M = Rx(pitch) · Ry(yaw) · Rz(0), each
// angle times π/2048 (0x4BD760 · 0x4BD764). A row whose +0x26 is 1 is turned
// again every frame it moves (0x4361F2..0x436297); the mortar's shell, kind 42,
// is one (byte 0x4C26E6), and every grenade, mine and charge is not
// (weapons/mines.md § +0x26). The model is built Y-flipped (0x45E3F5), and the
// exe's world is y-up.

import { test, expect } from '@playwright/test'
import { Matrix4, Object3D, Vector3 } from 'three'

import { AIRSHIP_BOMB, BOMBLET, DROPLET, FIRE_BOMB, SUB_SHELL, lob, lobOf } from '../src/lib/game/grenade'
import { TURNS_TO_FLIGHT, birthPose, turnsToFlight } from '../src/lib/game/projectilePose'
import type { LobShot } from '../src/lib/game/snapshot'
import { facingRadians, flightFacing } from '../src/lib/game/flightFacing'
import { poseLob, wearBirthPose } from '../src/renderer/src/three/lobPose'
import { NOSE_AXIS } from '../src/renderer/src/three/noseAlong'

type Matrix = number[][]

/** The builders as 0x40EDA0 and 0x40EE30 write them, row-major. */
const rx = (a: number): Matrix => [
  [1, 0, 0],
  [0, Math.cos(a), -Math.sin(a)],
  [0, Math.sin(a), Math.cos(a)]
]
const ry = (a: number): Matrix => [
  [Math.cos(a), 0, Math.sin(a)],
  [0, 1, 0],
  [-Math.sin(a), 0, Math.cos(a)]
]
const mul = (a: Matrix, b: Matrix): Matrix =>
  a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]))
/** y negated: the exe's world against the game space, and the model
 * builder's flip (0x45E3F5). */
const S: Matrix = [
  [1, 0, 0],
  [0, -1, 0],
  [0, 0, 1]
]
/** The exe's 4096ths to radians (0x4BD760 · 0x4BD764 = π/2048). */
const radians = (units: number): number => (units * Math.PI) / 2048

/** A node's own rotation, row-major. */
const rotationOf = (node: Object3D): Matrix => {
  const m = new Matrix4().makeRotationFromQuaternion(node.quaternion).elements
  // three's elements are column-major.
  return [0, 1, 2].map((row) => [0, 1, 2].map((col) => m[col * 4 + row]))
}

const shotOf = (skill: number, v: { x: number; y: number; z: number }, pose: { pitch: number; yaw: number }): LobShot => ({
  id: 1,
  skill,
  fuse: -1,
  x: 0,
  y: 0,
  z: 0,
  vx: v.x,
  vy: v.y,
  vz: v.z,
  sinking: false,
  alpha: 0xff,
  pose
})

const GRENADE = 19
const MORTAR = 28
const BAZOOKA = 29

test('R1: the mortar’s shell and every other rocket and shell turn to their flight; no grenade or charge does', { tag: '@nodata' }, () => {
  // exe: weapons/fire/projectile-pose.md — +0x26 is 1 on the mortar's kind 42
  // (byte 0x4C26E6) and the bazooka's kind 10 (0x4C21E6).
  expect(lobOf(MORTAR)?.kind).toBe(42)
  expect(turnsToFlight(42)).toBe(true)
  expect(lobOf(BAZOOKA)?.kind).toBe(10)
  expect(turnsToFlight(10)).toBe(true)
  // exe: row +0x26 of the table at 0x4C2030 (40 bytes a kind) is 1 on every
  // other lob that is a rocket or a shell (weapons/mines.md § +0x26: "bullets,
  // darts, rockets and shells") — each skill, its kind and the byte read.
  for (const [skill, kind, byte] of [
    [31, 0, 0x4c2056], // AIRBURST
    [32, 1, 0x4c207e], // SUPER AIRBURST
    [AIRSHIP_BOMB, 2, 0x4c20a6],
    [SUB_SHELL, 11, 0x4c220e],
    [47, 48, 0x4c27d6], // the tank's airburst
    [48, 49, 0x4c27fe], // the tank's bazooka
    [49, 51, 0x4c284e] // the tank's mortar
  ]) {
    expect(lobOf(skill)?.kind, `skill ${skill}`).toBe(kind)
    expect(0x4c2030 + kind * 40 + 0x26, `kind ${kind}'s byte`).toBe(byte)
    expect(turnsToFlight(kind), `skill ${skill}, kind ${kind}`).toBe(true)
  }
  // exe: weapons/mines.md § +0x26 — 0 on every grenade (rows 24..33, 37) and
  // every mine and charge (38..41, 52, 53).
  for (const skill of [19, 20, 21, 22, 24, 25, 26, 27, 30, 33, BOMBLET, 37, 38]) {
    const row = lobOf(skill)
    expect(row, `skill ${skill} has a row`).not.toBeNull()
    expect(turnsToFlight(row?.kind ?? -1), `skill ${skill}, kind ${row?.kind}`).toBe(false)
  }
})

test('#624 R2: the rows that turn are the measured set — every kind of 0..54 but the grenades, mines and charges', { tag: '@nodata' }, () => {
  // exe: weapons/fire/projectile-pose.md § Which rows carry it, measured over
  // all 55 rows by projectile-pose.py — row +0x26 (0x4C2030 + kind·40 + 0x26,
  // copied to the projectile at 0x432000, read at 0x4361F2, compared with 1 at
  // 0x436201) is 0 on kinds 24..33, 37..41, 52 and 53 and 1 on every other
  // kind of 0..54.
  const keeps = new Set([24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 37, 38, 39, 40, 41, 52, 53])
  const measured = Array.from({ length: 55 }, (_, kind) => kind).filter((kind) => !keeps.has(kind))
  expect([...TURNS_TO_FLIGHT].sort((a, b) => a - b)).toEqual(measured)
  for (let kind = 0; kind < 55; kind++) expect(turnsToFlight(kind), `kind ${kind}`).toBe(!keeps.has(kind))
  // exe: projectile-pose.py — the table has 55 rows; a kind past them is no row.
  expect(turnsToFlight(55)).toBe(false)
})

test('#624 R1: the BIG_GUN’s shells and the FIRE BOMB fly nose first, as their rows’ +0x26 of 1 has it', { tag: '@nodata' }, () => {
  // exe: weapons/fire/projectile-pose.md § Which rows carry it
  // (projectile-pose.py) — +0x26 is 1 on kinds 3..9 and 21; each skill's kind
  // is its row's id less 388 (lib/game/grenade.ts).
  for (const [skill, kind] of [
    [FIRE_BOMB, 3], // 59's FIRE BOMB
    [41, 4], // GAS SHELL
    [42, 5], // FIRE RAIN SHELL
    [39, 6], // LONG RANGE SHELL
    [40, 7], // MINE SHELL
    [44, 8], // SHOCK SHELL
    [43, 9], // 1000 LBS SHELL
    [DROPLET, 21] // the FIRE RAIN's droplet
  ]) {
    expect(lobOf(skill)?.kind, `skill ${skill}`).toBe(kind)
    const v = { x: 300, y: -200, z: -120 }
    const mesh = new Object3D()
    // Born in a pose its movement is not: the turn is what it flies in.
    poseLob(mesh, shotOf(skill, v, { pitch: 0x400, yaw: 0x200 }))
    const length = Math.hypot(v.x, v.y, v.z)
    const nose = NOSE_AXIS.clone().applyQuaternion(mesh.quaternion)
    // exe: 0x4361F2..0x436297 — the nose exactly along the frame's movement.
    expect(nose.dot(new Vector3(v.x / length, v.y / length, v.z / length)), `skill ${skill}`).toBeCloseTo(1, 5)
  }
})

test('R1: a mortar shell in flight has its nose along its movement, stood as Ry(yaw) · Rz(tilt) stands it', { tag: '@nodata' }, () => {
  // Out along +x and +z, climbing, then falling: game space, y down.
  for (const v of [
    { x: 300, y: -300, z: 100 },
    { x: -50, y: 200, z: 400 },
    { x: 0, y: 500, z: 0 }
  ]) {
    const mesh = new Object3D()
    // Born at 45° (0x400) on yaw 0x200: the turn is what it flies in.
    poseLob(mesh, shotOf(MORTAR, v, { pitch: 0x400, yaw: 0x200 }))
    const length = Math.hypot(v.x, v.y, v.z)
    const nose = NOSE_AXIS.clone().applyQuaternion(mesh.quaternion)
    // exe: 0x4361F2..0x436297 — the nose exactly along the frame's movement.
    expect(nose.dot(new Vector3(v.x / length, v.y / length, v.z / length))).toBeCloseTo(1, 5)
    // …and the whole of it is Ry(yaw) · Rz(tilt) of that movement, in the
    // exe's world: S · M · S here.
    const facing = flightFacing(v.x, v.y, v.z)
    if (facing === null) throw new Error('it moved')
    const rz = (a: number): Matrix => [
      [Math.cos(a), -Math.sin(a), 0],
      [Math.sin(a), Math.cos(a), 0],
      [0, 0, 1]
    ]
    const exe = mul(S, mul(mul(ry(facingRadians(facing.yaw)), rz(facingRadians(facing.tilt))), S))
    const drawn = rotationOf(mesh)
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(drawn[i][j]).toBeCloseTo(exe[i][j], 6)
  }
})

test('R2: a lob keeps the aim it was thrown at, and its birth pose is that aim and its yaw, each to one turn', { tag: '@nodata' }, () => {
  const shot = lob(GRENADE, { x: 0, y: 0, z: 0 }, Math.PI / 2, 0x300, 0x800, () => 0)
  expect(shot?.aim).toBe(0x300)
  // exe: 0x43234D, 0x432369 — both angles `& 0xFFF`. This engine's heading
  // π/2 is forward +x, the exe's yaw 0 (lib/game/targeting.ts).
  expect(birthPose(0x300, Math.PI / 2)).toEqual({ pitch: 0x300, yaw: 0 })
  expect(birthPose(0x1300, Math.PI / 2)).toEqual({ pitch: 0x300, yaw: 0 })
  // …and heading 0, forward +z, is the exe's quarter turn 0x400; an aim a
  // little under the flat wraps to the top of the turn.
  expect(birthPose(-0x100, 0)).toEqual({ pitch: 0xf00, yaw: 0x400 })
})

test('R2: a grenade in flight is turned by Rx(pitch) · Ry(yaw) of its aim, not by its movement', { tag: '@nodata' }, () => {
  for (const pose of [
    { pitch: 0x400, yaw: 0 },
    { pitch: 0x2aa, yaw: 0x300 },
    { pitch: 0xf00, yaw: 0xa80 },
    { pitch: 0, yaw: 0x123 }
  ]) {
    const mesh = new Object3D()
    // A pose left on the node from last frame must not survive (the meshes are
    // a pool, three/grenades.ts).
    mesh.rotation.set(1, 2, 3)
    poseLob(mesh, shotOf(GRENADE, { x: 200, y: -150, z: -80 }, pose))
    // exe: 0x432371 — M = Rx(pitch) · Ry(yaw), drawn as S · M · S here.
    const exe = mul(S, mul(mul(rx(radians(pose.pitch)), ry(radians(pose.yaw))), S))
    const drawn = rotationOf(mesh)
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(drawn[i][j]).toBeCloseTo(exe[i][j], 6)
    // exe: weapons/fire/projectile-pose.md § At birth — the nose of the birth
    // pose is (0, cos p, sin p) in the exe's y-up world, whatever the yaw:
    // (0, −cos p, sin p) in game space.
    const nose = NOSE_AXIS.clone().applyQuaternion(mesh.quaternion)
    const p = radians(pose.pitch)
    expect(nose.x).toBeCloseTo(0, 6)
    expect(nose.y).toBeCloseTo(-Math.cos(p), 6)
    expect(nose.z).toBeCloseTo(Math.sin(p), 6)
  }
})

test('R2: the birth pose on its own is the constructor’s product', { tag: '@nodata' }, () => {
  const mesh = new Object3D()
  wearBirthPose(mesh, { pitch: 0x155, yaw: 0x6ab })
  // exe: 0x4A95A0 — Rz(a3) assigned, then Ry(a2) and Rx(a1) each premultiplied
  // (0x40EF50 with the new rotation first, 0x40F00C, 0x40F04C).
  const exe = mul(S, mul(mul(rx(radians(0x155)), ry(radians(0x6ab))), S))
  const drawn = rotationOf(mesh)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(drawn[i][j]).toBeCloseTo(exe[i][j], 6)
})
