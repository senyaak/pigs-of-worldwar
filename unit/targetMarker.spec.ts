// PHASE 002 (domain) — effect 5, the TARGET MARKER 34 HOMING MISSILE's placing
// press and the air calls 57..59 leave at the target: five rings of forty puffs
// hopping on one circle for four seconds. Pure.
//
// Read in `effects/marker.md` (the disasm repo): effect 5's Init arm 0x488511,
// effect 4's Init arm 0x4883A2 and update arm 0x48AAB9, particle type 7
// (0x486D1A), the particle pass 0x48A694 and the draw 0x489CCB..0x489DA4.
// `effects/marker.py` beside the note prints the ring and steps one column;
// every number asserted says where it was read.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { Random } from '../src/lib/game/random'
import {
  MARKER_PUFF,
  MARKER_RINGS,
  RING_PUFFS,
  advanceMarker,
  markerSpent,
  placeMarker,
  ringOffset
} from '../src/lib/game/targetMarker'
import type { TargetMarker } from '../src/lib/game/targetMarker'
import { fromExeY } from '../src/lib/game/terrain'
import { moteGlow } from '../src/renderer/src/three/moteSprite'

/** A stream that hands out `values` in turn, then 0 for ever. */
const scripted = (...values: number[]): Random => {
  let i = 0
  return () => (i < values.length ? values[i++] : 0)
}

/** The roll that comes out as `n` of `rand() % spread` here. */
const roll = (n: number, spread: number): number => (n + 0.5) / spread

/** Every ring's height above the point, in the exe's units (up-positive). */
const lifts = (marker: TargetMarker): number[] => marker.rings.map((ring) => -ring.motes[0].y / fromExeY(1))

test.describe('R1 the marker', () => {
  test('five rings of forty puffs, each on a circle of radius 200 about the point', { tag: '@nodata' }, () => {
    const at = { x: 1000, y: -50, z: 2000 }
    const marker = placeMarker(at, scripted())
    // exe: effects/marker.md — effect 5 makes five children of effect 4
    // (0x488539..0x48856A), each with forty particles (the count table).
    expect(marker.rings).toHaveLength(MARKER_RINGS)
    expect(MARKER_RINGS).toBe(5)
    for (const ring of marker.rings) expect(ring.motes).toHaveLength(RING_PUFFS)
    expect(RING_PUFFS).toBe(40)
    expect(marker.at).toEqual(at)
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
    for (const ring of marker.rings) {
      ring.motes.forEach((one, i) => {
        expect({ x: one.x, z: one.z }).toEqual(ringOffset(i))
        expect(one.y).toBe(0)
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
    const marker = placeMarker(
      { x: 0, y: 0, z: 0 },
      scripted(roll(0, 40), roll(0, 5), roll(1, 5), roll(2, 5), roll(39, 40), roll(4, 5), roll(3, 5), roll(2, 5))
    )
    const [first, second, third] = marker.rings
    for (const one of first.motes) {
      expect(one.dy).toBe(-fromExeY(15))
      expect(one.kind.colour).toEqual([2, 3, 4])
    }
    for (const one of second.motes) {
      expect(one.dy).toBe(-fromExeY(54))
      expect(one.kind.colour).toEqual([6, 5, 4])
    }
    // The stream ran dry: 0 again, the least of each roll.
    expect(third.motes[0].dy).toBe(-fromExeY(15))
    expect(third.motes[0].kind.colour).toEqual([2, 2, 2])
  })

  test('a ring hops straight up and back, and hops again from where it fell, in a new tint', { tag: '@nodata' }, () => {
    // Every ring launched at 15, then the next hop at 30 in a tint of 6, 6, 6.
    const random = scripted(...Array.from({ length: 4 * MARKER_RINGS }, (_, k) => (k % 4 === 0 ? roll(0, 40) : roll(0, 5))))
    const marker = placeMarker({ x: 0, y: 0, z: 0 }, random)
    let peak = 0
    for (let frame = 1; frame <= 15; frame++) {
      advanceMarker(marker, random)
      peak = Math.max(peak, lifts(marker)[0])
      // The puffs never drift outward: straight up and down.
      expect({ x: marker.rings[0].motes[3].x, z: marker.rings[0].motes[3].z }).toEqual(ringOffset(3))
    }
    // exe: marker.py — D 15 peaks 49 above the point and is back below it
    // after 15 frames (0x48A73E..0x48A756), 15 below: the step goes −2 a frame.
    expect(peak).toBe(49)
    expect(lifts(marker)).toEqual(Array(MARKER_RINGS).fill(-15))
    // exe: 0x48AAB9 — particle 0 below the point: a new speed and tint for
    // every particle of the ring, and the hop starts from where it is.
    const next = scripted(roll(15, 40), roll(4, 5), roll(4, 5), roll(4, 5))
    advanceMarker(marker, next)
    expect(lifts(marker)[0]).toBe(-15 + 30 - 2)
    for (const one of marker.rings[0].motes) expect(one.kind.colour).toEqual([6, 6, 6])
  })

  test('drawn added, dim and fading, about 500 across', { tag: '@nodata' }, () => {
    const marker = placeMarker({ x: 0, y: 0, z: 0 }, scripted(roll(0, 40), roll(0, 5), roll(4, 5), roll(0, 5)))
    const one = marker.rings[0].motes[0]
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

  test('gone after four seconds, on its hundredth frame', { tag: '@nodata' }, () => {
    const marker = placeMarker({ x: 0, y: 0, z: 0 }, Math.random)
    for (let frame = 1; frame < 100; frame++) advanceMarker(marker, Math.random)
    expect(markerSpent(marker)).toBe(false)
    // exe: 0x48A783 — a particle dies at age 100, the age step being 1; the
    // ring goes with its last (0x48A796); 100 frames at 25 a second
    // (scale/frame-rate.md).
    advanceMarker(marker, Math.random)
    expect(markerSpent(marker)).toBe(true)
    expect(100 * FRAME_SECONDS).toBeCloseTo(4, 9)
  })

  test('it stays where it was put when the target moves', { tag: '@nodata' }, () => {
    // exe: effects/marker.md — effect 5 has no parent (0x487AD0), and nothing
    // in either arm moves it.
    const target = { x: 300, y: -20, z: 400 }
    const marker = placeMarker(target, Math.random)
    target.x += 1000
    target.z -= 500
    for (let frame = 0; frame < 30; frame++) advanceMarker(marker, Math.random)
    expect(marker.at).toEqual({ x: 300, y: -20, z: 400 })
  })
})
