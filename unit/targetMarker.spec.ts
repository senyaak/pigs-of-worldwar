// PHASE 002 (domain) — effect 5, the TARGET MARKER 34 HOMING MISSILE's placing
// press and the air calls 57..59 leave at the target: five rings of forty puffs
// hopping on one circle for four seconds. Pure. In a battle:
// unit/pressEffects.spec.ts.
//
// Read in `effects/marker.md` (the disasm repo): effect 5's Init arm 0x488511,
// effect 4's Init arm 0x4883A2 and update arm 0x48AAB9, particle type 7
// (0x486D1A), the particle pass 0x48A694 and the draw 0x489CCB..0x489DA4.
// `effects/marker.py` beside the note prints the ring and steps one column;
// every number asserted says where it was read.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { Random } from '../src/lib/game/random'
import {
  MARKER_PUFF,
  MARKER_RINGS,
  RING_PUFFS,
  advanceRing,
  beginRing,
  ringOffset
} from '../src/lib/game/targetMarker'
import type { MarkerRing } from '../src/lib/game/targetMarker'
import { moteGlow } from '../src/renderer/src/three/moteSprite'

/** A stream that hands out `values` in turn, then 0 for ever. */
const scripted = (...values: number[]): Random => {
  let i = 0
  return () => (i < values.length ? values[i++] : 0)
}

/** The roll that comes out as `n` of `rand() % spread` here. */
const roll = (n: number, spread: number): number => (n + 0.5) / spread

const POINT = { x: 1000, y: -50, z: 2000 }

/** Effect 5's five children, each built and rolled in turn. */
const placeMarker = (at: typeof POINT, random: Random): MarkerRing[] =>
  Array.from({ length: MARKER_RINGS }, () => beginRing(at, random))

/** Every ring's height above the point, up-positive. */
const lifts = (rings: MarkerRing[]): number[] => rings.map((ring) => POINT.y - ring.slots[0].y)

/** One exe frame of all five, in the list's order. */
const advance = (rings: MarkerRing[], random: Random): void => rings.forEach((ring) => advanceRing(ring, POINT, random))

test.describe('R1 the marker', () => {
  test('five rings of forty puffs, each on a circle of radius 200 about the point', { tag: '@nodata' }, () => {
    const rings = placeMarker(POINT, scripted())
    // exe: effects/marker.md — effect 5 makes five children of effect 4
    // (0x488539..0x48856A), each with forty particles (the count table).
    expect(rings).toHaveLength(MARKER_RINGS)
    expect(MARKER_RINGS).toBe(5)
    for (const ring of rings) expect(ring.slots).toHaveLength(RING_PUFFS)
    expect(RING_PUFFS).toBe(40)
    // exe: effects/marker.md § Effect 4, marker.py's table — the offsets off
    // the point, x and z, through the exe's own doubles (0x48843B, 0x48847F).
    expect(ringOffset(0)).toEqual({ x: 200, z: 0 })
    expect(ringOffset(1)).toEqual({ x: 196, z: 30 })
    expect(ringOffset(5)).toEqual({ x: 142, z: 139 })
    expect(ringOffset(10)).toEqual({ x: 5, z: 199 })
    expect(ringOffset(20)).toEqual({ x: -200, z: 10 })
    expect(ringOffset(31)).toEqual({ x: 12, z: -200 })
    expect(ringOffset(39)).toEqual({ x: 192, z: -54 })
    // exe: marker.py — the radius comes out 198.3..200.4.
    for (let i = 0; i < RING_PUFFS; i++) {
      const { x, z } = ringOffset(i)
      expect(Math.hypot(x, z)).toBeGreaterThan(198)
      expect(Math.hypot(x, z)).toBeLessThan(200.5)
    }
    // …all five rings on the same forty points, at the point's own height.
    for (const ring of rings) {
      ring.slots.forEach((one, i) => {
        expect({ x: one.x - POINT.x, z: one.z - POINT.z }).toEqual(ringOffset(i))
        expect(one.y).toBe(POINT.y)
      })
    }
  })

  test('type 7: size 4, no growth, age step 1, no jitter, gravity 2, brightness 16', { tag: '@nodata' }, () => {
    // exe: effects/marker.md § Effect 4 — setter 0x486D1A's pushes, read whole.
    expect(MARKER_PUFF).toMatchObject({ type: 7, size: 4, growth: 0, ageStep: 1, jitter: 0, gravity: 2, brightness: 0x10 })
  })

  test('each ring rolls its own launch speed and tint, shared by its forty', { tag: '@nodata' }, () => {
    // exe: 0x4883A2..0x4883FC — per ring, `rand() % 40 + 15`, then three
    // channels of `rand() % 5 + 2`; each ring's Init runs whole before the next.
    const [first, second, third] = placeMarker(
      POINT,
      scripted(roll(0, 40), roll(0, 5), roll(1, 5), roll(2, 5), roll(39, 40), roll(4, 5), roll(3, 5), roll(2, 5))
    )
    for (const one of first.slots) {
      expect(one.dy).toBe(-15)
      expect(one.kind.colour).toEqual([2, 3, 4])
    }
    for (const one of second.slots) {
      expect(one.dy).toBe(-54)
      expect(one.kind.colour).toEqual([6, 5, 4])
    }
    // The stream ran dry: 0 again, the least of each roll.
    expect(third.slots[0].dy).toBe(-15)
    expect(third.slots[0].kind.colour).toEqual([2, 2, 2])
  })

  test('a ring hops straight up and back, and hops again from where it fell, in a new tint', { tag: '@nodata' }, () => {
    // Every ring launched at 15, then the next hop at 30 in a tint of 6, 6, 6.
    const random = scripted(...Array.from({ length: 4 * MARKER_RINGS }, (_, k) => (k % 4 === 0 ? roll(0, 40) : roll(0, 5))))
    const rings = placeMarker(POINT, random)
    const { x, z } = rings[0].slots[3]
    let peak = 0
    for (let frame = 1; frame <= 15; frame++) {
      advance(rings, random)
      peak = Math.max(peak, lifts(rings)[0])
      // The puffs never drift outward: straight up and down.
      expect(rings[0].slots[3]).toMatchObject({ x, z })
    }
    // exe: marker.py — D 15 peaks 49 above the point and is back below it
    // after 15 frames (0x48A73E..0x48A756), 15 below: the step goes −2 a frame.
    expect(peak).toBe(49)
    expect(lifts(rings)).toEqual(Array(MARKER_RINGS).fill(-15))
    // exe: 0x48AAB9 — particle 0 below the point: a new speed and tint for
    // every particle of the ring, and the hop starts from where it is.
    const next = scripted(roll(15, 40), roll(4, 5), roll(4, 5), roll(4, 5))
    advance(rings, next)
    expect(lifts(rings)[0]).toBe(-15 + 30 - 2)
    for (const one of rings[0].slots) expect(one.kind.colour).toEqual([6, 6, 6])
  })

  test('drawn added, dim and fading, about 500 across', { tag: '@nodata' }, () => {
    const [ring] = placeMarker(POINT, scripted(roll(0, 40), roll(0, 5), roll(4, 5), roll(0, 5)))
    const [one] = ring.slots
    const born = moteGlow(one)
    // exe: effects/marker.md § How it is drawn — size (4·10 + 0)·6000, about
    // 500 world units edge to edge; each channel c·16·(100 − age)/256, so 2..6
    // starts at 12..37; added (flags 0x5A, 0x489D9D), the fade on the colour.
    expect(born.width).toBe(500)
    expect(born.colour.map((c) => Math.round(c * 255))).toEqual([12, 37, 12])
    expect(born.opacity).toBe(1)
    one.age = 50
    expect(moteGlow(one).colour.map((c) => Math.round(c * 255))).toEqual([6, 18, 6])
  })

  test('gone after four seconds, on its hundredth frame, and the 5 that made it with it', { tag: '@nodata' }, () => {
    const field = createEffectField(Math.random)
    field.marker(POINT)
    // exe: effects/marker.md — the 5, then its five 4s, in the order they are made.
    expect(field.all().map((one) => one.marker !== null)).toEqual([false, true, true, true, true, true])
    for (let frame = 1; frame < 100; frame++) field.update(FRAME_SECONDS)
    expect(field.all()).toHaveLength(1 + MARKER_RINGS)
    // exe: 0x48A783 — a particle dies at age 100, the age step being 1; the
    // ring goes with its last (0x48A796); 100 frames at 25 a second
    // (scale/frame-rate.md). The 5's own particles are undrawn ones of the same step.
    field.update(FRAME_SECONDS)
    expect(field.all()).toHaveLength(0)
    expect(100 * FRAME_SECONDS).toBeCloseTo(4, 9)
  })

  test('it stays where it was put when the target moves', { tag: '@nodata' }, () => {
    // exe: effects/marker.md — effect 5 has no parent (0x487AD0), and nothing
    // in either arm moves it.
    const target = { x: 300, y: -20, z: 400 }
    const field = createEffectField(Math.random)
    field.marker(target)
    target.x += 1000
    target.z -= 500
    for (let frame = 0; frame < 30; frame++) field.update(FRAME_SECONDS)
    for (const { marker } of field.all()) {
      if (marker === null) continue
      marker.slots.forEach((one, i) => {
        expect({ x: one.x - 300, z: one.z - 400 }).toEqual(ringOffset(i))
      })
    }
  })

  test('#807: four rolls a ring at the press, four more each time it hops, and none for its puffs', { tag: '@nodata' }, () => {
    // exe: 0x4883A2..0x4883FC and 0x48AABB..0x48AB1C — speed, red, green, blue; type 7
    // has no jitter and its setter no roll (0x486D1A).
    let drawn = 0
    const random: Random = () => {
      drawn++
      return 0
    }
    const rings = placeMarker(POINT, random)
    expect(drawn).toBe(4 * MARKER_RINGS)
    // At the least speed, 15, a ring is under the point after its fifteenth frame.
    for (let frame = 1; frame <= 15; frame++) advance(rings, random)
    expect(drawn).toBe(4 * MARKER_RINGS)
    advance(rings, random)
    expect(drawn).toBe(8 * MARKER_RINGS)
    expect(rings.map((ring) => ring.live)).toEqual(Array(MARKER_RINGS).fill(RING_PUFFS))
  })
})
