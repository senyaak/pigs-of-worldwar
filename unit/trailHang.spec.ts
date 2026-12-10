// PHASE 002 (domain) — a trail on its carrier: the frame it is made, and
// where it stands — at the projectile, or 200 behind a missile along its
// flight, the first position 200 below on a fresh slot's stale rotate byte.
// Pure, no Electron.
//
// Read in `weapons/fire/rocket-trail.md` § Where 0x4367AD hangs its 0x14 and
// `weapons/fire/constructor-other-switch.md` (the disasm repo).

import { test, expect } from '@playwright/test'

import { TRAIL_BIRTH_AGE, beginCarrier, carrierMotes, carrierSpent, hangPoint, stepCarrier } from '../src/lib/game/trailHang'
import type { TrailCarrier } from '../src/lib/game/trailHang'
import { TrailId } from '../src/lib/game/trail'
import { trailOf } from '../src/lib/game/trailMap'
import type { TrailHang } from '../src/lib/game/trailMap'
import type { Point } from '../src/lib/game/pose'
import { fromExeY } from '../src/lib/game/terrain'
import { ARMING_FRAMES, HOMING_KIND } from '../src/lib/game/homing'

/** A draw that shakes nothing (0x48A6D6). */
const STILL = (): number => 0.5

const hangOf = (kind: number): TrailHang => {
  const hang = trailOf(kind)
  if (hang === null) throw new Error(`kind ${kind} lays no trail`)
  return hang
}

const motesOf = (carrier: TrailCarrier): number[][] => carrierMotes(carrier).map((one) => [one.x, one.y, one.z])

const close = (got: number[][], want: number[][]): void => {
  expect(got).toHaveLength(want.length)
  got.forEach((one, i) => one.forEach((v, axis) => expect(v).toBeCloseTo(want[i][axis], 9)))
}

test('R2 a trail of the update map is made on the carrier\'s second counted frame', { tag: '@nodata' }, () => {
  // exe: constructor-other-switch.md — the age `[proj+0xA4]` counted at
  // 0x43673E, the dispatch taken the update it reaches 2 (0x43674D).
  expect(TRAIL_BIRTH_AGE).toBe(2)
  const carrier = beginCarrier(hangOf(10), 0)
  stepCarrier(carrier, { x: 0, y: 0, z: 0 }, STILL)
  expect(carrier.trail).toBeNull()
  stepCarrier(carrier, { x: 500, y: 0, z: 0 }, STILL)
  // exe: 0x488CCC — Init's one particle where it is made, at the bazooka's
  // rocket itself (0x43676D, offset zero).
  expect(motesOf(carrier)).toEqual([[500, 0, 0]])
  stepCarrier(carrier, { x: 1000, y: 0, z: 0 }, STILL)
  expect(motesOf(carrier)).toEqual([
    [500, 0, 0],
    [750, 0, 0],
    [1000, 0, 0]
  ])
})

test('R2 a carrier that arms counts no age until its arming frames are done', { tag: '@nodata' }, () => {
  // exe: weapons/fire/past-its-life.md — the age is counted only in states 2,
  // 4 and 5 (0x436727..0x436738), so a shot that arms in state 0 starts its
  // age when it leaves it. The homing missile seeks after its twelve
  // (lib/game/homing.ts `ARMING_FRAMES`): its trail is made on its second
  // frame of seeking (`weapons/fire/rocket-trail.md` § What the player sees).
  const carrier = beginCarrier(hangOf(HOMING_KIND), ARMING_FRAMES)
  for (let frame = 1; frame <= ARMING_FRAMES + 1; frame++) {
    stepCarrier(carrier, { x: frame * 100, y: 0, z: 0 }, STILL)
    expect([frame, carrier.trail]).toEqual([frame, null])
  }
  stepCarrier(carrier, { x: (ARMING_FRAMES + 2) * 100, y: 0, z: 0 }, STILL)
  expect(carrier.trail).not.toBeNull()
})

test('R2 a trail the constructor or a destructor hangs is made with its carrier', { tag: '@nodata' }, () => {
  // exe: grenade-trail-and-friction.md — 0x43247B makes 0x15 in the
  // constructor; Init 0x488D87 lays its type 0x16 there.
  const carrier = beginCarrier(hangOf(24), 3)
  stepCarrier(carrier, { x: 0, y: -100, z: 0 }, STILL)
  expect(carrier.trail === null ? null : carrier.trail.effect.id).toBe(TrailId.Grenade)
  expect(motesOf(carrier)).toEqual([[0, -100, 0]])
})

test('R2 the missiles\' 0x14 hangs 200 behind along the way they moved, and swings with it', { tag: '@nodata' }, () => {
  // exe: weapons/fire/rocket-trail.md — 0x4367AD's offset (0, −200, 0) turned by the
  // matrix whose +y is the frame's movement over its length (0x436163..
  // 0x436297; 0x48A428..0x48A488): −200 along the way it moved.
  const carrier = beginCarrier(hangOf(46), 0)
  stepCarrier(carrier, { x: 0, y: 0, z: 0 }, STILL)
  stepCarrier(carrier, { x: 300, y: 0, z: 0 }, STILL)
  stepCarrier(carrier, { x: 600, y: 0, z: 0 }, STILL)
  // Flying along +x: the effect stands at 600 − 200.
  close(motesOf(carrier).slice(-1), [[400, 0, 0]])
  // Turned onto +z: it swings round behind, at z − 200.
  stepCarrier(carrier, { x: 600, y: 0, z: 300 }, STILL)
  close(motesOf(carrier).slice(-1), [[600, 0, 100]])
  // A frame it does not move keeps the last frame's matrix.
  stepCarrier(carrier, { x: 600, y: 0, z: 300 }, STILL)
  close(motesOf(carrier).slice(-1), [[600, 0, 100]])
})

test('R2 behind is measured in the exe\'s own axes, where heights are doubled', { tag: '@nodata' }, () => {
  // Straight down in game space (Y-down): 200 exe units behind is 200 up in
  // the exe, `fromExeY(200)` up here.
  const up = hangPoint({ x: 0, y: 0, z: 0 }, 200, { x: 0, y: -1, z: 0 })
  expect(up.y).toBeCloseTo(-fromExeY(200), 9)
  expect([up.x, up.z]).toEqual([0, 0])
})

test('R2 exe defect: the trail\'s first position stands on a stale rotate byte, 200 below the missile in a fresh slot', { tag: '@nodata' }, () => {
  // exe: weapons/fire/rocket-trail.md — 0x487620 takes the first position at 0x487756
  // before 0x4878DB writes `[+0xD0]`; a fresh slot holds 0 there
  // (effects/pool.md), so the offset (0, −200, 0) is taken unturned: 200
  // straight below, up-positive in the exe. Init's particle is laid there,
  // and the first update's halfway particle measured from it.
  const carrier = beginCarrier(hangOf(34), 0)
  stepCarrier(carrier, { x: 0, y: -1000, z: 0 }, STILL)
  stepCarrier(carrier, { x: 300, y: -1000, z: 0 }, STILL)
  const below = -1000 + fromExeY(200)
  close(motesOf(carrier), [[300, below, 0]])
  stepCarrier(carrier, { x: 600, y: -1000, z: 0 }, STILL)
  // From the first update on the byte is 1: 200 behind, and halfway between
  // there and the stale first position.
  close(motesOf(carrier), [
    [300, below, 0],
    [(300 + 400) / 2, (below - 1000) / 2, 0],
    [400, -1000, 0]
  ])
})

test('R2 gone, a carrier lays nothing more and is spent once its puffs age out', { tag: '@nodata' }, () => {
  const carrier = beginCarrier(hangOf(12), 0)
  // Gone before its trail was made: nothing to draw.
  expect(carrierSpent(carrier)).toBe(true)
  const path: Point[] = [0, 1, 2].map((k) => ({ x: k * 300, y: 0, z: 0 }))
  for (const at of path) stepCarrier(carrier, at, STILL)
  expect(carrierSpent(carrier)).toBe(false)
  const laid = motesOf(carrier).length
  stepCarrier(carrier, null, STILL)
  expect(motesOf(carrier).length).toBeLessThanOrEqual(laid)
  for (let k = 0; k < 5; k++) stepCarrier(carrier, null, STILL)
  expect(carrierSpent(carrier)).toBe(true)
})

test('R2 the flame throwers\' 0x1B is made on the flame\'s second frame and lays its line along the way it was sent', { tag: '@nodata' }, () => {
  // exe: weapons/fire/flame-trail.md — the update's map hangs 0x1B on kinds
  // 23 and 45 (slots 5 and 10, 0x4368A2), made the update the age reaches 2
  // with no arming (row +0x14 is 0); Init 0x488E77 lays five from the flame
  // forward along its pitch and yaw at birth, 25, 51, 76 and 102 for a level
  // shot (the direction (128, 0, 0)).
  for (const kind of [23, 45]) {
    const carrier = beginCarrier(hangOf(kind), 0)
    const sent = { x: 149, y: 0, z: 0 }
    stepCarrier(carrier, { x: 0, y: 0, z: 0 }, STILL, sent)
    expect(carrier.trail).toBeNull()
    // A blast's shove after birth turns the flight, not the line: the
    // direction is the pitch and yaw the flame was made with (0x4368BF,
    // 0x4368C6).
    stepCarrier(carrier, { x: 149, y: 0, z: 0 }, STILL, { x: 0, y: 0, z: 149 })
    expect(carrier.trail === null ? null : carrier.trail.effect.id).toBe(TrailId.Flame)
    expect(motesOf(carrier)).toEqual([
      [149, 0, 0],
      [174, 0, 0],
      [200, 0, 0],
      [225, 0, 0],
      [251, 0, 0]
    ])
    // exe: 0x48B19D — and five a frame from the next, from where it is now.
    stepCarrier(carrier, { x: 298, y: 0, z: 0 }, STILL, sent)
    expect(motesOf(carrier).slice(5).map((one) => one[0])).toEqual([298, 323, 349, 374, 400])
    stepCarrier(carrier, null, STILL)
    expect(carrierSpent(carrier)).toBe(false)
  }
})

test('R2 a flame followed without its velocity is a caller\'s mistake, said at once', { tag: '@nodata' }, () => {
  const carrier = beginCarrier(hangOf(23), 0)
  stepCarrier(carrier, { x: 0, y: 0, z: 0 }, STILL)
  expect(() => stepCarrier(carrier, { x: 149, y: 0, z: 0 }, STILL)).toThrow(/velocity/)
})
