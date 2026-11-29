// PHASE 002 (domain) — 34 HOMING MISSILE: the target and the flight. Pure.
//
// Read whole in `weapons/targeting.md` and `weapons/missiles.md` (the disasm
// repo): the weapon-in-hand handler 0x493BB0, the placement press
// 0x4938C0..0x493A89, the snap 0x497B40, kind 35's row at 0x4C25A8, the
// arming arm 0x436961 / 0x436A2D and the seeking state 0x436ADD. Every number
// asserted here says where it was read; the frame-by-frame ones are the exe's
// per-frame arithmetic, stepped once per `FRAME_SECONDS` (lib/game/jetpack.ts
// says why that clock).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { HOMING_EFFECT_ID } from '../src/lib/game/blast'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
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
import type { Point } from '../src/lib/game/pose'
import { terrain } from './fixture'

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

/** A homing missile over ground at height 0 (or water), recording what it
 * says. `roll` is the battle's stream, pinned. */
const rig = (pigs: Pig[], { roll = 0, wet = false } = {}) => {
  const events: BattleEvent[] = []
  const homing = createHoming(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: wet ? terrain(() => 0, () => ({ type: TILE_WATER | 4 })) : terrain(() => 0),
      mines: { tread: () => false },
      random: () => roll
    },
    (event) => events.push(event)
  )
  /** One exe frame. */
  const frame = (): void => homing.update(FRAME_SECONDS)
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
    pigs[1].health = 0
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
    const { homing, frame, blasts } = rig([pig])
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
    expect(homing.live()).toBe(false)
    expect(blasts()).toHaveLength(0)
    expect(events.some((one) => one.kind === 'doused')).toBe(true)
  })

  test('one at a time', { tag: '@nodata' }, () => {
    const [pig] = field({ x: 0, z: 0 })
    const { homing } = rig([pig])
    expect(homing.launch(pig, { x: 0, y: -500, z: 0 }, AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })).toBe(true)
    expect(homing.launch(pig, { x: 0, y: -500, z: 0 }, AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })).toBe(false)
  })
})
