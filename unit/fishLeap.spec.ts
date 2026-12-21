// PHASE 002 (domain) — #728: a fish's frame and its leap points. Pure.
//
// `objects/animals.md` § The fish and § The leap points (the disasm repo): the
// animals' update 0x438920 for species 0, 0x438C88..0x4390CB. The exe's
// `rand()` is scripted, so each assertion says which draw it is.
// lib/game/fishLeap.ts.

import { test, expect } from '@playwright/test'

import type { Rand } from '../src/lib/game/ambientAirship'
import { KIND, makeAnimal } from '../src/lib/game/animals'
import type { Animal } from '../src/lib/game/animals'
import { flyFish, stepFish } from '../src/lib/game/fishLeap'
import type { FishWorld, LeapPoint } from '../src/lib/game/fishLeap'
import { FISH_SPLASH_EFFECT, LANDING_DUST_EFFECT } from '../src/lib/game/effects'

/** `rand()` answering `draws` in turn, and failing the spec past the end. */
const scripted = (...draws: number[]): Rand => {
  let at = 0
  return () => {
    if (at >= draws.length) throw new Error(`rand drawn a ${at + 1}th time`)
    return draws[at++]
  }
}

const WATER = -160

const pond = (leaping: boolean, points: LeapPoint[], landed: FishWorld['landed'] = () => undefined): FishWorld => ({
  points,
  ground: () => WATER,
  leaping,
  landed
})

const fish = (): Animal => makeAnimal(0, KIND.FISH, { x: 0, y: WATER, z: 0 }, 0, scripted())

const threePoints = (): LeapPoint[] => [
  { x: 100, z: 200, busy: false },
  { x: 300, z: 400, busy: false },
  { x: 500, z: 600, busy: false }
]

test('#728 R5: one frame in 128, and only in a mode that lets it, a fish leaps', { tag: '@nodata' }, () => {
  const one = fish()
  // exe: objects/animals.md, 0x438C96..0x438C9D — rand & 0x7F not 0: nothing
  // more is drawn.
  stepFish(one, pond(true, threePoints()), scripted(1))
  expect(one.aloft).toBe(false)
  // exe: 0x438CA3..0x438CD9 — the roll first, then the mode: out of the
  // fish's modes nothing more is drawn.
  stepFish(one, pond(false, threePoints()), scripted(0x80))
  expect(one.aloft).toBe(false)
})

test('#728 R5: the leap — a point, 16 over the water, straight up at 64..95, tumbling', { tag: '@nodata' }, () => {
  const one = fish()
  const points = threePoints()
  // exe: 0x438CDF — rand % count: 4 % 3 = 1; 0x438DC4 — the ground + 0x10;
  // 0x438DF7..0x438E05 — thrown at 0x40 + (rand & 0x1F) = 0x5F at 0x400,
  // straight up; 0x438E0A — a yaw rand & 0xFFF.
  stepFish(one, pond(true, points), scripted(0, 4, 0x1f, 0x123))
  expect(one.aloft).toBe(true)
  expect(one.drawn).toBe(true)
  expect({ x: one.x, y: one.y, z: one.z }).toEqual({ x: 300, y: WATER - 16, z: 400 })
  expect(one.velocity).toEqual({ x: 0, y: -0x5f, z: 0 })
  expect(points[1].busy).toBe(true)
  // exe: 0x438E28..0x438E38 — the tumble 0, its rate 0x20, slot +0x4C (−yaw, 0, 0).
  expect(one.bank).toBe(0x20)
  expect(one.turn).toEqual({ order: 'yxz', y: (-0x123) & 0xfff, x: 0, z: 0 })
})

test('#728 R5: a busy point is traded for the next, the last for the one before', { tag: '@nodata' }, () => {
  // exe: 0x438CF8..0x438D13 — busy → +1, or −1 for the last; not tested again.
  const points = threePoints()
  points[0].busy = true
  const one = fish()
  stepFish(one, pond(true, points), scripted(0, 0, 0, 0))
  expect(one.point).toBe(1)
  const last = threePoints()
  last[2].busy = true
  last[1].busy = true
  const other = fish()
  stepFish(other, pond(true, last), scripted(0, 2, 0, 0))
  expect(other.point).toBe(1)
})

test('#728 R5: it rises and falls under plain gravity, tumbles 0x20 a frame, and lands with its splash', { tag: '@nodata' }, () => {
  const one = fish()
  const points = threePoints()
  const landings: { x: number; y: number; z: number }[] = []
  const world = pond(true, points, (at) => landings.push(at))
  stepFish(one, world, scripted(0, 0, 0, 0))
  let frames = 0
  let peak = 0
  while (one.aloft && frames < 100) {
    // The physics first, then the update (damage/dying-body.md § The physics
    // moves an awake body: 0x4A8945 before 0x4A895A).
    flyFish(one)
    stepFish(one, world, scripted())
    peak = Math.max(peak, WATER - one.y)
    frames++
    if (one.aloft) expect(one.turn).toEqual({ order: 'yxz', y: 0, x: (0x20 * frames) & 0xfff, z: (0x20 * frames) & 0xfff })
  }
  // exe: objects/animals.md § The fish — the slowest throw, 64 a frame, under
  // the physics' drag and gravity (movement/physics.md) peaks a little over 200
  // (#728 R5: some 200..450 over the water).
  expect(frames).toBeLessThan(100)
  expect(peak).toBeGreaterThan(200)
  expect(peak).toBeLessThan(450)
  // exe: 0x438F6B..0x438F8F — under the ground: stilled, hidden, in the water;
  // 0x43900B..0x439058 — FT_WATER and effect 0x1F at its point; 0x43905D — the
  // point freed.
  expect(one.drawn).toBe(false)
  expect(one.bank).toBe(0)
  expect(landings).toHaveLength(1)
  expect(landings[0].y).toBeGreaterThan(WATER)
  expect(points[0].busy).toBe(false)
})

test('#728 R5: the splash is effect 0x1F, the landing dust\'s row 5 under its own id', { tag: '@nodata' }, () => {
  // exe: effects/parameters.md — Init's slot map bytes for 0x1E and 0x1F
  // (0x48969D, 0x48969E) are both 0x1A, the arm table 0x489574's entry 26,
  // 0x489106: `push 5` and the row's setter.
  expect(FISH_SPLASH_EFFECT.id).toBe(0x1f)
  expect(FISH_SPLASH_EFFECT.kind).toBe(5)
  expect(FISH_SPLASH_EFFECT.rings).toEqual(LANDING_DUST_EFFECT.rings)
})
