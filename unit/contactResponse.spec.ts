// PHASE 002 (domain) — the physics' static response 0x414010 on a dart meeting
// water. Pure, no Electron.
//
// The table is the disasm note's own, worked by `static-contact-response.py`
// running the exe's 0x414010 on these inputs: `weapons/fire/
// static-contact-response.md` § Worked from the formula, "A dart on water".

import { test, expect } from '@playwright/test'

import { FIXED, TILE_MATERIALS } from '../src/lib/game/ballistics'
import { respondToSurface } from '../src/lib/game/contactResponse'

/** The dart's own pair, 409/409 (rows +0x20/+0x22), times the water tile's,
 * type 4 (0x4C0088): μ = 0.0899, e = 0.00999. */
const WATER = TILE_MATERIALS[4]
const PAIR = {
  friction: (409 / FIXED) * WATER.friction,
  restitution: (409 / FIXED) * WATER.restitution
}

/** Flat water's normal, out of the surface: up, which is −y in game space. */
const UP = { x: 0, y: -1, z: 0 }

/**
 * A dart at 299 a frame arriving `degrees` below the level, crossing the
 * surface at the fraction `f` of its frame's travel. The step has already
 * moved it the whole frame, so the crossing lies `(1 − f)` of the travel
 * behind it: `r = −(1 − f)·Δ` (`static-contact-response.md` § The contact
 * point each shape gets, the null point). Units a frame, Y-down.
 */
const skim = (degrees: number, f: number): { along: number; up: number } => {
  const a = (degrees * Math.PI) / 180
  const velocity = { x: 299 * Math.cos(a), y: 299 * Math.sin(a), z: 0 }
  const lever = { x: -(1 - f) * velocity.x, y: -(1 - f) * velocity.y, z: 0 }
  const after = respondToSurface({ velocity, spin: { x: 0, y: 0, z: 0 } }, { normal: UP, lever }, PAIR)
  return { along: after.velocity.x, up: -after.velocity.y }
}

test('the arrivals the table starts from', { tag: '@nodata' }, () => {
  // exe: static-contact-response.md, "A dart on water" — the first column.
  for (const [degrees, along, down] of [
    [5, 297.9, 26.1],
    [10, 294.5, 51.9],
    [20, 281.0, 102.3],
    [30, 258.9, 149.5]
  ]) {
    const a = (degrees * Math.PI) / 180
    expect(299 * Math.cos(a)).toBeCloseTo(along, 1)
    expect(299 * Math.sin(a)).toBeCloseTo(down, 1)
  }
})

test('a dart on water keeps what the exe\'s 0x414010 leaves it, by where in its frame it crossed', { tag: '@nodata' }, () => {
  // exe: weapons/fire/static-contact-response.md § Worked from the formula,
  // "A dart on water" (0x414010, the formula § The formula): along, then up
  // (negative is still falling), for f = 0, 0.5, 0.75, 0.9, 1.
  const table: [number, [number, number][]][] = [
    [5, [[297.8, -25.9], [297.8, -25.4], [297.6, -23.4], [296.9, -15.3], [295.5, 0.3]]],
    [10, [[294.4, -51.6], [294.3, -50.5], [294.0, -46.6], [292.5, -30.2], [289.7, 0.5]]],
    [20, [[280.9, -101.5], [280.7, -99.2], [279.9, -90.9], [276.9, -57.1], [271.7, 1.0]]],
    [30, [[258.8, -148.1], [258.5, -144.2], [257.2, -130.2], [252.5, -77.4], [245.4, 1.5]]]
  ]
  const fractions = [0, 0.5, 0.75, 0.9, 1]
  for (const [degrees, row] of table) {
    row.forEach(([along, up], i) => {
      const left = skim(degrees, fractions[i])
      // The note prints one decimal; the exe's float32 and its table square
      // root agree with the formula to 2·10⁻⁵ (static-contact-response.py).
      expect(Math.abs(left.along - along), `${degrees}° at f = ${fractions[i]}: along`).toBeLessThanOrEqual(0.051)
      expect(Math.abs(left.up - up), `${degrees}° at f = ${fractions[i]}: up`).toBeLessThanOrEqual(0.051)
    })
  }
})

test('a contact already leaving is left alone', { tag: '@nodata' }, () => {
  // exe: 0x4141F4 — `vn ≥ 0` returns at 0x41446D, before any impulse.
  const body = { velocity: { x: 294, y: -8.5, z: 0 }, spin: { x: 0, y: 0, z: 0 } }
  const after = respondToSurface(body, { normal: UP, lever: { x: -147, y: 4.25, z: 0 } }, PAIR)
  expect(after.velocity).toEqual(body.velocity)
  expect(after.spin).toEqual(body.spin)
})
