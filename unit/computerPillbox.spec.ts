// PHASE 002 (domain) — #859: THE COMPUTER'S GUNNER IN A MOUNT, its shot solved
// from the barrel's hinge, and the PILLBOX's whose target is more than 45°
// below it as the barrel points when he aims: he aims down on every step, and
// no round of that aim leaves.
//
// `[exe]`, the disasm repo: `ai/mount-pitch.md` (the hinge, the cut at 0x200
// and the pitch with no floor), `ai/aim-error.md` (the pushes),
// `objects/barrels.md` (the barrels and their stops). The pitch each path hands
// the fire is unit/grunt.spec.ts's, asked of the brain alone; here is where the
// aim starts, and what comes of the pitch in whole headless battles with the
// engine's own brain in the computer's seat.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { Bone } from '../src/lib/formats/hir'
import type { AiFacts } from '../src/lib/game/ai'
import type { BodyExtent } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { MotorAxis } from '../src/lib/game/gunMotor'
import type { Building } from '../src/lib/game/indoors'
import { gunAim } from '../src/lib/game/gunLine'
import { createLocomotion } from '../src/lib/game/locomotion'
import { mountHinge } from '../src/lib/game/mountCentre'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { Patches } from '../src/lib/game/patches'
import { pillboxPitch } from '../src/lib/game/pillboxPatch'
import { shotStart } from '../src/lib/game/shotAim'
import { terrain, terrainBlocks } from './fixture'

// ---- R1: where the aim starts ----

type Seat = NonNullable<AiFacts['acting']['inside']>

const LEVEL: Building['lean'] = { pitch: 0, roll: 0, settling: false, drove: false }

/** A mount at the origin, level, whose box is 400 high on the ground. */
const standing = (mount: Building['mount'], kind: number, turn = 0): Pick<Building, 'box' | 'mount' | 'kind' | 'lean'> => ({
  mount,
  kind,
  lean: LEVEL,
  box: { id: 1, x: 0, z: 0, top: -400, bottom: 0, halfX: 320, halfZ: 320, turn, sloped: false }
})

const seated = (hinge: Seat['hinge']): Parameters<typeof shotStart>[0] => ({
  x: 0,
  y: -200,
  z: 0,
  inside: { id: 1, mount: 'building', kind: 4, magazine: [], hinge }
})

for (const [name, mount, kind, centre, forward, up] of [
  // exe: objects/barrels.md, the rows 0, 2, 3 and 5 of the barrel table: how
  // far forward and up of its carrier's body each barrel is hung
  // (0x43E85E..0x43E916). A building's body is its record's centre; a set-down
  // hull's is 96 over the ground (0x49E720).
  ['a BIG_GUN', 'building', 1, 200, -256, -96],
  ['a PILLBOX', 'building', 4, 200, 320, 96],
  ['an AM_TANK', 'vehicle', 1, 96, 96, 128],
  ['a TANK', 'vehicle', 3, 96, 216, 128]
] as const) {
  test(`#859 R1: in ${name} the aim starts at the barrel's hinge`, { tag: '@nodata' }, () => {
    // exe: ai/mount-pitch.md — 0x4405D0 hands a building's barrel object's
    // position (called at 0x445966 and 0x4455AC), 0x49C560 a vehicle's
    // (0x4459AE, 0x4455BE): the hinge, not the tip, whole numbers.
    expect(shotStart(seated(mountHinge(standing(mount, kind))))).toEqual({ x: forward, y: centre + up, z: expect.closeTo(0) })
    // …turned with its carrier: a quarter turn puts the forward on −z.
    const turned = mountHinge(standing(mount, kind, Math.PI / 2))
    if (turned === null) throw new Error(`${name} has no barrel`)
    expect(turned.z).toBeCloseTo(-forward, 6)
  })
}

test('#859 R1: on foot the aim starts at the pig’s body', { tag: '@nodata' }, () => {
  // exe: 0x4458B9..0x44592C — the pig's own position, its body's, 160 over its
  // soles (0x479860).
  expect(shotStart({ x: 10, y: -200, z: -30, inside: null })).toEqual({ x: 10, y: 360, z: -30 })
})

// ---- whole battles ----

const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: 20, rotations: new Float32Array(20 * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))
const BODY: BodyExtent = { footOffset: 160 }

/** The turn's length: long enough for the mull, the draw, the second's wait and
 * the 512 of the barrel's travel. */
const TURN = 25
/** SNAKE's gunner, a PYROTECHNIC, class 3 (`ai/mount-pitch.md` § On the shipped
 * maps): tier 3, so the light branch's half push is trunc((8 − 3) / 2) = 2. */
const PYROTECHNIC = 3
/** How far past the hinge the target stands, flat. */
const FLAT = 600
/** The PILLBOX's barrel (objects/barrels.md, row 2). */
const HINGE = { forward: 320, up: 96 }

/** The drop from the hinge to the target's body that makes the solver's pitch,
 * `trunc(atan2(−drop, FLAT) · 4096/2π)` (0x4157BA..0x4157F3), exactly `−down`:
 * the middle of that unit. */
const dropFor = (down: number): number => Math.round(FLAT * Math.tan(((down + 0.5) * 2 * Math.PI) / 4096))

interface Run {
  target: Pig
  /** The turn clock on the last step before the handover, seconds, or null
   * while the turn has not passed. */
  clockAtHandover: number | null
  /** The barrel's tilt on the step a round left, or null for none. */
  firedAt: number | null
  /** The steps the barrel stood at its lower stop, and how many of those the
   * barrel's motor was heard running. */
  atStop: number
  motorAtStop: number
  /** Whether the motor was still running as the turn ended. */
  motorAtEnd: boolean
  roundsLeft: number
}

/** A gunner's PILLBOX and the enemy he is given. */
interface Scene {
  /** The record's place, its centre up-positive, and its yaw, 4096 a turn, 0
   * facing +z. */
  pillbox: { x: number; z: number; centre: number; yaw: number }
  /** The enemy's soles, up-positive. */
  target: { x: number; z: number; up: number }
  /** The ground, up-positive. */
  shape: (x: number, z: number) => number
}

/** A PILLBOX over a drop, its barrel toward +z, and an enemy at its foot
 * straight ahead, `down` units of pitch under the hinge. */
const ahead = (down: number): Scene => {
  // The enemy's body is 160 over ground at 0, the hinge `drop` over that.
  const centre = dropFor(down) + BODY.footOffset - HINGE.up
  return {
    pillbox: { x: 0, z: 0, centre, yaw: 0 },
    target: { x: 0, z: HINGE.forward + FLAT, up: 0 },
    shape: (_x, z) => (z <= 0 ? centre - 176 : 0)
  }
}

/**
 * The computer's gunner in the PILLBOX of a scene and its enemy: the battle run
 * until the turn passes.
 */
const play = ({ pillbox: seat, target: stood, shape }: Scene, seed: number, patches: Patches = SHIPPED_PATCHES): Run => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['gunner'] },
      { name: 'B', pigNames: ['target'] }
    ],
    spawns: [
      { x: seat.x, y: -shape(seat.x, seat.z - 900), z: seat.z - 900, heading: 0, body: BODY, pigClass: PYROTECHNIC },
      { x: stood.x, y: -stood.up, z: stood.z, heading: 0, body: BODY }
    ],
    turnSeconds: TURN
  })
  game.cutTurnStart()
  const [gunner] = game.players[0].pigs
  const [target] = game.players[1].pigs
  const query = terrain(shape)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const record = {
    id: 1,
    name: 'PILLBOX',
    x: seat.x,
    y: seat.centre,
    z: seat.z,
    yaw: (seat.yaw * 2 * Math.PI) / 4096,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: []
  } as unknown as MapObject
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(shape), terrainArt: [], objects: [record], clips: CLIPS, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query,
    computer: (side) => side === 0,
    patches,
    seed
  })
  const [pillbox] = engine.indoors.all()
  engine.indoors.seat(gunner, pillbox, createLocomotion(query, gunner.position.x, gunner.position.z, gunner.heading))
  const rounds = (): number => pillbox.magazine.reduce((sum, cell) => sum + cell.amount, 0)
  const loaded = rounds()
  const run: Run = { target, clockAtHandover: null, firedAt: null, atStop: 0, motorAtStop: 0, motorAtEnd: false, roundsLeft: loaded }
  let left = game.timeLeft
  let running = false
  for (let k = 0; k < (TURN + 5) / STEP_SECONDS; k++) {
    heard.length = 0
    engine.update(STEP_SECONDS)
    if (game.handovers > 0) {
      run.clockAtHandover = left
      break
    }
    left = game.timeLeft
    for (const event of heard) if (event.kind === 'gunMotor' && event.axis === MotorAxis.Aim) running = event.playing
    run.motorAtEnd = running
    run.roundsLeft = rounds()
    if (run.roundsLeft < loaded && run.firedAt === null) run.firedAt = pillbox.tilt
    if (pillbox.tilt === -0x200) {
      run.atStop++
      if (running) run.motorAtStop++
    }
  }
  return run
}

const SEEDS = Array.from({ length: 12 }, (_, seed) => seed + 1)

/** The defect's whole account of one battle. */
const expectNoShot = (run: Run, what: string): void => {
  // exe: ai/mount-pitch.md § When it is never met, 0x448DBA — aim down on every
  // step, the press never reached: no round spent, nobody hurt.
  expect(run.firedAt, what).toBeNull()
  expect(run.roundsLeft, what).toBe(6)
  expect(run.target.health, what).toBe(50)
  // exe: objects/barrels.md — the key raises the motor whether or not the stop
  // lets the barrel move: heard on every step at the stop, to the turn's end.
  expect(run.atStop, what).toBeGreaterThan(1000)
  expect(run.motorAtStop, what).toBe(run.atStop)
  expect(run.motorAtEnd, what).toBe(true)
  // …and the turn passes on its clock (0x48FFEB → 0x494430).
  if (run.clockAtHandover === null) throw new Error(`${what}: the turn never passed`)
  expect(run.clockAtHandover, what).toBeLessThanOrEqual(STEP_SECONDS)
}

test('#859 R3: straight ahead and more than 45° below the hinge — the gunner aims down to the end of the turn and no round leaves', { tag: '@nodata' }, () => {
  for (const seed of SEEDS) expectNoShot(play(ahead(0x240), seed), `seed ${seed}`)
})

// ---- SNAKE's gunner, by the way his pillbox faces when he aims ----

/** SNAKE's PILLBOX, rec 25, and the one point of the note's 64-unit grid whose
 * pitch can go under −0x205 (`ai/mount-pitch.md` § On the shipped maps): 64 and
 * 512 from the centre, the feet 40 under the ground the pillbox's centre is 224
 * over. */
const SNAKE = { x: 10752, z: -11712, centre: 2144 }
const POINT = { x: SNAKE.x + 64, z: SNAKE.z + 512, up: SNAKE.centre - 224 - 40 }
/** The yaw that faces the point, to the nearest of 4096: 7.1°. */
const FACING_IT = 81

const onSnake = (yaw: number): Scene => ({
  pillbox: { ...SNAKE, yaw },
  target: POINT,
  // Level at the point's height: the record's own height hangs the pillbox.
  shape: () => POINT.up
})

test('#859 R3: the pitch SNAKE’s point is solved at, by how far off it the pillbox faces', { tag: '@nodata' }, () => {
  const solved = (off: number): number => {
    const yaw = Math.atan2(POINT.x - SNAKE.x, POINT.z - SNAKE.z) + (off * Math.PI) / 180
    const hinge = mountHinge({
      mount: 'building',
      kind: 4,
      lean: LEVEL,
      box: { id: 1, x: SNAKE.x, z: SNAKE.z, top: -SNAKE.centre - 176, bottom: -SNAKE.centre + 176, halfX: 320, halfZ: 320, turn: yaw - Math.PI / 2, sloped: false }
    })
    return gunAim(shotStart(seated(hinge)), { x: POINT.x, y: POINT.up + BODY.footOffset, z: POINT.z }).pitch
  }
  // exe: ai/mount-pitch.md § On the shipped maps, ai/mount-pitch.py `by_heading`
  // — the hinge 320 toward where the pillbox faces (0x4405D0, 0x43E916..
  // 0x43E9F1), the flat distance truncated (0x4157D4).
  for (const [off, right, left] of [
    [0, 0x208, 0x208],
    [1, 0x208, 0x208],
    [2, 0x206, 0x206],
    [3, 0x206, 0x206],
    [5, 0x201, 0x201],
    [7, 0x1fe, 0x1fc],
    [45, 0x146, 0x145],
    [90, 0xcf, 0xcf]
  ]) {
    expect(solved(off), `${off}° one way`).toBe(-right)
    expect(solved(-off), `${off}° the other`).toBe(-left)
  }
})

test('#859 R3: SNAKE’s point with the pillbox facing it — −0x208, 6 under the stop at best, and no round leaves', { tag: '@nodata' }, () => {
  // exe: ai/mount-pitch.md § On the shipped maps; ai/aim-error.md — tier 3
  // pushes by trunc(5 / 2) = 2, so −0x20A, −0x208 or −0x206: 10, 8 or 6 under
  // the stop, past the window of 5 (0x448DBA).
  for (const seed of SEEDS) expectNoShot(play(onSnake(FACING_IT), seed), `seed ${seed}`)
})

test('#859 R3: SNAKE’s point with the pillbox 2.5° off it — −0x206, fired on a push up alone', { tag: '@nodata' }, () => {
  // exe: ai/mount-pitch.md § On the shipped maps — −0x204 is within 5 of the
  // stop, −0x206 and −0x208 are not.
  const runs = SEEDS.map((seed) => play(onSnake(FACING_IT + 28), seed))
  const fired = runs.filter((run) => run.firedAt !== null)
  for (const run of fired) expect(run.firedAt).toBe(-0x200)
  for (const run of runs.filter((one) => one.firedAt === null)) expectNoShot(run, 'no push up')
  expect(fired.length).toBeGreaterThan(0)
  expect(fired.length).toBeLessThan(runs.length)
})

test('#859 R3: SNAKE’s point from the pillbox’s stored heading, 7° off it — −0x1FC, and he fires', { tag: '@nodata' }, () => {
  for (const seed of SEEDS) {
    const run = play(onSnake(0), seed)
    // exe: ai/mount-pitch.md § On the shipped maps — rec 25 is stored at yaw 0.
    if (run.firedAt === null) throw new Error(`seed ${seed}: no shot`)
    // Within 5 of −0x1FC pushed by 2 at most (0x448DBA), and no lower than the stop.
    expect(Math.abs(run.firedAt + 0x1fc), `seed ${seed}`).toBeLessThanOrEqual(7)
    expect(run.firedAt, `seed ${seed}`).toBeGreaterThanOrEqual(-0x200)
  }
})

test('#859 R3: straight ahead at −0x207, the push up brings it within 5 and he fires at the stop', { tag: '@nodata' }, () => {
  // −0x205 is 5 under the stop, inside the window; −0x207 and −0x209 are not.
  const runs = SEEDS.map((seed) => play(ahead(0x207), seed))
  const fired = runs.filter((run) => run.firedAt !== null)
  for (const run of fired) expect(run.firedAt).toBe(-0x200)
  for (const run of runs.filter((one) => one.firedAt === null)) expectNoShot(run, '−0x207 unpushed')
  // The push up is one draw in three (0x44705E, 0x447075).
  expect(fired.length).toBeGreaterThan(0)
  expect(fired.length).toBeLessThan(runs.length)
})

test('#859 R1: a target straight ahead within the barrel’s range is fired at along the line from the hinge, and hit', { tag: '@nodata' }, () => {
  for (const seed of SEEDS) {
    const run = play(ahead(0x100), seed)
    if (run.firedAt === null) throw new Error(`seed ${seed}: no shot`)
    // exe: 0x448DBA — within 5 of the pitch, itself pushed by 2 at most.
    expect(Math.abs(run.firedAt + 0x100), `seed ${seed}`).toBeLessThanOrEqual(7)
    expect(run.target.health, `seed ${seed}`).toBeLessThan(50)
  }
})

// ---- the patch, off in the shipped game ----

test('#859: the patch raises only a PILLBOX’s pitch to its barrel’s floor, and only when it is on', { tag: '@nodata' }, () => {
  const on: Patches = { ...SHIPPED_PATCHES, pillboxPitch: true }
  const seat = (mount: Seat['mount'], kind: Seat['kind']): Seat => ({ id: 1, mount, kind, magazine: [], hinge: null })
  const PILLBOX = seat('building', 4)
  expect(pillboxPitch(SHIPPED_PATCHES, PILLBOX, -0x240)).toBe(-0x240)
  // exe-fix: ai/mount-pitch.md — the barrel's own floor (0x440225..0x440239).
  expect(pillboxPitch(on, PILLBOX, -0x240)).toBe(-0x200)
  expect(pillboxPitch(on, PILLBOX, -0x100)).toBe(-0x100)
  expect(pillboxPitch(on, PILLBOX, 0x240)).toBe(0x240)
  expect(pillboxPitch(on, null, -0x240)).toBe(-0x240)
  expect(pillboxPitch(on, seat('vehicle', 3), -0x240)).toBe(-0x240)
})

test('#859: with the patch on, the gunner fires at −0x200', { tag: '@nodata' }, () => {
  const run = play(ahead(0x240), 1, { ...SHIPPED_PATCHES, pillboxPitch: true })
  expect(run.firedAt).toBe(-0x200)
  expect(run.roundsLeft).toBe(5)
})
