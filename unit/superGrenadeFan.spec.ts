// PHASE 002 (domain) — 27 SUPER GRENADE bursts into ten bullets fanned all the
// way round. Pure.
//
// Read out of the exe (weapons/missiles.md in the disasm repo, § Which shots
// one press reaches, the SUPER GRENADE item): kind 32's destructor arm
// (0x432E7C) draws its own blast and then makes ten children before it
// leaves. Each is id 0x190 (pushed at 0x432FEA, made by 0x431F00 at
// 0x432FF1), so kind 12, a BULLET on 6 PISTOL's row; one per pass of `ebx`
// from 0 by 0x199 while under 0xFFA (0x433021..0x43302D), at yaw `ebx`, aim 0
// and charge 0xFFF, from where it burst, each with the burst shot's owner
// (0x432FE9). Row 12 carries no hand-detonate flag (0x4C222D), so no press
// reaches them, and the arm re-seats the camera on none.

import { test, expect } from '@playwright/test'

import { createLobs } from '../src/lib/game/lobs'
import type { Shot } from '../src/lib/game/projectile'
import { createBullets } from '../src/lib/game/bullets'
import type { Bullets } from '../src/lib/game/bullets'
import { blastRadius, blastRange, lobOf } from '../src/lib/game/grenade'
import { fanRounds } from '../src/lib/game/bulletFan'
import { projectileOf, rangeOf } from '../src/lib/game/projectile'
import { AIM_UNITS } from '../src/lib/game/aim'
import { FRAME_SECONDS, fromExeFrames, fromExeSpeed } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import { ObstacleField } from '../src/lib/game/obstacles'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import { GIB_BELOW } from '../src/lib/game/health'
import type { Point } from '../src/lib/game/pose'
import { terrain } from './fixture'
import { pigOf } from './weapons/kit'

type Blasted = Extract<BattleEvent, { kind: 'blasted' }>

const SUPER_GRENADE = 27
const PISTOL = 6
const PYROTECH = 3
const STEP = 1 / 60
/** The engine's 4096-to-a-turn yaw of the k-th round. */
const YAW_STEP = 0x199

/** A pig of nobody's squad standing at `at`, its origin on its soles. */
const standing = (id: number, at: Point, health: number): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health,
    carrying: [],
    holding: null,
    position: { ...at },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/**
 * A PYROTECH throws a 27 high over flat ground, and a press bursts it in the
 * air once it is armed. The REAL lobs hand the fan to the REAL bullets. A
 * victim, when asked for, is stood `victimAt` along heading 0 (+z) from the
 * burst, at the burst's height, the moment the blast is announced — out of
 * the blast's own reach (the lobs see no pigs at all), in a bullet's.
 */
function burstOne(victimAt: number | null = null, health = GIB_BELOW): {
  bullets: Bullets
  thrower: Pig
  at: Point
  victim: Pig | null
  blasts: Blasted[]
  shotEvents: BattleEvent[]
  press: () => void
} {
  const blasts: Blasted[] = []
  const shotEvents: BattleEvent[] = []
  let victim: Pig | null = null
  const bullets = createBullets(
    {
      pigs: () => (victim === null ? [] : [victim]),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0.5
    },
    (event) => shotEvents.push(event)
  )
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0.5,
      bullets
    },
    (event) => {
      if (event.kind !== 'blasted') return
      blasts.push({ ...event, at: { ...event.at } })
      if (victimAt !== null && victim === null) {
        victim = standing(77, { x: event.at.x, y: event.at.y, z: event.at.z + victimAt }, health)
      }
    }
  )
  const thrower = pigOf(PYROTECH)
  thrower.holding = SUPER_GRENADE
  expect(lobs.throwOne(thrower, 0x300, 0x800)).toBe(true)
  // Past the grenade family's three arming frames, so the press reaches it
  // (weapons/missiles.md § The HAND-DETONATE, 0x435BB3..0x435BC0).
  lobs.update(fromExeFrames(3))
  lobs.detonateNow(thrower.id)
  expect(blasts).toHaveLength(1)
  return {
    bullets,
    thrower,
    at: blasts[0].at,
    victim,
    blasts,
    shotEvents,
    press: () => lobs.detonateNow(thrower.id)
  }
}

test('R1: the 27 row fans ten of 6 PISTOL’s rounds, a 0x199 yaw apart, level', { tag: '@nodata' }, () => {
  const fan = lobOf(SUPER_GRENADE)?.fan
  expect(fan).toBeDefined()
  if (fan === undefined) return
  // exe: weapons/missiles.md, 0x432FEA — each child is id 0x190 = 400, kind
  // 0x190 - 0x184 = 12 (0x431F8A, 0x431FA8): the pistol's row
  const round = projectileOf(fan.round)
  expect(round?.id).toBe(0x190)
  expect(round?.kind).toBe(12)
  const rounds = fanRounds(fan)
  // exe: weapons/missiles.md, 0x433021..0x43302D — `ebx` from 0 by 0x199 while
  // under 0xFFA: ten passes, the last at 9 × 0x199 = 0xE61
  expect(rounds).toHaveLength(10)
  rounds.forEach((one, k) => {
    // exe: 0x432FAD — yaw `ebx & 0xFFF`, nothing of the shot's own added
    expect(one.heading).toBeCloseTo(((k * YAW_STEP) / AIM_UNITS) * 2 * Math.PI, 12)
    // exe: 0x432FBF — aim 0
    expect(one.aim).toBe(0)
  })
  expect((9 * YAW_STEP).toString(16)).toBe('e61')
})

test('R1: a 27 that bursts lets ten bullets go flat, evenly round, from where it burst', { tag: '@nodata' }, () => {
  const { bullets, thrower, at, shotEvents } = burstOne()
  const live = bullets.live()
  expect(live).toHaveLength(10)
  // exe: weapons/missiles.md, 0x432F59 — charge 0xFFF on row 6's 300 a frame,
  // through the constructor's `300 * 0xFFF >> 12` (weapons/fire/gauge.md § 3,
  // 0x432159): 299 a frame
  expect(projectileOf(PISTOL)?.speed).toBe(300)
  const speed = fromExeSpeed(299)
  live.forEach((shot, k) => {
    // exe: 0x432FEA — the pistol's round
    expect(shot.skill).toBe(PISTOL)
    // exe: 0x432F3C..0x432FA7 — the burst shot's own place, no lift
    expect(shot.x).toBeCloseTo(at.x, 6)
    expect(shot.y).toBeCloseTo(at.y, 6)
    expect(shot.z).toBeCloseTo(at.z, 6)
    // exe: 0x432FBF — aim 0: level
    expect(shot.vy).toBeCloseTo(0, 6)
    expect(Math.hypot(shot.vx, shot.vz)).toBeCloseTo(speed, 6)
    // exe: 0x432FAD, 0x433021 — yaw k × 0x199 (forward is (sin h, cos h))
    const heading = ((k * YAW_STEP) / AIM_UNITS) * 2 * Math.PI
    expect(shot.vx / speed).toBeCloseTo(Math.sin(heading), 9)
    expect(shot.vz / speed).toBeCloseTo(Math.cos(heading), 9)
    // exe: 0x432FE9 — each with the burst shot's owner
    expect(shot.owner).toBe(thrower.id)
    // exe: weapons/missiles.md § The rows, 0x4320B3 — kind 12 lives twenty
    // frames
    expect(shot.life).toBe(20)
  })
  // No report of their own: the noise is the burst's (sound 12, 0x432F06).
  expect(shotEvents.filter((event) => event.kind === 'fired')).toHaveLength(0)
})

// #678 R1a — a 27 lying on the ground bursts at its centre, over the ground
// whatever moment of its bob the fuse finds it at.
// exe: weapons/fire/grenade-state-machine.md — updates 156 to 163, the first in
// the throw's own step.
for (const frames of [155, 156, 157, 158, 159, 160, 161, 162]) {
  test(`R1a (#678): a 27 lying on flat ground, out after ${frames} frames, sends all ten level over it`, { tag: '@nodata' }, () => {
    const heard: BattleEvent[] = []
    const world = {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    }
    const bullets = createBullets(world, (event) => void heard.push(event))
    const lobs = createLobs({ ...world, bullets }, (event) => void heard.push(event))
    const shot = lobs.drop(SUPER_GRENADE, { x: 0, y: -300, z: 0 }, 0, 0, 0)
    if (shot === null) throw new Error('the 27 row is the read')
    // Out in the middle of a frame, so no rounding of the clock moves it.
    shot.fuse = (frames - 0.5) * FRAME_SECONDS
    for (let frame = 0; frame < frames; frame++) lobs.update(FRAME_SECONDS)
    expect(lobs.live()).toBe(0)
    const live = bullets.live()
    // exe: 0x433021..0x43302D — ten of them.
    expect(live).toHaveLength(10)
    // exe: weapons/fire/grenade-centre.md § Where the centre stands, § The
    // burst — made from the centre's own words, 63 to 70.8 over flat ground
    // (up is −y), and level (0x432FBF).
    for (const round of live) {
      expect(-round.y).toBeGreaterThanOrEqual(62.5)
      expect(-round.y).toBeLessThanOrEqual(71)
      expect(round.vy).toBeCloseTo(0, 6)
    }
    // …so none meets the ground it flies level over: all ten live their
    // twenty frames out (0x4320B3).
    for (let frame = 0; frame < 19; frame++) bullets.update(FRAME_SECONDS)
    expect(bullets.live()).toHaveLength(10)
    expect(heard.filter((event) => event.kind === 'shotLanded')).toHaveLength(0)
  })
}

test('R1: a bullet of the fan that meets a pig hits it as the pistol’s does, credited to the thrower', { tag: '@nodata' }, () => {
  const row = projectileOf(PISTOL)
  const blast = lobOf(SUPER_GRENADE)
  if (row === null || blast === null) throw new Error('the rows are the read')
  // Out of the blast's reach and inside the round's twenty frames.
  const distance = (blastRange(blast) + rangeOf(row)) / 2
  expect(distance).toBeGreaterThan(blastRange(blast))
  expect(distance).toBeLessThan(rangeOf(row))
  const { bullets, thrower, victim, shotEvents } = burstOne(distance)
  for (let frame = 0; frame < 240 && bullets.busy(); frame++) bullets.update(STEP)
  const hurt = shotEvents.filter((event) => event.kind === 'damaged' && event.pig === 77)
  // exe: weapons/fire.md, row 12 of 0x4C2030 +0x0C = 2560 — twenty points
  // (lib/game/projectile.ts `damage`); one round, the heading-0 one, reaches
  // the pig stood on +z
  expect(hurt.map((event) => (event.kind === 'damaged' ? event.amount : 0))).toEqual([20])
  // exe: weapons/missiles.md, 0x432FE9 — the round is the thrower's, so the
  // kill is: one past the overkill, the one a blow deals on the spot
  // (damage/dying-body.md, 0x467CB1)
  expect(shotEvents).toContainEqual(expect.objectContaining({ kind: 'killed', pig: 77, by: thrower.id }))
  expect(victim?.health).toBeLessThanOrEqual(0)
})

// #1956 — what the ten do to a body the blast does not throw (the lobs here see no pig).
// A pig in play is thrown first, and the rounds pass under it:
// docs/facts/weapons/super-grenade.md.
// exe: weapons/fire/grenade-centre.md § The burst, 0x432F3C..0x432FF1 — each is born at
// the burst's centre, and weapons/fire/muzzle-in-box.md § Nothing tests the spot before
// the first step, 0x41688B — its first test is its first frame's travel, 299 long.
// movement/sweep-point-mover.md § What the candidate makes of it: a point is met where it
// goes into the box, 80 to a side, and one that begins inside and ends outside is not.
// Which of the ten are met from each place is the exe's own sweep 0x406AD0 run on them.
for (const { from, rounds } of [
  { from: 0, rounds: 0 },
  { from: 40, rounds: 0 },
  { from: 160, rounds: 3 },
  { from: 200, rounds: 1 }
]) {
  for (const step of [STEP, FRAME_SECONDS]) {
    const where = `${from} from the middle of a pig that stays put, in steps of ${step.toFixed(3)} s`
    test(`#1956 R1: a 27 that bursts ${where}, lands ${rounds} of its ten rounds`, { tag: '@nodata' }, () => {
      const stout = 1000
      const { bullets, victim, shotEvents } = burstOne(from, stout)
      expect(bullets.live()).toHaveLength(10)
      for (let at = 0; at < 2; at += step) bullets.update(step)
      expect(bullets.busy()).toBe(false)
      const hurt = shotEvents.flatMap((event) =>
        event.kind === 'damaged' && event.pig === 77 ? [event.amount] : []
      )
      // exe: weapons/fire/damage.md, row 12 of 0x4C2030 +0x0C = 2560 — twenty points each
      expect(hurt).toEqual(Array<number>(rounds).fill(20))
      expect(victim?.health).toBe(stout - 20 * rounds)
    })
  }
}

test('R1: FIRE pressed after the burst sets off no bullet of the fan', { tag: '@nodata' }, () => {
  const { bullets, blasts, press, shotEvents } = burstOne()
  bullets.update(STEP)
  const before = bullets.live().map((shot) => ({ ...shot }))
  expect(before).toHaveLength(10)
  // exe: weapons/missiles.md § What that makes of a press — the arm leaves the
  // pig's pointer nil (0x4357F4, 0x4358BB), and row 12 carries no flag
  // (0x4C222D): the press reaches no shot
  press()
  expect(blasts).toHaveLength(1)
  expect(shotEvents.filter((event) => event.kind === 'shotLanded')).toHaveLength(0)
  expect(bullets.live().map((shot) => ({ ...shot }))).toEqual(before)
})

// #625 — the burst's own effect id.

test('R1 (#625): a 27 that bursts draws effect 0x46, not the family default 0x54', { tag: '@nodata' }, () => {
  const { blasts } = burstOne()
  // exe: weapons/fire/grenade-centre.md § The burst, the table's 27 SUPER
  // GRENADE line — kind 32's arm (0x432E7C, table entry 0x435AEC) makes its
  // own blast with effect 0x46 at 0x432ECE (weapons/missiles/press-chain.md,
  // the calls between 0x432E7C and 0x433033)
  expect(blasts.map((one) => one.effect)).toEqual([0x46])
  // UNCHANGED: its reach and force are the row's own, as before (lib/game/
  // grenade.ts row 27, untouched here)
  const row = lobOf(SUPER_GRENADE)
  if (row === null) throw new Error('the 27 row is the read')
  expect(blasts[0].radius).toBe(blastRadius(blastRange(row)))
  expect(blasts[0].force).toBe(row.force)
})

test('R1 (#625): effect 0x46 is drawn on parameter row 0 — the orange fireball, the near-black one, the grey puffs', { tag: '@nodata' }, () => {
  // exe: effects/parameters.md § Which ids read which row — `[0x489680 + 0x46 −
  // 1]` is slot 46, whose arm 0x488F80 sets row 0 (§ A grenade explodes on row
  // 0), the same row 0x54 reads; effects/rows.md § Row 0 — B's seventy on
  // frame 1, A's seventy and I's four on frame 2, J's four and K's six on
  // frame 3, and no rings
  const want = [
    { fire: 70, smoke: 0 },
    { fire: 140, smoke: 4 },
    { fire: 140, smoke: 14 }
  ]
  const field = createEffectField(() => 0)
  field.blast({ x: 0, y: 0, z: 0 }, 0x46)
  for (const [index, counts] of want.entries()) {
    field.update(FRAME_SECONDS)
    expect({ fire: field.fire(), smoke: field.smoke() }, `frame ${index + 1}`).toEqual(counts)
    expect(field.rings(), `frame ${index + 1}`).toBe(0)
  }
})

test('a round out of a muzzle is the one the camera rides, and a released one never', { tag: '@nodata' }, () => {
  const ridden: Shot[] = []
  const bullets = createBullets(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0.5,
      camera: { round: (shot) => void ridden.push(shot), burstOver: () => {}, struck: () => {} }
    },
    () => {}
  )
  const shooter = standing(5, { x: 0, y: 0, z: 0 }, 100)
  shooter.holding = PISTOL
  expect(bullets.fire(shooter, 0)).toBe(true)
  const fired = bullets.live()[0]
  expect(bullets.release(PISTOL, { x: 0, y: -300, z: 0 }, Math.PI, 0, 5)).toBe(true)
  expect(bullets.live()).toHaveLength(2)
  // exe: weapons/missiles.md — the SUPER GRENADE's arm re-seats the camera on
  // no child: only the round out of the muzzle is handed to it
  expect(ridden).toEqual([fired])
})
