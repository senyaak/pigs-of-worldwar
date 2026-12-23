// PHASE 002 (domain) — WHERE ONE BOX TOUCHES ANOTHER, and where a box's centre went
// into one. Pure.
//
// `[exe]` `movement/box-box.md` § What the record says (0x402610) and
// `movement/box-point.md` (0x403ED0) in the disasm repo: the cases its own script
// runs on the exe's code. lib/game/boxContact.ts, lib/game/boxEntry.ts; the normal's
// own cases are unit/hullToss.spec.ts's.

import { expect, test } from '@playwright/test'

import { boxContact } from '../src/lib/game/boxContact'
import { boxEntry } from '../src/lib/game/boxEntry'
import type { Oriented, Vec } from '../src/lib/game/orientedBox'

const UPRIGHT = [
  { x: 1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: 0, z: 1 }
] as const

const box = (x: number, y: number, z: number, half: Oriented['half']): Oriented => ({
  centre: { x, y, z },
  axes: UPRIGHT,
  half
})

const near = (at: Vec, x: number, y: number, z: number): void => {
  expect(at.x).toBeCloseTo(x, 6)
  expect(at.y).toBeCloseTo(y, 6)
  expect(at.z).toBeCloseTo(z, 6)
}

/** A pig's box (0x466F19). */
const PIG = box(0, 0, 0, [80, 160, 80])

test('a box touches another on the face the line to the overlap goes through', { tag: '@nodata' }, () => {
  // exe: box-box.md § What the record says — "crossings, segment": on B's face,
  // where the line from A's centre to the mean crossing passes it.
  near(boxContact(box(130, 0, 0, [60, 60, 60]), PIG)!.point, 80, 0, 0)
  near(boxContact(box(0, -210, 0, [60, 60, 60]), PIG)!.point, 0, -160, 0)
})

test('a z face gives the point on the OPPOSITE z face, the normal right', { tag: '@nodata' }, () => {
  // exe: box-box.md § `0x403320` — a box pressed against a pig's +z face reports the
  // point at z = −80 of the pig (0x403C46..0x403C52, 0x403D33).
  const met = boxContact(box(0, 0, 130, [60, 60, 60]), PIG)!
  near(met.point, 0, 0, -80)
  expect(met.normal.z).toBe(1)
})

test('a rod poked into a box is touched by the box\'s own half-extents, in the rod\'s frame', { tag: '@nodata' }, () => {
  // exe: box-box.md § What the record says, "B's edges, segment" — a box 200 a side
  // that ran into a rod 300 long and 20 across, its middle 200 out along x: the
  // contact at x = 150, 50 beyond the box's own face, the normal −x.
  const met = boxContact(box(0, 0, 0, [100, 100, 100]), box(200, 0, 0, [150, 10, 10]))!
  near(met.point, 150, 0, 0)
  expect(met.normal.x).toBe(-1)
})

test('a box swallowed whole is touched at its centre, put on the face nearest it', { tag: '@nodata' }, () => {
  // exe: box-box.md § What the record says — "A in B", 0x402CEC..0x402E75.
  near(boxContact(box(3, 4, -60, [5, 5, 5]), PIG)!.point, 3, 4, -80)
})

test('a centre that passed right through is met on the face it came in by', { tag: '@nodata' }, () => {
  // exe: box-point.md § The contact it reports.
  near(boxEntry(PIG, { x: -300, y: 0, z: 10 }, { x: 300, y: 0, z: 10 })!.point, -80, 0, 10)
  // …inside and staying in, where it is now;
  near(boxEntry(PIG, { x: 10, y: 0, z: 0 }, { x: 20, y: 0, z: 0 })!.point, 20, 0, 0)
  // …and going out, or past the side, not at all.
  expect(boxEntry(PIG, { x: 10, y: 0, z: 0 }, { x: 300, y: 0, z: 0 })).toBeNull()
  expect(boxEntry(PIG, { x: -300, y: 0, z: 90 }, { x: 300, y: 0, z: 90 })).toBeNull()
})

test('a point that set out on the top came in by it, and one on the bottom did not', { tag: '@nodata' }, () => {
  // exe: box-point.md § `0x4053F0` and `0x405190` — a start exactly on a + plane
  // counts as coming through it (0x40523C), on a − plane not (0x4054AF), and the
  // exe's y is up: the top is this box's y = −160.
  const met = boxEntry(PIG, { x: 0, y: -160, z: 0 }, { x: 300, y: 100, z: 0 })
  if (met === null) throw new Error('not met by the top')
  near(met.point, 0, -160, 0)
  expect(met.normal.y).toBe(-1)
  expect(boxEntry(PIG, { x: 0, y: 160, z: 0 }, { x: 300, y: -100, z: 0 })).toBeNull()
})
