// PHASE 002 (domain) — THE NUDGE: a piece of scenery that breaks or comes loose brings
// down what stands on it, a short moment later. Pure.
//
// `[exe]` in the disasm repo: `objects/breakable-wake.md` § What wakes a piece at rest
// (0x4A9800, the count, the wake with ten bodies awake) and `objects/woken-matrix.md`
// § The push. lib/game/nudge.ts, lib/game/wokenPieces.ts. The whole battle is
// unit/wokenBattle.spec.ts.

import { expect, test } from '@playwright/test'

import { pigBoxOn } from '../src/lib/game/pigBox'
import { fromExeY } from '../src/lib/game/terrain'
import type { PigNear } from '../src/lib/game/wokenPieces'
import type { MapObject } from '../src/lib/formats/pog'
import { looseField, record } from './looseField'

const FIXED = 0x40

/** A wall 32 thick, 256 tall and 256 long, standing on the ground… */
const wall = (id: number, more: Partial<MapObject> = {}): MapObject =>
  record(id, 0, 128, 0, { box: { x: 32, y: 256, z: 256 }, ...more })
/** …and a floor lying on it. */
const floor = (id: number, more: Partial<MapObject> = {}): MapObject =>
  record(id, 0, 272, 0, { name: 'STF01PPP', box: { x: 256, y: 32, z: 256 }, ...more })

/** How many frames until this field has a piece awake, or none in 20. */
const framesToWake = (one: ReturnType<typeof looseField>): number | null => {
  for (let n = 1; n <= 20; n++) {
    one.frames(1)
    if (one.woken.awake() > 0) return n
  }
  return null
}

test.describe('R1, R2: what stands on it comes down', () => {
  for (const [rand, count] of [
    [0, 2],
    [5, 7],
    [7, 9],
    [8, 2]
  ]) {
    test(`a wall blown away: the floor on it wakes ${count} updates later on a draw of ${rand}`, { tag: '@nodata' }, () => {
      const one = looseField([wall(1), floor(2)], { rand: () => rand })
      expect(one.woken.counting()).toBe(false)
      one.breakAt(1)
      // exe: 0x4A9DF3..0x4A9DF9 — (rand & 7) + 2 of its own updates; made after the
      // wall, it has the first of them on the walk that broke the wall (0x4A8982).
      expect(framesToWake(one)).toBe(count)
      expect(one.woken.counting()).toBe(false)
      one.frames(10)
      expect(one.target(2)!.y).toBeGreaterThan(-272)
    })
  }

  test('one made before the wall has its first update on the next walk', { tag: '@nodata' }, () => {
    const one = looseField([floor(1), wall(2)])
    one.breakAt(2)
    expect(framesToWake(one)).toBe(3)
  })

  test('the count holds the turn', { tag: '@nodata' }, () => {
    const one = looseField([wall(1), floor(2)], { rand: () => 7 })
    one.breakAt(1)
    // exe: 0x48E518 — `[0x537FC0]` on every update of it.
    for (let i = 0; i < 8; i++) {
      expect(one.woken.counting()).toBe(true)
      one.frames(1)
    }
    expect(one.woken.awake()).toBe(0)
  })

  test('a piece woken nudges as one broken does', { tag: '@nodata' }, () => {
    // exe: 0x4A97DF — 0x4A9800(1) on itself.
    const one = looseField([wall(1), floor(2)])
    one.wake(1)
    expect(one.woken.counting()).toBe(true)
    one.frames(2)
    expect(one.woken.awake()).toBe(2)
  })

  test('its middle must be more than 32 over the other\'s', { tag: '@nodata' }, () => {
    // exe: 0x4A9D6B..0x4A9D84, whole heights, a strict `jg`.
    const over = (by: number) =>
      looseField([record(1, 0, 64, 0), record(2, 0, 64 + by, 0, { box: { x: 128, y: 8, z: 128 } })])
    const exactly = over(fromExeY(0x20))
    exactly.breakAt(1)
    expect(framesToWake(exactly)).toBeNull()
    const more = over(fromExeY(0x20) + 1)
    more.breakAt(1)
    expect(framesToWake(more)).toBe(2)
    const under = over(-60)
    under.breakAt(1)
    expect(framesToWake(under)).toBeNull()
  })

  test('it looks 80 less to each side of a long piece, and 16 less of a short one', { tag: '@nodata' }, () => {
    // exe: 0x4A9A03..0x4A9A3C — a half over 64.0 loses 80.
    const at = (half: number, x: number) => {
      const one = looseField([
        record(1, 0, 64, 0, { box: { x: half * 2, y: 128, z: 128 } }),
        record(2, x, 136, 0, { box: { x: 20, y: 16, z: 20 } })
      ])
      one.breakAt(1)
      return framesToWake(one) !== null
    }
    expect(at(200, 200 - 80 + 9)).toBe(true)
    expect(at(200, 200 - 80 + 11)).toBe(false)
    expect(at(64, 64 - 16 + 9)).toBe(true)
    expect(at(64, 64 - 16 + 11)).toBe(false)
  })

  test('a bridge\'s piece takes what is beside it, within 32, at any height', { tag: '@nodata' }, () => {
    // exe: 0x4A9883..0x4A98A6, kinds 2 to 11; 0x4A9D86..0x4A9D8B.
    const deck = { box: { x: 256, y: 32, z: 256 } }
    const beside = (name: string, gap: number) => {
      const one = looseField([record(1, 0, 300, 0, { ...deck, name }), record(2, 256 + gap, 290, 0, { ...deck, name })])
      one.breakAt(1)
      return framesToWake(one) !== null
    }
    expect(beside('BRIDG_C2', 31)).toBe(true)
    expect(beside('BRIDG_C2', 33)).toBe(false)
    expect(beside('STF01PPP', 0)).toBe(false)
  })

  test('a canopy, a flower and a piece the map has not put out are never found', { tag: '@nodata' }, () => {
    // exe: 0x4A9D95, kind 0x1D; out of the physics, no sweep finds it (0x406A3C).
    for (const one of [
      looseField([wall(1), floor(2, { name: 'WE_CHUT2' })]),
      looseField([wall(1), floor(2, { name: 'FLOWERS' })]),
      looseField([wall(1), floor(2)], { present: (id) => id !== 2 })
    ]) {
      one.breakAt(1)
      one.frames(1)
      expect(one.woken.counting()).toBe(false)
    }
  })

  test('one broken in the air takes only what is loosened already', { tag: '@nodata' }, () => {
    // exe: `[obj+0xA5]` 0 (0x48DB9A) → 0x4A9DB6..0x4A9DBE, `[obj+0x89]`.
    for (const loosened of [false, true]) {
      const one = looseField([wall(1), record(2, 4000, 272, 0, { name: 'STF01PPP', box: { x: 256, y: 32, z: 256 } })])
      const body = one.wake(1)
      one.frames(1)
      body.x = 4000
      body.y = -128
      body.velocity = { x: 0, y: 0, z: 0 }
      one.target(2)!.atRest = !loosened
      one.targets.splice(0, 1)
      one.frames(1)
      expect(one.woken.counting()).toBe(loosened)
    }
  })

  test('a tree woken goes at once, and brings down what stood on it as a broken one', { tag: '@nodata' }, () => {
    // exe: 0x48E748..0x48E752 leaves past 0x48E75E, so `[obj+0xA5]` is still 1.
    const one = looseField([wall(1, { name: 'TREEG' }), record(2, 3000, 272, 0, { name: 'STF01PPP', box: { x: 256, y: 32, z: 256 } })])
    const body = one.wake(1)
    body.x = 3000
    one.frames(1)
    expect(one.target(1)).toBeUndefined()
    expect(one.woken.counting()).toBe(true)
  })
})

test.describe('R2: the throw its count ends in', () => {
  test('level, 70 to 101 a frame, with a spin of 0.09 about its own z', { tag: '@nodata' }, () => {
    for (const [draw, speed] of [
      [0, 70],
      [31, 101]
    ]) {
      const draws = [0, draw]
      const one = looseField([wall(1), floor(2)], { rand: () => draws.shift() ?? 0 })
      one.breakAt(1)
      one.frames(2)
      const body = one.wake(2)
      // exe: objects/woken-matrix.md § The push, 0x48E706..0x48E714 — along
      // (sin Y, 0, −cos Y), Y the record's yaw, here a quarter.
      expect(body.velocity.x).toBeCloseTo(speed, 9)
      expect(body.velocity.y).toBe(0)
      expect(body.velocity.z).toBeCloseTo(0, 9)
      // …and 0.09 of its own z axis (0x3DB851EC), read over as (−x, y, −z).
      expect(body.spin.z).toBeCloseTo(-0.09, 9)
      expect(Math.hypot(body.spin.x, body.spin.y)).toBeCloseTo(0, 9)
    }
  })

  test('its way is its yaw\'s, with z the other way', { tag: '@nodata' }, () => {
    const yaw = 0.4
    const one = looseField([wall(1), floor(2, { yaw })])
    one.breakAt(1)
    one.frames(2)
    const { velocity } = one.wake(2)
    // exe: along (sin Y, 0, −cos Y).
    expect(velocity.x).toBeCloseTo(70 * Math.sin(yaw), 6)
    expect(velocity.z).toBeCloseTo(-70 * Math.cos(yaw), 6)
  })

  test('only a building set\'s kinds are thrown, and only by the count', { tag: '@nodata' }, () => {
    // exe: 0x48E534..0x48E548, kinds 0x6E to 0x15F.
    const one = looseField([wall(1), floor(2, { name: 'BRIDG_C2' })])
    one.breakAt(1)
    one.frames(2)
    expect(one.woken.awake()).toBe(1)
    expect(one.wake(2).velocity).toEqual({ x: 0, y: 0, z: 0 })
    const two = looseField([floor(1)])
    expect(two.wake(1).velocity).toEqual({ x: 0, y: 0, z: 0 })
  })
})

test.describe('R3: with ten bodies awake it breaks instead', () => {
  test('ten break it, nine do not', { tag: '@nodata' }, () => {
    // exe: 0x4A978E..0x4A9796, `cmp [0x4DE944], 0xA; jl`.
    for (const [awake, stands] of [
      [9, true],
      [10, false],
      [14, false]
    ] as const) {
      const one = looseField([floor(1)], { awakeBodies: () => awake })
      expect(one.woken.wake(1) !== null).toBe(stands)
      expect(one.target(1) !== undefined).toBe(stands)
      expect(one.heard).toEqual(
        stands ? [] : [{ kind: 'broke', target: 1, at: { x: 0, y: -272, z: 0 }, bog: false, worn: true }]
      )
    }
  })

  test('a fixed piece goes by it too, and by nothing else', { tag: '@nodata' }, () => {
    // exe: 0x4A9786..0x4A97AE — the ten before the fixed bit.
    for (const [awake, stands] of [
      [9, true],
      [10, false]
    ] as const) {
      const one = looseField([wall(1), floor(2, { flags: FIXED })], { awakeBodies: () => awake })
      one.breakAt(1)
      one.frames(10)
      expect(one.target(2) !== undefined).toBe(stands)
      expect(one.woken.awake()).toBe(0)
      expect(one.woken.counting()).toBe(false)
    }
  })

  test('one broken so brings down what stood on it in turn, a fixed one does not', { tag: '@nodata' }, () => {
    // exe: 0x48D795 with `[obj+0xA5]` still 1; 0x4A9826, the mover's own fixed bit.
    for (const [flags, left] of [
      [0, []],
      [FIXED, [2]]
    ] as const) {
      const one = looseField([wall(1, { flags }), floor(2)], { awakeBodies: () => 10 })
      one.woken.wake(1)
      one.frames(10)
      expect(one.targets.map(({ id }) => id)).toEqual(left)
    }
  })
})

test.describe('a pig standing on it', () => {
  const standing = (y: number, more: Partial<PigNear> = {}): PigNear => ({
    id: 7,
    box: pigBoxOn({ x: 0, y, z: 0 }),
    building: false,
    perched: true,
    ...more
  })

  test('counts down as a piece does, and drops', { tag: '@nodata' }, () => {
    // exe: 0x4A9DE2..0x4A9DEA, `[pig+0x382]` 0; 0x46CD01..0x46CD1B.
    const dropped: number[] = []
    const one = looseField([floor(1)], { rand: () => 1, pigs: () => [standing(-288)], dropPig: (id) => dropped.push(id) })
    one.breakAt(1)
    one.frames(2)
    expect(dropped).toEqual([])
    expect(one.woken.counting()).toBe(true)
    one.frames(1)
    expect(dropped).toEqual([7])
    expect(one.woken.counting()).toBe(false)
  })

  test('one with its feet down is not found', { tag: '@nodata' }, () => {
    const one = looseField([floor(1)], { pigs: () => [standing(-288, { perched: false })] })
    one.breakAt(1)
    one.frames(1)
    expect(one.woken.counting()).toBe(false)
  })
})
