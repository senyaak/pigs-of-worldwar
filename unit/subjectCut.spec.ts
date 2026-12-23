// PHASE 002 (domain) — CAMERA MODE 3's CUT: where the camera is put on a pig
// the turn's end hands it. Pure, no Electron.
//
// The exe's shape (`damage/dying-camera.md` § The cut, `scanner/plates-up.md`
// § Mode 3's cut, in the disasm repo): out from the body along the pig's
// heading by row 3's 1000, 300 above the body, no lower than the ground plus
// 0x300 strictly inside ±15000, looking at the body; for a living subject every
// step cuts again.

import { test, expect } from '@playwright/test'

import { CUT_BOUND, CUT_CLEARANCE, CUT_RANGE, CUT_RISE, cutSpot } from '../src/lib/game/subjectCut'

const flat = (): number => 0

test('the cut stands 1000 out in front of the pig along its heading', { tag: '@nodata' }, () => {
  // exe: damage/dying-camera.md, 0x4A1B4F..0x4A1B7F — `0x44E620(row 3 + [cam+0x7A],
  // heading)`, row 3 of 0x4D9528 being 1000 (0x4D953A).
  expect(CUT_RANGE).toBe(1000)
  for (const heading of [0, Math.PI / 2, 2.5]) {
    const body = { x: 100, y: 160, z: -300 }
    const spot = cutSpot(body, heading, CUT_RANGE, flat)
    expect(Math.hypot(spot.x - body.x, spot.z - body.z)).toBeCloseTo(1000, 6)
    // In front: along the remake's forward, (sin h, cos h).
    expect((spot.x - body.x) / 1000).toBeCloseTo(Math.sin(heading), 9)
    expect((spot.z - body.z) / 1000).toBeCloseTo(Math.cos(heading), 9)
  }
})

test('it is 300 above the body, and no lower than the ground plus 0x300', { tag: '@nodata' }, () => {
  // exe: damage/dying-camera.md, 0x4A1B97 — `add ecx, 0x12C`.
  expect(CUT_RISE).toBe(300)
  // exe: 0x4A1BDC..0x4A1BF2 — `Map::SampleHeight` + 0x300.
  expect(CUT_CLEARANCE).toBe(0x300)
  // A body 160 over flat ground: 460 is under the floor, so 768.
  expect(cutSpot({ x: 0, y: 160, z: 0 }, 0, CUT_RANGE, flat).y).toBe(768)
  // A body high over the ground: 300 above it.
  expect(cutSpot({ x: 0, y: 2000, z: 0 }, 0, CUT_RANGE, flat).y).toBe(2300)
  // The floor is the ground under the CAMERA, not under the pig.
  const hill = (x: number, z: number): number => (z > 500 ? 1000 : 0)
  expect(cutSpot({ x: 0, y: 160, z: 0 }, 0, CUT_RANGE, hill).y).toBe(1000 + 0x300)
})

test('outside ±15000 the ground is not asked', { tag: '@nodata' }, () => {
  // exe: 0x4A1BA8..0x4A1BCA — 0x3A98 and 0xC568, `jge` / `jle`: strictly inside.
  expect(CUT_BOUND).toBe(15000)
  const high = (): number => 5000
  // The camera lands at x = 15000 exactly: on the bound, so no floor.
  expect(cutSpot({ x: 15000, y: 160, z: -1000 }, 0, CUT_RANGE, high).y).toBe(460)
  // …and just inside it, the floor.
  expect(cutSpot({ x: 14999, y: 160, z: -1000 }, 0, CUT_RANGE, high).y).toBe(5000 + 0x300)
})
