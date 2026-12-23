// PHASE 002 (domain) — which pickups a blast's one sweep pushes, and with what
// (#1075). Pure, no Electron, no installation.
//
// `[exe]` `weapons/fire/phantom-sweep.md`: lib/game/sweptPickups.ts. What becomes of
// a crate it threw is unit/thrownCrate.spec.ts.

import { test, expect } from '@playwright/test'

import type { Sweep } from '../src/lib/game/blastSweep'
import { propBoxAt } from '../src/lib/game/propBody'
import { sweepPickups } from '../src/lib/game/sweptPickups'
import type { SweptPickup, SweptPickups } from '../src/lib/game/sweptPickups'
import type { Velocity } from '../src/lib/game/tumble'

/** A CRATE1 on flat ground at 0: half-extents 96, 96, 128 (0x4643AF, `objects/pickup-box.md`). */
const CRATE: SweptPickup = {
  id: 40,
  box: propBoxAt({ x: 0, y: -96, z: 0, turn: { x: 0, y: 0, z: 0, w: 1 } }, [96, 96, 128])
}

const listen = (): { pickups: SweptPickups; pushes: Velocity[] } => {
  const pushes: Velocity[] = []
  return { pickups: { swept: () => [CRATE], push: (_id, by) => pushes.push(by) }, pushes }
}

/** A grenade's burst, its force 2600 over 1024 (`weapons/fire/phantom-sweep.md`,
 * kind 24), 300 to the crate's side at its centre's height. */
const burst: Sweep = { at: { x: -300, y: -96, z: 0 }, effect: 0x42, radius: 0x400, force: 2600 }
const open = (): boolean => false

test('#1075 R1: the push is the force at its distance, over sixty, and up twice that', { tag: '@nodata' }, () => {
  const { pickups, pushes } = listen()
  sweepPickups(burst, pickups, open)
  // exe: 0x40A500 — M = F(1 - 3d/4R) = 2600 (1 - 900/4096) = 2028.7; across along the
  // bearing, up 2M (0x40A82A); over the mass 60 (0x46438B, movement/body-mass.md).
  expect(pushes).toHaveLength(1)
  expect(pushes[0].vx).toBeCloseTo(33.812, 3)
  expect(pushes[0].vy).toBeCloseTo(-67.624, 3)
  expect(pushes[0].vz).toBeCloseTo(0, 6)
})

test('#1075 R1: it reaches as far as its sphere touches the crate\'s box, and no farther', { tag: '@nodata' }, () => {
  const { pickups, pushes } = listen()
  // exe: movement/box-sphere.md § A blast's sweep has no distance limit — the pair
  // test alone decides: the near face, 96 from the centre, 1024 from the burst.
  sweepPickups({ ...burst, at: { x: -1119, y: -96, z: 0 } }, pickups, open)
  expect(pushes).toHaveLength(1)
  sweepPickups({ ...burst, at: { x: -1121, y: -96, z: 0 } }, pickups, open)
  expect(pushes).toHaveLength(1)
  // …and the same overhead: its top is 192 up, in the one unit every height is in
  // (terrain/height.md § One unit).
  sweepPickups({ ...burst, at: { x: 0, y: -192 - 1023, z: 0 } }, pickups, open)
  expect(pushes).toHaveLength(2)
  sweepPickups({ ...burst, at: { x: 0, y: -192 - 1025, z: 0 } }, pickups, open)
  expect(pushes).toHaveLength(2)
})

test('a gas and a heal neither wake a crate nor push it; a blast of no force still wakes it', { tag: '@nodata' }, () => {
  const { pickups, pushes } = listen()
  // exe: 0x489AAA..0x489AB3 — ids 0x5D..0x60 carry `[ph+0x50]` and `[ph+0x51]` clear.
  for (const effect of [0x5d, 0x5e, 0x5f, 0x60]) sweepPickups({ ...burst, effect }, pickups, open)
  expect(pushes).toEqual([])
  // exe: 0x40A309 — the wake is before the push and asks no force.
  sweepPickups({ ...burst, effect: 0x43, force: 0 }, pickups, open)
  expect(pushes).toHaveLength(1)
  expect(Math.hypot(pushes[0].vx, pushes[0].vy, pushes[0].vz)).toBe(0)
})

test('a crate hidden from the burst on both sight lines is passed over', { tag: '@nodata' }, () => {
  const { pickups, pushes } = listen()
  const asked: unknown[] = []
  // exe: 0x40A125..0x40A274 — the two lines run to the body's centre, its own box left
  // out of them (0x40A16E).
  sweepPickups(burst, pickups, (at, own) => {
    asked.push([at, own])
    return true
  })
  expect(asked).toEqual([[{ x: 0, y: -96, z: 0 }, 40]])
  expect(pushes).toEqual([])
})
