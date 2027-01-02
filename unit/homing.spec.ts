// PHASE 002 (domain) — 34 HOMING MISSILE: the target and the flight. Pure.
//
// Read whole in `weapons/targeting.md` and `weapons/missiles.md` (the disasm
// repo): the weapon-in-hand handler 0x493BB0, the placement press
// 0x4938C0..0x493A89, the snap 0x497B40, kind 35's row at 0x4C25A8, the
// arming arm 0x436961 / 0x436A2D, the seeking state 0x436ADD and both
// contact handlers, 0x4377D0 and 0x4381F0 (§ Meeting the ground, a body or a
// blast). Every number
// asserted here says where it was read; the frame-by-frame ones are the exe's
// per-frame arithmetic, stepped once per `FRAME_SECONDS` (lib/game/jetpack.ts
// says why that clock).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { HOMING_EFFECT_ID } from '../src/lib/game/blast'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { LAUNCH_HOLD } from '../src/lib/game/launchHold'
import type { Bodies } from '../src/lib/game/bodyTouch'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import {
  ARMING_FRAMES,
  ARMING_GRAVITY,
  ARRIVE,
  HOMING_BLAST,
  HOMING_DAMAGE,
  HOMING_FORCE,
  HOMING_KIND,
  SEEK_FRAMES,
  SEEK_JITTER,
  TURN_FAR,
  TURN_NEAR,
  createHoming,
  launchSpeed,
  turnToward
} from '../src/lib/game/homing'
import {
  HOMING_SKILL,
  SNAP_REACH,
  TargetPress,
  bearingOf,
  createTargeting,
  place,
  pressOf,
  putAway,
  snapTarget,
  takeInHand
} from '../src/lib/game/targeting'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { BattleEvent } from '../src/lib/game/events'
import { die } from '../src/lib/game/health'
import { HAND_BONE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { terrain } from './fixture'
import { waterSounds } from './listening'
import { heldRig } from './launchHoldFixture'
import { NO_CRATES, block, cratesOf, crateIn, fieldOf } from './roundWorld'
import { colliderRadius } from '../src/lib/game/projectileCollider'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80
/** Half of it up and down: its middle over its feet (0x479860). */
const PIG_UP = 160

/** 45° up in the aim's own units. */
const AIM_45 = 512

/** Pigs standing at these points, on flat ground. */
const field = (...at: { x: number; z: number }[]): Pig[] => {
  const game = new Game({
    players: [{ name: 'A', pigNames: at.map((_, i) => `pig${i}`) }],
    spawns: at.map(({ x, z }) => ({ x, z, heading: 0, pigClass: 0 }))
  })
  return game.players.flatMap((player) => player.pigs)
}

interface RigOptions {
  roll?: number
  wet?: boolean
  obstacles?: Bodies['obstacles']
  crates?: Bodies['crates']
}

/** A homing missile over ground at height 0 (or water), recording what it
 * says. `roll` is the battle's stream, pinned; the map's boxes and crates are
 * none unless a spec hands some in. */
const rig = (
  pigs: Pig[],
  { roll = 0, wet = false, obstacles = NO_OBSTACLES, crates = NO_CRATES }: RigOptions = {}
) => {
  const events: BattleEvent[] = []
  const held = heldRig()
  const homing = createHoming(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: wet ? terrain(() => 0, () => ({ type: TILE_WATER | 4 })) : terrain(() => 0),
      mines: { tread: () => false },
      obstacles,
      crates,
      holds: held.holds,
      random: () => roll,
      // The hand's bone, put where a spec can see it: the offset itself, off
      // the pig's feet — so a fire's muzzle is the row it asked for.
      pose: { boneToWorld: (pig, bone, offset) => (bone === HAND_BONE ? { x: pig.position.x + offset.x, y: pig.position.y + offset.y, z: pig.position.z + offset.z } : null) },
      shells: () => []
    },
    (event) => events.push(event)
  )
  /** One exe frame. */
  const frame = (): void => held.step(() => homing.update(FRAME_SECONDS))
  const blasts = (): { at: Point; effect: number }[] =>
    events.flatMap((one) => (one.kind === 'blasted' ? [{ at: one.at, effect: one.effect }] : []))
  return { homing, events, frame, blasts }
}

test('the numbers are the row and the arms', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, row 35 at 0x4C25A8 — kind 35 is skill 34's
  // record +0x10 (423) less 388; +0x04 2048, +0x08 3900, +0x0C 5120 (forty
  // points), +0x14 arming 12, +0x18 fuse 250, and the fuse's random nought
  // to seven.
  expect(HOMING_KIND).toBe(35)
  expect([HOMING_BLAST, HOMING_FORCE, HOMING_DAMAGE]).toEqual([2048, 3900, 5120])
  expect([ARMING_FRAMES, SEEK_FRAMES, SEEK_JITTER]).toEqual([12, 250, 7])
  // exe: 0x433182 — the destructor's effect, 0x49.
  expect(HOMING_EFFECT_ID).toBe(0x49)
  // exe: 0x436BAF..0x436BD6 — the turn's steps; 0x436C91 — the arrival box.
  expect([TURN_FAR, TURN_NEAR, ARRIVE]).toEqual([0x40, 0x20, 512])
  // exe: weapons/targeting.md, 0x497B59 — the snap's reach.
  expect(SNAP_REACH).toBe(1024)
  // exe: the constructor scales the row's speed by the charge out of 4096,
  // rounded down — 400 at a full gauge is 399.
  expect(launchSpeed(GAUGE_FULL)).toBe(399)
  // exe: 0x432170..0x432182 — never under 150, for kind 35 alone; a quarter's would be 100.
  expect(launchSpeed(0x400)).toBe(150)
  expect(launchSpeed(0x700)).toBe(175)
  // exe: row +0x24 is 1 — plain gravity while it arms (0x4AA0D0).
  expect(ARMING_GRAVITY).toBe(10)
})

test.describe('which press does what', () => {
  test('taking the missile in hand opens the view; the first press PLACES', { tag: '@nodata' }, () => {
    // exe: 0x493C71 — the weapon-in-hand handler's arm for 34 raises the flag.
    const state = createTargeting()
    takeInHand(state, HOMING_SKILL)
    expect(state.open).toBe(true)
    // exe: 0x4938C9 — a fresh press with the flag up places the target.
    expect(pressOf(state, HOMING_SKILL)).toBe(TargetPress.Place)
    const [placer] = field({ x: 0, z: 0 })
    place(state, placer, { x: 3000, y: 0, z: 0 }, [placer], [])
    // exe: 0x493992 — and drops the flag.
    expect(state.open).toBe(false)
    expect(state.target).toEqual({ x: 3000, y: 0, z: 0 })
  })

  test('…and the NEXT press charges the gauge, whose release fires', { tag: '@nodata' }, () => {
    // exe: 0x493A8E — with the flag down the press falls to the gauge (record
    // +0x14 is 1), and the fire switch's arm for 34, 0x493EA3, lets the
    // release through only while the flag is down.
    const state = createTargeting()
    takeInHand(state, HOMING_SKILL)
    const [placer] = field({ x: 0, z: 0 })
    place(state, placer, { x: 3000, y: 0, z: 0 }, [placer], [])
    expect(pressOf(state, HOMING_SKILL)).toBe(TargetPress.Charge)
  })

  test('putting it away closes the view, and nothing else opens it', { tag: '@nodata' }, () => {
    // exe: 0x493CFC — the handler's 0 arm for 34 drops the flag first.
    const state = createTargeting()
    takeInHand(state, HOMING_SKILL)
    putAway(state)
    expect(state.open).toBe(false)
    // exe: byte map 0x493DC4 — of the pig's weapons only 34 (with the
    // airstrikes, not built here) takes the arm that opens it.
    takeInHand(state, 29)
    expect(state.open).toBe(false)
    expect(pressOf(state, 29)).toBe(TargetPress.None)
    // Closed with nothing placed is a state the exe's flow never reaches
    // (the view opens whenever 34 is taken in hand); the press does nothing.
    expect(pressOf(state, HOMING_SKILL)).toBe(TargetPress.None)
  })

  test('the placing pig turns to face the target', { tag: '@nodata' }, () => {
    // exe: 0x493A2E..0x493A47 — the bearing from the pig to the target, into
    // the pig's own yaw. Due +x is a heading of a quarter turn here, forward
    // being (sin h, cos h).
    const state = createTargeting()
    takeInHand(state, HOMING_SKILL)
    const [placer] = field({ x: 0, z: 0 })
    const { facing } = place(state, placer, { x: 3000, y: 0, z: 0 }, [placer], [])
    expect(Math.sin(facing)).toBeCloseTo(1, 2)
    expect(Math.cos(facing)).toBeCloseTo(0, 2)
  })
})

test.describe('the snap — 0x497B40', () => {
  test('a pig strictly within 1024 takes the target, at its own position', { tag: '@nodata' }, () => {
    // exe: 0x497C7E — strictly under 0x400: a pig at exactly the reach is
    // not taken.
    const pigs = field({ x: 1023, z: 0 }, { x: 0, z: 5000 })
    const near = snapTarget({ x: 0, y: 0, z: 0 }, pigs, [])
    expect(near.pig).toBe(pigs[0])
    expect(near.target).toEqual({ x: 1023, y: 0, z: 0 })
    const atReach = snapTarget({ x: -1, y: 0, z: 0 }, pigs, [])
    expect(atReach.pig).toBeNull()
    expect(atReach.target).toEqual({ x: -1, y: 0, z: 0 })
  })

  test('it is measured FLAT: the pig on a cliff above still takes it', { tag: '@nodata' }, () => {
    // exe: 0x497C27..0x497C38 — the pig's height is replaced by the point's
    // before the distance is taken.
    const pigs = field({ x: 600, z: 0 })
    pigs[0].position = { x: 600, y: -9000, z: 0 }
    const snapped = snapTarget({ x: 0, y: 0, z: 0 }, pigs, [])
    expect(snapped.pig).toBe(pigs[0])
    expect(snapped.target.y).toBe(-9000)
  })

  test('the NEAREST wins, and a dead pig counts but a gone one does not', { tag: '@nodata' }, () => {
    // exe: 0x497D27 — every closer pig overwrites the reach; 0x497B93..0x497BA5
    // skip states 8 (removed) and 1, not 6 (dead).
    const pigs = field({ x: 900, z: 0 }, { x: 0, z: 400 }, { x: 100, z: 0 })
    pigs[2].gone = true
    die(pigs[1])
    const snapped = snapTarget({ x: 0, y: 0, z: 0 }, pigs, [])
    expect(snapped.pig).toBe(pigs[1])
  })

  test('the object list is asked only when no pig is taken', { tag: '@nodata' }, () => {
    // exe: 0x497D45 — the second pass, over the vehicles, buildings,
    // breakables and pickups (body types 0x1358..0x135B), runs only with no
    // pig taken, by the same flat nearest rule.
    const things = [
      { x: 0, y: -50, z: 800 },
      { x: 300, y: -20, z: 0 }
    ]
    const nobody = snapTarget({ x: 0, y: 0, z: 0 }, field({ x: 5000, z: 0 }), things)
    expect(nobody.pig).toBeNull()
    expect(nobody.target).toEqual({ x: 300, y: -20, z: 0 })
    // …and a pig further off than the thing still wins.
    const pigs = field({ x: 0, z: -1000 })
    expect(snapTarget({ x: 0, y: 0, z: 0 }, pigs, things).pig).toBe(pigs[0])
  })
})

test.describe('the turn — 0x436B90', () => {
  test('under half a turn short it comes down 0x40, then 0x20, then stops', { tag: '@nodata' }, () => {
    expect(turnToward(1000, 900)).toBe(1000 - 0x40)
    expect(turnToward(1000, 960)).toBe(1000 - 0x20)
    expect(turnToward(1000, 980)).toBe(1000)
  })

  test('…but on the other side it always goes up the whole 0x40, and overshoots', { tag: '@nodata' }, () => {
    // exe: the difference is wrapped to 0..0xFFF and never made absolute
    // (0x436BA8): past 0x800 the step is +0x40 however near the bearing.
    expect(turnToward(1000, 1004)).toBe(1000 + 0x40)
    expect(turnToward(1000, 1500)).toBe(1000 + 0x40)
    // …and wraps through zero.
    expect(turnToward(4090, 10)).toBe((4090 + 0x40) & 0xfff)
  })

  test('the bearing is atan2(dz, dx) and atan2(up, flat), in 4096ths', { tag: '@nodata' }, () => {
    // exe: 0x44E8E0 / 0x44E8A0. +z is a quarter turn of yaw; straight up a
    // quarter turn of pitch (up is a SMALLER y here).
    expect(bearingOf({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 100 })).toEqual({ yaw: 1024, pitch: 0 })
    expect(bearingOf({ x: 0, y: 0, z: 0 }, { x: 100, y: -100, z: 0 })).toEqual({ yaw: 0, pitch: 512 })
  })
})

test.describe('the flight', () => {
  test('twelve frames it is an ordinary shot, falling; on the thirteenth it seeks', { tag: '@nodata' }, () => {
    const [pig] = field({ x: 0, z: 0 })
    const { homing, frame } = rig([pig])
    homing.launch(pig, { x: 0, y: -500, z: 0 }, AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })
    const ys: number[] = []
    for (let i = 0; i < ARMING_FRAMES; i++) {
      frame()
      ys.push(homing.state().missile?.y ?? NaN)
    }
    // exe: 0x436961 — state 0 until the timer is past 12.
    expect(homing.state().missile?.seeking).toBe(false)
    // The rise slows by ten a frame, every frame: gravity (row +0x24).
    const rises = ys.slice(1).map((y, i) => y - ys[i])
    for (let i = 1; i < rises.length; i++) expect(rises[i] - rises[i - 1]).toBeCloseTo(ARMING_GRAVITY, 6)
    // exe: 0x436A2D — then state 5, the timer back to zero.
    frame()
    expect(homing.state().missile).toMatchObject({ seeking: true, timer: 0 })
  })

  test('it steers onto the point and bursts within 512 of it', { tag: '@nodata' }, () => {
    const [pig] = field({ x: 0, z: 0 })
    const { homing, events, frame, blasts } = rig([pig])
    // Fired the wrong way: heading 0 is +z here, the target is along +x.
    const target = { x: 6000, y: -300, z: 0 }
    homing.launch(pig, { x: 0, y: -500, z: 0 }, AIM_45, GAUGE_FULL, target)
    for (let i = 0; i < 400 && homing.live(); i++) frame()
    expect(homing.live()).toBe(false)
    const [blast] = blasts()
    // exe: 0x433182 — effect 0x49; 0x436C80 — under 0x200 on every axis, the
    // position at the frame's start against the target.
    expect(blast.effect).toBe(0x49)
    expect(Math.abs(blast.at.x - target.x)).toBeLessThan(ARRIVE)
    expect(Math.abs(blast.at.y - target.y)).toBeLessThan(ARRIVE)
    expect(Math.abs(blast.at.z - target.z)).toBeLessThan(ARRIVE)
    // …and its destructor's end is told, for the scorch: kind 35 and row +0x0C, 40
    // points of 128 (effects/blast-scorch.md § Kind by kind, 0x435A16).
    expect(events.filter((event) => event.kind === 'detonated')).toEqual([
      { kind: 'detonated', at: blast.at, projectile: 35, damage: 5120 }
    ])
  })

  test('it never turns more than 0x40 a frame on either axis', { tag: '@nodata' }, () => {
    const [pig] = field({ x: 0, z: 0 })
    const { homing, frame } = rig([pig])
    homing.launch(pig, { x: 0, y: -500, z: 0 }, AIM_45, GAUGE_FULL, { x: -6000, y: -2000, z: -6000 })
    for (let i = 0; i <= ARMING_FRAMES; i++) frame()
    let last = homing.state().missile
    for (let i = 0; i < 40 && homing.live(); i++) {
      frame()
      const now = homing.state().missile
      if (!now || !last) break
      const turned = (a: number, b: number): number => Math.min((a - b) & 0xfff, (b - a) & 0xfff)
      expect(turned(now.yaw, last.yaw)).toBeLessThanOrEqual(TURN_FAR)
      expect(turned(now.pitch, last.pitch)).toBeLessThanOrEqual(TURN_FAR)
      last = now
    }
  })

  test('the fuse is 250 frames of SEEKING, and the jitter is drawn once', { tag: '@nodata' }, () => {
    // A point out of reach straight up: it climbs until the fuse runs out.
    // exe: 0x436C66 — `timer > fuse`, the timer zeroed when the seek began.
    for (const [roll, jitter] of [
      [0, 0],
      [0.99, SEEK_JITTER]
    ]) {
      const [pig] = field({ x: 0, z: 0 })
      const { homing, frame, blasts } = rig([pig], { roll })
      homing.launch(pig, { x: 0, y: -500, z: 0 }, AIM_45, GAUGE_FULL, { x: 0, y: -1e7, z: 0 })
      const frames = ARMING_FRAMES + 1 + SEEK_FRAMES + jitter + 1
      for (let i = 0; i < frames - 1; i++) frame()
      expect(homing.live()).toBe(true)
      frame()
      expect(homing.live()).toBe(false)
      expect(blasts()).toHaveLength(1)
    }
  })

  test('touching the ground bursts it, even while it arms', { tag: '@nodata' }, () => {
    // exe: 0x437F37..0x437F45 — row +0x1C's 4 sets state 6 in any state.
    const [pig] = field({ x: 0, z: 0 })
    const { homing, frame, blasts } = rig([pig])
    homing.launch(pig, { x: 0, y: -50, z: 0 }, -AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })
    frame()
    expect(homing.live()).toBe(false)
    expect(blasts()).toHaveLength(1)
    expect(blasts()[0].at.y).toBeCloseTo(0, 6)
  })

  test('into water it goes out without a burst', { tag: '@nodata' }, () => {
    // exe: 0x437CBC — the water arm douses a2 3 and 4 whatever the speed.
    const [pig] = field({ x: 0, z: 0 })
    const { homing, frame, blasts, events } = rig([pig], { wet: true })
    homing.launch(pig, { x: 0, y: -50, z: 0 }, -AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })
    frame()
    expect(events.some((one) => one.kind === 'doused')).toBe(true)
    // exe: weapons/fire/water-one-handler-no-depth.md, 0x437D3B — put out, it
    // sinks rather than going at the water line (unit/missileSink.spec.ts)…
    expect(homing.state().missile).toMatchObject({ sinking: true })
    flyOut(homing, frame, 200)
    // …and is gone with no burst (0x4328C9).
    expect(homing.live()).toBe(false)
    expect(blasts()).toHaveLength(0)
  })

  test('one at a time', { tag: '@nodata' }, () => {
    const [pig] = field({ x: 0, z: 0 })
    const { homing } = rig([pig])
    expect(homing.launch(pig, { x: 0, y: -500, z: 0 }, AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })).toBe(true)
    expect(homing.launch(pig, { x: 0, y: -500, z: 0 }, AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })).toBe(false)
  })

  test('#1583 fired, it leaves from beside the hand, by the ROCKET’s row, and its muzzle effect stands at the barrel’s end', { tag: '@nodata' }, () => {
    // exe: weapons/missiles.md § Where it leaves from — index 28 of the shot
    // routine's byte map 0x47CF68 is 0x0D, whose arm 0x47A076 picks row 1 of
    // 0x4D0EE0, (146, −28, 256) off bone 5, the row 15 and 16 take.
    // exe: weapons/fire/muzzle-in-box.md, 0x47A0BF, 0x47A0DC — the round's point
    // takes a 0 for the row's z; 0x47A128 — the effect's takes the row whole.
    const [pig] = field({ x: 1000, z: 2000 })
    const { homing, events } = rig([pig])
    expect(homing.fire(pig, AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })).toBe(true)
    const up = homing.state().missile
    if (up === null) throw new Error('no missile up')
    // The rig's hand puts the offset straight on the pig's feet; the first
    // frame has not run, so it is where it was born.
    expect({ x: up.x, y: up.y, z: up.z }).toEqual({ x: 1000 + 146, y: pig.position.y - 28, z: 2000 })
    const [flash] = events.flatMap((one) => (one.kind === 'flashed' ? [one.muzzle.at] : []))
    expect(flash).toEqual({ x: 1000 + 146, y: pig.position.y - 28, z: 2000 + 256 })
    // …and a second one while it flies is refused, as a launch is.
    expect(homing.fire(pig, AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })).toBe(false)
  })
})

// ——— What it MEETS: both contact handlers, read to their last `ret`
// (`weapons/missiles.md` § Meeting the ground, a body or a blast). Kind 35 is
// in state 0, the twelve falling frames, or state 5, the seek, whenever it
// touches anything, and both handlers ask only the row's a2 of 4. ———

/** Where it flies from, what it is fired at and where it is going: launched
 * along heading 0 (+z here) and falling that way for twelve frames, then
 * turning onto a point far off along +x. */
const FROM = { x: 0, y: -500, z: 0 }
const TARGET = { x: 30000, y: -500, z: 0 }

interface Sample {
  at: Point
  seeking: boolean
}

/** The flight frame by frame with nothing in its way: entry k is where it is
 * after frame k + 1, and whether it is seeking then. */
const flight = (frames: number, target: Point = TARGET): Sample[] => {
  const [pig] = field({ x: 0, z: 0 })
  const { homing, frame } = rig([pig])
  homing.launch(pig, FROM, AIM_45, GAUGE_FULL, target)
  const samples: Sample[] = []
  for (let k = 0; k < frames; k++) {
    frame()
    const one = homing.state().missile
    if (one === null) throw new Error(`the twin missile ended on frame ${k + 1}`)
    samples.push({ at: { x: one.x, y: one.y, z: one.z }, seeking: one.seeking })
  }
  return samples
}

/** Stand `pig` with its body's centre at `at` (a body with no art has its
 * origin at its feet, lib/game/body.ts). */
const standAt = (pig: Pig, at: Point): void => {
  pig.position = { x: at.x, y: at.y + PIG_UP, z: at.z }
}

/** The firer at the origin and one other pig, far off until a spec stands it
 * somewhere. */
const firerAndOne = (): { pig: Pig; other: Pig; pigs: Pig[] } => {
  const pigs = field({ x: 0, z: 0 }, { x: -9000, z: -9000 })
  return { pig: pigs[0], other: pigs[1], pigs }
}

/** Fly it until it is gone or `limit` frames have passed: how many frames it
 * flew, and whether it was seeking on its last frame alive. */
const flyOut = (
  homing: ReturnType<typeof createHoming>,
  frame: () => void,
  limit: number
): { frames: number; seeking: boolean } => {
  let frames = 0
  let seeking = false
  while (homing.live() && frames < limit) {
    const one = homing.state().missile
    seeking = one !== null && one.seeking
    frame()
    frames++
  }
  return { frames, seeking }
}

/** Which frame of the twin flight is the first one seeking. */
const FIRST_SEEK = ARMING_FRAMES + 1

test('the twin flight: falling along +z for twelve frames, then seeking', { tag: '@nodata' }, () => {
  const samples = flight(30)
  // exe: weapons/missiles.md, 0x436961 / 0x436A2D — state 0 until the timer
  // is past 12, state 5 from the next frame.
  expect(samples.slice(0, ARMING_FRAMES).every((one) => !one.seeking)).toBe(true)
  expect(samples[FIRST_SEEK - 1].seeking).toBe(true)
  // Far from every other point the specs below stand something on.
  expect(samples[4].at.z).toBeGreaterThan(1000)
})

for (const [state, frame] of [
  ['falling', 5],
  ['seeking', 40]
] as const) {
  test(`R1 ${state}, it bursts on the pig it touches, and the touch itself hurts nothing`, { tag: '@nodata' }, () => {
    const on = flight(frame)[frame - 1]
    expect(on.seeking).toBe(state === 'seeking')
    const { pig, other, pigs } = firerAndOne()
    standAt(other, on.at)
    const { homing, frame: step, blasts, events } = rig(pigs)
    homing.launch(pig, FROM, AIM_45, GAUGE_FULL, TARGET)
    const flown = flyOut(homing, step, 60)
    // exe: weapons/missiles.md, 0x4382D6 → 0x438462 → 0x438481 — a pig is
    // type 0x1357, and a2 4 sets state 6 in either state.
    expect(homing.live()).toBe(false)
    expect(flown.frames).toBe(frame)
    expect(flown.seeking).toBe(state === 'seeking')
    expect(blasts()).toHaveLength(1)
    const [blast] = blasts()
    // exe: 0x43614C → 0x433182 — the destructor's burst, effect 0x49, where
    // it met the pig: the missile's box of 64 (0x43225C, its corner radius
    // 0x4056E2) on the pig's (lib/game/bodyTouch.ts `pigBox`).
    expect(blast.effect).toBe(HOMING_EFFECT_ID)
    const CORNER = colliderRadius(HOMING_KIND)
    expect(Math.abs(blast.at.x - on.at.x)).toBeLessThanOrEqual(PIG_SIDE + CORNER)
    expect(Math.abs(blast.at.y - on.at.y)).toBeLessThanOrEqual(PIG_UP + CORNER)
    expect(Math.abs(blast.at.z - on.at.z)).toBeLessThanOrEqual(PIG_SIDE + CORNER)
    // exe: 0x478735..0x478756 — `Pig::HitByProjectile` turns kind 0x23 away,
    // so the touch gives nothing: all the pig takes is the blast's, inside
    // its core the whole forty, 5120 / 128 (0x433182, row 35 +0x0C).
    const took = events.flatMap((one) => (one.kind === 'damaged' && one.pig === other.id ? [one.amount] : []))
    expect(took).toEqual([HOMING_DAMAGE / 128])
  })

  test(`R1 ${state}, a box — a building, a vehicle, a prop — bursts it`, { tag: '@nodata' }, () => {
    const on = flight(frame)[frame - 1]
    // A wall across the flight just short of where it is on that frame: a
    // plane of z while it falls along +z, of x once it turns onto +x.
    const wall = state === 'falling' ? on.at.z - 100 : on.at.x - 100
    const beyond = [wall, wall + 6000] as const
    const any = [-9000, 9000] as const
    const inWall = block(1, state === 'falling' ? { x: any, y: any, z: beyond } : { x: beyond, y: any, z: any })
    const [pig] = field({ x: 0, z: 0 })
    const { homing, frame: step, blasts } = rig([pig], {
      obstacles: fieldOf(inWall)
    })
    homing.launch(pig, FROM, AIM_45, GAUGE_FULL, TARGET)
    const flown = flyOut(homing, step, 60)
    // exe: 0x4382EB → 0x438330 → 0x438462 → 0x438481 — any body that is not a
    // pig, a projectile or an effect, in either state.
    expect(homing.live()).toBe(false)
    expect(flown.frames).toBe(frame)
    expect(flown.seeking).toBe(state === 'seeking')
    expect(blasts()).toHaveLength(1)
    expect(blasts()[0].effect).toBe(HOMING_EFFECT_ID)
  })

  test(`R1 ${state}, a crate bursts it, and the crate is told it was touched`, { tag: '@nodata' }, () => {
    const on = flight(frame)[frame - 1]
    const CRATE = 7
    // Its middle is 80 over the missile's line on that frame, its own half 64:
    // the missile's box of 64 (0x43225C) reaches it and its centre does not.
    const { contact, told: touched } = cratesOf([
      crateIn(CRATE, {
        x: [on.at.x - 32, on.at.x + 32],
        y: [on.at.y - 144, on.at.y - 16],
        z: [on.at.z - 32, on.at.z + 32]
      })
    ])
    const [pig] = field({ x: 0, z: 0 })
    const { homing, frame: step, blasts } = rig([pig], { crates: contact })
    homing.launch(pig, FROM, AIM_45, GAUGE_FULL, TARGET)
    const flown = flyOut(homing, step, 60)
    // exe: 0x4382EB → 0x438462 → 0x438481 for the missile (a crate is type
    // 0x135B); the pickup class's own slot 0x4664F0 for the crate, which
    // drops if it is still under its canopy (0x4665B1..0x46664E).
    expect(homing.live()).toBe(false)
    expect(flown.frames).toBe(frame)
    expect(flown.seeking).toBe(state === 'seeking')
    expect(blasts()).toHaveLength(1)
    expect(touched).toEqual([CRATE])
  })
}

test('R1 seeking, the ground bursts it as well', { tag: '@nodata' }, () => {
  // A point under the ground: the seek dives at it.
  const [pig] = field({ x: 0, z: 0 })
  const { homing, frame, blasts } = rig([pig])
  homing.launch(pig, FROM, AIM_45, GAUGE_FULL, { x: 3000, y: 3000, z: 3000 })
  const flown = flyOut(homing, frame, 200)
  // exe: weapons/missiles.md, 0x437F37..0x437F45 — a2 4 sets state 6 on
  // the landscape, with no state test.
  expect(homing.live()).toBe(false)
  expect(flown.seeking).toBe(true)
  expect(blasts()).toHaveLength(1)
  expect(blasts()[0].at.y).toBeCloseTo(0, 6)
})

test('R2 seeking, into water it goes out without a burst', { tag: '@nodata' }, () => {
  const [pig] = field({ x: 0, z: 0 })
  const { homing, frame, blasts, events } = rig([pig], { wet: true })
  homing.launch(pig, FROM, AIM_45, GAUGE_FULL, { x: 3000, y: 3000, z: 3000 })
  const flown = flyOut(homing, frame, 200)
  // exe: weapons/missiles.md, 0x437CC2 — a2 4 is doused whatever the speed
  // and the state: no burst.
  expect(homing.live()).toBe(false)
  expect(flown.seeking).toBe(true)
  expect(blasts()).toHaveLength(0)
  expect(events.some((one) => one.kind === 'doused')).toBe(true)
  // exe: 0x437CF3 — FT_WATER, and no other sound of the contact (#1252).
  expect(waterSounds(events)).toEqual(['FT_WATER'])
})

test('R3 its firer is no body to it for exactly the ten-frame launch hold', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x47AFED — the fire arm writes 0x0A to the
  // firer's hold and takes its body out of the world (0x47AFF6..0x47AFFC).
  expect(LAUNCH_HOLD).toBe(10)
  const samples = flight(LAUNCH_HOLD + 1)
  const last = samples[LAUNCH_HOLD - 1]
  const after = samples[LAUNCH_HOLD]

  // On the hold's last frame it flies through its firer…
  {
    const { pig, pigs } = firerAndOne()
    const { homing, frame, blasts } = rig(pigs)
    homing.launch(pig, FROM, AIM_45, GAUGE_FULL, TARGET)
    standAt(pig, last.at)
    for (let k = 0; k < LAUNCH_HOLD; k++) frame()
    expect(homing.live()).toBe(true)
    expect(blasts()).toEqual([])
  }
  // …which any other pig there would have burst it on…
  {
    const { pig, other, pigs } = firerAndOne()
    standAt(other, last.at)
    const { homing, frame, blasts } = rig(pigs)
    homing.launch(pig, FROM, AIM_45, GAUGE_FULL, TARGET)
    expect(flyOut(homing, frame, 60).frames).toBe(LAUNCH_HOLD)
    expect(blasts()).toHaveLength(1)
  }
  // …and on the frame after it, its firer is a pig like any other.
  {
    const { pig, pigs } = firerAndOne()
    const { homing, frame, blasts } = rig(pigs)
    homing.launch(pig, FROM, AIM_45, GAUGE_FULL, TARGET)
    standAt(pig, after.at)
    expect(flyOut(homing, frame, 60).frames).toBe(LAUNCH_HOLD + 1)
    expect(blasts()).toHaveLength(1)
  }
})
