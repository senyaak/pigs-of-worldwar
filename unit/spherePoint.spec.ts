// PHASE 002 (domain) — a SPHERE against a point's travel, the exe's slot
// 0x408FC0 with its table roots, defect and all. Pure.
//
// Read whole in `movement/sphere-point.md` (the disasm repo); every number
// asserted here is the note's, printed by its script `sphere-point.py`, which
// runs the exe's own code through the emulator against the same model.

import { test, expect } from '@playwright/test'

import { inverseRoot, root, sphereCutsTravel } from '../src/lib/game/spherePoint'
import type { Vec } from '../src/lib/game/orientedBox'

const at = (x: number, y: number, z: number): Vec => ({ x, y, z })
const ORIGIN = at(0, 0, 0)

/**
 * The note's scan: a ray along x from the origin to `length`, a ball of 64
 * centred `u` along it and `p` beside it; the offsets p, from 0 to 72 in
 * quarters, that the slot calls a cut, as runs `from..to`.
 */
function scan(length: number, u: number): string {
  const runs: string[] = []
  let from: number | null = null
  let p = 0
  for (; p <= 72; p += 0.25) {
    const cut = sphereCutsTravel(ORIGIN, at(length, 0, 0), at(u, 0, p), 64)
    if (cut && from === null) from = p
    if (!cut && from !== null) {
      runs.push(`${from}..${p - 0.25}`)
      from = null
    }
  }
  if (from !== null) runs.push(`${from}..${p - 0.25}`)
  return runs.join(', ') || 'none'
}

test('the inverse root 0x417E90 is off the table with no correction step', { tag: '@nodata' }, () => {
  // exe: movement/sphere-point.md § The two table roots — the exact 1.0 is
  // stored as 0x7FE000 (0x417DC6..0x417DD3), 0.999 where 1.0 belongs.
  expect(inverseRoot(1)).toBe(0.99951171875)
  // …and over every bin (k·√x)² − 1 runs from −0.00185 to +0.00192
  // (sphere-point.py § 4, the same samples).
  let lo = 0
  let hi = 0
  const word = new Float32Array(1)
  const bits = new Uint32Array(word.buffer)
  for (let i = 0; i < 1024; i++) {
    bits[0] = 0x3f000000 | (i << 14)
    const bottom = word[0]
    for (let j = 0; j <= 64; j++) {
      const x = bottom * (1 + (j / 64) * 2 ** -9 * (i >= 512 ? 1 : 2))
      const gain = (inverseRoot(x) * Math.sqrt(x)) ** 2 - 1
      lo = Math.min(lo, gain)
      hi = Math.max(hi, gain)
    }
  }
  expect(lo.toFixed(5)).toBe('-0.00185')
  expect(hi.toFixed(5)).toBe('0.00192')
  // exe: 0x417ED0 — one Newton step, and of 0 it is −∞ (box-sphere.md).
  expect(root(0)).toBe(-Infinity)
  expect(Math.fround(root(4))).toBeCloseTo(2, 6)
})

test('the slot answers its arms as the exe does', { tag: '@nodata' }, () => {
  // exe: movement/sphere-point.py § 3, the arms checked on the exe.
  // The point has not moved, 63 from the centre: a cut (0x409192).
  expect(sphereCutsTravel(at(63, 5, 0), at(63, 5, 0), at(0, 5, 0), 64)).toBe(true)
  // The start on the centre, W = 0: a cut whichever way the line runs
  // (0x409473).
  expect(sphereCutsTravel(ORIGIN, at(1000, 0, 0), ORIGIN, 64)).toBe(true)
  expect(sphereCutsTravel(ORIGIN, at(-1000, 0, 0), ORIGIN, 64)).toBe(true)
  // A line 30 off the centre, 300 along a ray of 600: a cut.
  expect(sphereCutsTravel(at(0, 64, 0), at(600, 64, 0), at(300, 64, 30), 64)).toBe(true)
  // A tangent: q is 0, its root −∞, both crossings fail (0x40964C).
  expect(sphereCutsTravel(ORIGIN, at(600, 0, 0), at(300, 0, 64), 64)).toBe(false)
})

test('a ball of 64 cuts the bands the exe cuts, not a true sphere\'s', { tag: '@nodata' }, () => {
  // exe: movement/sphere-point.md § The defect, number for number — the
  // scan's table (a true sphere cuts 0 <= p < 64 everywhere between the ends).
  // A ray of 301.6875, e −0.00098: a pinhole at the centre, the rim pulled in.
  expect(scan(301.6875, 301.6875 / 4)).toBe('0.25..63.75')
  expect(scan(301.6875, 301.6875 / 2)).toBe('0.5..63.5')
  expect(scan(301.6875, (3 * 301.6875) / 4)).toBe('1..63')
  expect(scan(301.6875, 301.6875 - 64)).toBe('1..63')
  // A ray of 1000.75, e −0.00151: the ball shrinks to a ring, and 64 short of
  // the end it cuts nothing.
  expect(scan(1000.75, 1000.75 / 4)).toBe('1.5..62.5')
  expect(scan(1000.75, 1000.75 / 2)).toBe('6.75..57.25')
  expect(scan(1000.75, (3 * 1000.75) / 4)).toBe('18.75..45')
  expect(scan(1000.75, 1000.75 - 64)).toBe('none')
  // A ray of 972.71875, the most negative e between 900 and 1100, −0.00183.
  expect(scan(972.71875, (3 * 972.71875) / 4)).toBe('24.75..39.25')
  expect(scan(972.71875, 972.71875 - 64)).toBe('none')
  // A ray of 1025.984375, the most positive, +0.00192: a blind core and a rim
  // swollen to 72.
  expect(scan(1025.984375, 1025.984375 / 4)).toBe('2..65.75')
  expect(scan(1025.984375, 1025.984375 / 2)).toBe('7.25..71')
  expect(scan(1025.984375, (3 * 1025.984375) / 4)).toBe('14.5..72')
  expect(scan(1025.984375, 1025.984375 - 64)).toBe('21..72')
})

test('a ray whose rounding leaves no offset is cut by a ball however far off its ends', { tag: '@nodata' }, () => {
  // exe: movement/sphere-point.md § The three arms that do not cross, and
  // sphere-point.py § 6 — on a ray of 1164.4375 along x, k·L is exactly 1.0,
  // so W is zero for a centre on the line: a ball of radius 1 is a cut 5000
  // along or 3000 behind the start.
  expect(sphereCutsTravel(ORIGIN, at(1164.4375, 0, 0), at(5000, 0, 0), 1)).toBe(true)
  expect(sphereCutsTravel(ORIGIN, at(1164.4375, 0, 0), at(-3000, 0, 0), 1)).toBe(true)
  expect(sphereCutsTravel(ORIGIN, at(1558.0625, 0, 0), at(5000, 0, 0), 1)).toBe(true)
})
