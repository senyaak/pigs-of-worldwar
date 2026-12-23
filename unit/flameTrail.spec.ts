// PHASE 002 (domain) — the flame throwers' trail, effect 0x1B: a line of five
// type-0x1A puffs ahead of the flame along the way it was sent, every frame,
// at most sixty up, and one frame in three two falling type-0x1B drops on a
// slot of the array. Pure, no Electron.
//
// Read in the disasm repo: `weapons/fire/flame-trail.md` (Init 0x488E77, the
// update's arm 0x48B19D, the setters 0x486FA2 and 0x486FB5) and its script
// `weapons/fire/flame-trail.py`.

import { test, expect } from '@playwright/test'

import {
  DROP_1B,
  PUFF_1A,
  TRAIL_1B,
  advanceFlameTrail,
  flameDirection,
  hangFlameTrail
} from '../src/lib/game/flameTrail'
import type { FlameTrail } from '../src/lib/game/flameTrail'
import { moteSize } from '../src/lib/game/motes'
import type { Mote } from '../src/lib/game/motes'
import { liveCount } from '../src/lib/game/particleSlots'
import { TrailId } from '../src/lib/game/trail'
import type { Random } from '../src/lib/game/random'

/** A draw that shakes nothing (`1024·0.5·10 >> 9 − 10` is 0, 0x48A6D6) and
 * lays no drops (`floor(0.5·3)` is 1, not 0: 0x48B24B). */
const STILL = (): number => 0.5

/** These draws first, in order, then STILL's. */
const drawing = (first: number[]): Random => {
  const queue = [...first]
  return () => queue.shift() ?? 0.5
}

/** The arm's rolls after its line's five setters have taken theirs (0x487005). */
const afterLine = (first: number[]): Random => drawing([...Array<number>(5).fill(0.5), ...first])

const ORIGIN = { x: 0, y: 0, z: 0 }
/** A flame sent level along +x: the direction (128, 0, 0). */
const ALONG_X = { x: 128, y: 0, z: 0 }
/** A flame's own speed, 149 a frame (`weapons/fire/blast-push-projectile.md`). */
const FLAME = { x: 149, y: 0, z: 0 }

const where = (motes: Mote[]): number[][] => motes.map((one) => [one.x, one.y, one.z])

test('R2 the two particle types are the setter arms 0x486FA2 and 0x486FB5', { tag: '@nodata' }, () => {
  // exe: weapons/fire/flame-trail.md § The two particle types — type 0x1A:
  // size 0, growth 3, age step 9, jitter 10, no gravity, grey 0x4210,
  // brightness 0x16; type 0x1B: size 1, growth −1, age step 10, jitter 10,
  // gravity 5, grey 0x4210, brightness 0x20.
  expect(PUFF_1A).toEqual({ type: 0x1a, size: 0, growth: 3, ageStep: 9, jitter: 10, gravity: 0, colour: [16, 16, 16], brightness: 0x16 })
  expect(DROP_1B).toEqual({ type: 0x1b, size: 1, growth: -1, ageStep: 10, jitter: 10, gravity: 5, colour: [16, 16, 16], brightness: 0x20 })
  // exe: the draw's size `(a1·10 + a2·age/10)`, toward zero (0x489CCB..
  // 0x489D16): a puff SWELLS from a point over its eleven frames (ages 9..99),
  // a drop SHRINKS over its nine (ages 10..90).
  const sizes = (kind: typeof PUFF_1A, ages: number[]): number[] =>
    ages.map((age) => moteSize({ x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, age, kind }))
  expect(sizes(PUFF_1A, [9, 18, 27, 36, 45, 54, 63, 72, 81, 90, 99])).toEqual([2, 5, 8, 10, 13, 16, 18, 21, 24, 27, 29])
  expect(sizes(DROP_1B, [10, 20, 30, 40, 50, 60, 70, 80, 90])).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1])
})

test('R2 effect 0x1B\'s numbers: a line of five, a direction of 128, sixty at most, two drops one update in three', { tag: '@nodata' }, () => {
  // exe: weapons/fire/flame-trail.md — the id 0x1B (the maps `[0x489680 +
  // 0x1A]` and `[0x48BF90 + 0x19]`); n = 5 (0x488E77, `cmp edi, 5` at
  // 0x48B245); × 128 (0x487780..0x48789A); the count table's 0x3C
  // (0x487DE3); `rand() % 3` (0x48B24B); 0x48A8B0's first argument 2
  // (0x48B2EC); 1/512 (0x4BD3F8).
  expect(TrailId.Flame).toBe(0x1b)
  expect(TRAIL_1B).toEqual({ id: TrailId.Flame, puff: PUFF_1A, drop: DROP_1B, line: 5, reach: 128, cap: 60, dropOdds: 3, drops: 2, dropSlowing: 512 })
})

test('R2 the direction is the way the flame was sent, 128 long, each word truncated', { tag: '@nodata' }, () => {
  // exe: weapons/fire/flame-trail.md § The maker — `(cos y·cos p, sin p,
  // sin y·cos p)` × 128 off the flame's pitch and yaw, the way 0x4A9100 sends
  // it; up positive.
  expect(flameDirection(FLAME)).toEqual(ALONG_X)
  expect(flameDirection({ x: 0, y: 0, z: -150 })).toEqual({ x: 0, y: 0, z: -128 })
  // Rising at 45°, 100 across and 100 up: 128·√½ is 90.5, truncated.
  expect(flameDirection({ x: 100, y: -100, z: 0 })).toEqual({ x: 90, y: 90, z: 0 })
  expect(flameDirection({ x: -100, y: 0, z: -100 })).toEqual({ x: -90, y: 0, z: -90 })
})

test('R2 Init lays five type-0x1A puffs from the flame forward, at trunc(k·D/5)', { tag: '@nodata' }, () => {
  const trail = hangFlameTrail({ x: 1000, y: -40, z: 7 }, ALONG_X, STILL)
  // exe: weapons/fire/flame-trail.md § Init — 0x488E97..0x488F33, for D =
  // (128, 0, 0) at 0, 25, 51, 76 and 102 along (the script); none moving.
  expect(where(trail.slots)).toEqual([
    [1000, -40, 7],
    [1025, -40, 7],
    [1051, -40, 7],
    [1076, -40, 7],
    [1102, -40, 7]
  ])
  expect(trail.slots.every((one) => one.kind === PUFF_1A && one.age === 0 && one.dx === 0 && one.dy === 0 && one.dz === 0)).toBe(true)
  // The division is toward zero (`imul 0x66666667`, `sar`, the sign bit
  // added): backwards, −25 rather than −26.
  expect(where(hangFlameTrail(ORIGIN, { x: -128, y: 0, z: 0 }, STILL).slots).map((one) => one[0])).toEqual([0, -25, -51, -76, -102])
  // Up in the exe is down our y.
  expect(where(hangFlameTrail(ORIGIN, { x: 90, y: 90, z: 0 }, STILL).slots)).toEqual([
    [0, 0, 0],
    [18, -18, 0],
    [36, -36, 0],
    [54, -54, 0],
    [72, -72, 0]
  ])
})

test('#807: the setter of a line\'s puff rolls once, and a drop\'s not at all', { tag: '@nodata' }, () => {
  // exe: 0x487005..0x487011, on the way out of type 0x1A's arm 0x486FA2 — `rand() % 10
  // − 5`; type 0x1B's arm 0x486FB5 does not pass there.
  let taken = 0
  const counting = (value: number) => (): number => (taken++, value)
  const trail = hangFlameTrail(ORIGIN, ALONG_X, counting(0.5))
  expect(taken).toBe(5)
  // Five more, `rand() % 3`, and three jitters for each of the ten.
  taken = 0
  advanceFlameTrail(trail, FLAME, FLAME, counting(0.5))
  expect(taken).toBe(5 + 1 + 30)
  // Laying drops: the slot's roll and the two drops' jitters besides.
  taken = 0
  advanceFlameTrail(trail, FLAME, FLAME, counting(0))
  expect(taken).toBe(5 + 2 + 3 * 17)
})

test('R2 every update lays the same line from where the flame is now, along the direction fixed at birth', { tag: '@nodata' }, () => {
  const trail = hangFlameTrail(ORIGIN, ALONG_X, STILL)
  // A frame that moved it sideways: the line still points down +x, because
  // the arm reads the kept words `[+0xB8..+0xBC]`, not the way it came
  // (0x48B1AC..0x48B20B; the last position `[+0xB0..]` is not read).
  advanceFlameTrail(trail, { x: 149, y: 0, z: 300 }, FLAME, STILL)
  expect(where(trail.slots.slice(5))).toEqual([
    [149, 0, 300],
    [174, 0, 300],
    [200, 0, 300],
    [225, 0, 300],
    [251, 0, 300]
  ])
  // exe: the arm before the pass (0x48A68F, 0x48A6AB): laid, then aged 9 the
  // same update, as Init's are.
  expect(trail.slots.map((one) => one.age)).toEqual(Array(10).fill(9))
  expect(liveCount(trail.slots)).toBe(10)
})

test('R2 sixty at most: the eleventh update fills it, the twelfth lays none, the thirteenth reuses the first dead slots', { tag: '@nodata' }, () => {
  // exe: weapons/fire/flame-trail.md § How long it lays — the count against
  // the 60 tested before the five (0x48B19D); type 0x1A retired at age 100
  // (0x48A77B..0x48A791), so Init's and the first update's ten go together on
  // the twelfth; a spawn takes the first dead slot (0x48A890).
  const trail = hangFlameTrail(ORIGIN, ALONG_X, STILL)
  const at = (u: number): { x: number; y: number; z: number } => ({ x: u * 149, y: 0, z: 0 })
  for (let u = 1; u <= 10; u++) advanceFlameTrail(trail, at(u), FLAME, STILL)
  expect(liveCount(trail.slots)).toBe(55)
  advanceFlameTrail(trail, at(11), FLAME, STILL)
  expect([liveCount(trail.slots), trail.slots.length]).toEqual([60, 60])
  // Init's puffs are still drawn at age 99: eleven frames.
  expect(trail.slots[0].age).toBe(99)
  advanceFlameTrail(trail, at(12), FLAME, STILL)
  expect(liveCount(trail.slots)).toBe(50)
  expect(trail.slots.some((one) => one.x >= at(12).x)).toBe(false)
  advanceFlameTrail(trail, at(13), FLAME, STILL)
  expect(liveCount(trail.slots)).toBe(50)
  expect(where(trail.slots.slice(0, 5)).map((one) => one[0])).toEqual([1937, 1962, 1988, 2013, 2039])
  // The first update's five stay dead, and the second's die in this pass.
  expect(trail.slots.slice(5, 15).every((one) => one.age >= 100)).toBe(true)
})

test('R2 each spawn is refused by itself at sixty, so a line can come short', { tag: '@nodata' }, () => {
  // exe: 0x48A91C..0x48A923 — the spawn's own test against the 60.
  const trail = hangFlameTrail(ORIGIN, ALONG_X, STILL)
  for (let n = 0; n < 52; n++) trail.slots.push({ x: -1, y: 0, z: 0, dx: 0, dy: 0, dz: 0, age: 0, kind: PUFF_1A })
  expect(liveCount(trail.slots)).toBe(57)
  advanceFlameTrail(trail, { x: 1000, y: 0, z: 0 }, FLAME, STILL)
  expect(where(trail.slots.slice(57))).toEqual([
    [1000, 0, 0],
    [1025, 0, 0],
    [1051, 0, 0]
  ])
  expect(liveCount(trail.slots)).toBe(60)
})

test('R2 one update in three lays two drops on slot rand() % count, and they fall', { tag: '@nodata' }, () => {
  const trail = hangFlameTrail(ORIGIN, ALONG_X, STILL)
  // exe: weapons/fire/flame-trail.md § Update, part 2 — `rand() % 3` zero
  // (0x48B24B), then `rand() % [+0x54]` (0x48B25B), the count after the
  // five: 10, so 0.75 picks slot 7 — the update's third puff, 51 ahead.
  advanceFlameTrail(trail, FLAME, FLAME, afterLine([0, 0.75]))
  expect(trail.slots).toHaveLength(12)
  // Two type 0x1B at its point; a flame's 149 a frame / 512 truncates to 0
  // (0x48B29D); gravity 5 off the exe's up-positive y in the pass
  // (0x48A73E..0x48A747), 5 down ours.
  expect(trail.slots.slice(10).map((one) => [one.kind.type, one.x, one.y, one.z, one.dx, one.dy, one.dz, one.age])).toEqual([
    [0x1b, 200, 5, 0, 0, 5, 0, 10],
    [0x1b, 200, 5, 0, 0, 5, 0, 10]
  ])
  // Faster and faster: 5, 15, 30 below by the third frame.
  advanceFlameTrail(trail, null, null, STILL)
  advanceFlameTrail(trail, null, null, STILL)
  expect(trail.slots[10].y).toBe(30)
  // …and the other two in three lay none.
  const none = hangFlameTrail(ORIGIN, ALONG_X, STILL)
  advanceFlameTrail(none, FLAME, FLAME, afterLine([0.34]))
  expect(none.slots.map((one) => one.kind.type)).toEqual(Array(10).fill(0x1a))
})

test('R2 the slot picked may be a dead one: the drops stand where it died', { tag: '@nodata' }, () => {
  // exe: weapons/fire/flame-trail.md § Update, part 2 — the slots ever used
  // are a prefix at least as long as the count, and slot i is a live puff or
  // a dead one at the place it died (0x48B2DD, 0x48B2E2).
  const dead = (x: number): Mote => ({ x, y: -40, z: 9, dx: 0, dy: 0, dz: 0, age: 100, kind: PUFF_1A })
  const live = (x: number): Mote => ({ x, y: 0, z: 0, dx: 0, dy: 0, dz: 0, age: 50, kind: PUFF_1A })
  const trail: FlameTrail = {
    effect: TRAIL_1B,
    direction: ALONG_X,
    slots: [dead(-100), dead(-200), dead(-300), dead(-400), dead(-500), dead(-600), dead(-700), dead(-800), live(1), live(2)]
  }
  // The five fill slots 0..4; 5, 6, 7 stay dead; the count is 7, and 0.9
  // picks slot 6, dead at −700.
  advanceFlameTrail(trail, { x: 5000, y: 0, z: 0 }, FLAME, afterLine([0, 0.9]))
  expect(liveCount(trail.slots)).toBe(9)
  expect(trail.slots.slice(5, 7).map((one) => [one.kind.type, one.x, one.y, one.z])).toEqual([
    [0x1b, -700, -35, 9],
    [0x1b, -700, -35, 9]
  ])
})

test('R2 a drop moves at the flame\'s velocity over 512, truncated', { tag: '@nodata' }, () => {
  // exe: 0x48B269..0x48B29D — the flame's body velocity, each axis × 1/512,
  // `ftol`: toward zero. 1100 → 2, −600 → −1; 1200 up a frame → 2 up.
  const trail = hangFlameTrail(ORIGIN, ALONG_X, STILL)
  advanceFlameTrail(trail, FLAME, { x: 1100, y: -1200, z: -600 }, afterLine([0, 0]))
  const drop = trail.slots[10]
  expect([drop.kind.type, drop.dx, drop.dz]).toEqual([0x1b, 2, -1])
  // 2 up, then the pass's gravity 5 down.
  expect(drop.dy).toBe(3)
  expect([drop.x, drop.y, drop.z]).toEqual([2, 3, -1])
})

test('R2 once the flame is gone it lays nothing more, and what is up fades within eleven frames', { tag: '@nodata' }, () => {
  // exe: weapons/fire/flame-trail.md § How long it lays — the effect parks
  // (0x48A607), a parked effect runs no arm (0x48A9A4) but its particles age,
  // and it finishes when the last is retired (0x48A796).
  const trail = hangFlameTrail(ORIGIN, ALONG_X, STILL)
  advanceFlameTrail(trail, FLAME, FLAME, STILL)
  for (let n = 0; n < 10; n++) advanceFlameTrail(trail, null, null, drawing([0]))
  expect(liveCount(trail.slots)).toBe(10)
  expect(trail.slots.every((one) => one.kind === PUFF_1A)).toBe(true)
  advanceFlameTrail(trail, null, null, STILL)
  expect(liveCount(trail.slots)).toBe(0)
})
