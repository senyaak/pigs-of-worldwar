// PHASE 002 (domain) — a planted charge's burning fuse, effect 0x1D. Pure.
//
// Every number below is asserted against the reading in the disasm repo's
// `effects/fuse.md`, `effects/cloud.md` and `library/notes.md`, not against what the
// code came to.

import { test, expect } from '@playwright/test'

import { cloudSize, cloudWidth } from '../src/lib/game/cloud'
import { FUSE_LIFT, FUSE_TRAIL, advanceFuse, beginFuse, fuseOut, fuseSeat } from '../src/lib/game/fuse'

/** A fixed roll, so a run is the same run every time. */
const rolling = (): (() => number) => {
  let seed = 12345
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x80000000
  }
}

/** The seat of a charge that stands. */
const SEAT = { x: 0, y: 0, z: 0 }

/** A roll that always comes up the same: yaw, pitch and speed at their least. */
const lowest = (): number => 0

test('the row: the count, the cone and the colour', { tag: '@nodata' }, () => {
  // exe: effects/fuse.md, 0x48B85C — its id, resolved through the update's map.
  expect(FUSE_TRAIL.id).toBe(0x1d)
  // exe: effects/fuse.md, 0x48B85C — wraps its counter on [+0x6E], which is ten
  // (set at 0x489260).
  expect(FUSE_TRAIL.records).toBe(10)
  // exe: effects/fuse.md, 0x48B85C — aims with out 1, up 2 and the narrow cone
  // (0x48B8B1), then divides all three by four (0x48B8C2).
  expect(FUSE_TRAIL.out).toBe(1)
  expect(FUSE_TRAIL.up).toBe(2)
  expect(FUSE_TRAIL.slowed).toBe(4)
  // exe: effects/fuse.md, 0x48B85C — the sprite size and the pinned age.
  expect(FUSE_TRAIL.size).toBe(4)
  expect(FUSE_TRAIL.heldAt).toBe(0x5a)
  // exe: effects/fuse.md, 0x48B85C — the record it renews keeps the gravity and
  // the colour Init gave it (0x4892C8): gravity 2, and the 0x4000 colour, which is
  // red 15, green 0..14, blue nothing (effects/cloud.md, 0x489839).
  expect(FUSE_TRAIL.gravity).toBe(2)
  expect(FUSE_TRAIL.red).toBe(15)
  expect(FUSE_TRAIL.greens).toBe(15)
  expect(FUSE_TRAIL.blue).toBe(0)
  // exe: effects/fuse.md, 0x432442 — hung 0x3C up the charge.
  expect(FUSE_LIFT).toBe(0x3c)
})

test('every record is its own orange, and keeps it', { tag: '@nodata' }, () => {
  const roll = rolling()
  const fuse = beginFuse(SEAT, roll)
  expect(fuse.colours).toHaveLength(10)
  const first = fuse.colours.map((one) => [...one])
  for (const [r, g, b] of fuse.colours) {
    // exe: effects/cloud.md, 0x489839 — (rand % 15 + 0x1E0) << 5.
    expect(r).toBe(15)
    expect(g).toBeGreaterThanOrEqual(0)
    expect(g).toBeLessThanOrEqual(14)
    expect(b).toBe(0)
  }
  expect(new Set(fuse.colours.map(([, g]) => g)).size, 'they are not all one colour').toBeGreaterThan(1)
  // exe: effects/fuse.md, 0x48B85C — a renewal writes position and velocity, and
  // nothing of the colour word at +0x10.
  for (let frame = 0; frame < 30; frame++) advanceFuse(fuse, SEAT, roll)
  expect(fuse.colours).toEqual(first)
})

test('R1 the flame stands 0x3C straight up off the charge, not on the fuse tip', { tag: '@nodata' }, () => {
  // exe: effects/fuse.md, 0x432447 — kinds 52 and 53 both hang 0x1D with the offset
  // (0, 0x3C, 0) off the charge's position, its body's centre
  // (unit/projectileEffects.spec.ts puts one on a laid charge), and
  // effects/system.md, 0x48A3D0 — the effect stands at the parent's position plus the
  // offset, 60 world units drawn 1:1 (docs/facts/space-and-scale.md). Y-down: up is −.
  const seat = fuseSeat({ x: 1200, y: -404, z: -75 })
  expect(seat).toEqual({ x: 1200, y: -404 - 60, z: -75 })
  // exe: effects/fuse.md, 0x48B892 — a renewed record starts on the effect's position.
  const fuse = beginFuse(seat, lowest)
  advanceFuse(fuse, seat, lowest)
  const { x, y, z } = fuse.blobs[1]
  expect({ x, y, z }).toEqual(seat)
})

test('#807: a record keeps its own place when the charge falls from under it', { tag: '@nodata' }, () => {
  const fuse = beginFuse(SEAT, lowest)
  advanceFuse(fuse, SEAT, lowest)
  // exe: effects/fuse.md, 0x48B892 — only the record renewed is put on the seat; the
  // rest go by their own velocities (0x48A7E0): −16 + 2.
  const fallen = { x: 0, y: 500, z: 0 }
  advanceFuse(fuse, fallen, lowest)
  expect([fuse.blobs[1].y, fuse.blobs[2].y]).toEqual([-14, 500])
})

test('#807: lighting one takes five rolls a record, and the fifth is its green', { tag: '@nodata' }, () => {
  // exe: effects/cloud.md, 0x489740 — the three of an aim (0x489890), one thrown away
  // (0x489839) and `rand() % 15` (0x489855), for each of the ten.
  let taken = 0
  const fuse = beginFuse(SEAT, () => (taken++ % 5 === 4 ? 0.5 : 0.99))
  expect(taken).toBe(50)
  expect(fuse.colours.map(([, green]) => green)).toEqual(Array(10).fill(7))
  // exe: effects/fuse.md § The frame — a frame aims one record, three rolls; its
  // undrawn particle has no jitter.
  taken = 0
  advanceFuse(fuse, SEAT, () => (taken++, 0))
  expect(taken).toBe(3)
  taken = 0
  advanceFuse(fuse, null, () => (taken++, 0))
  expect(taken).toBe(0)
})

test('one record a frame goes back to the seat, in turn', { tag: '@nodata' }, () => {
  const roll = rolling()
  const fuse = beginFuse(SEAT, roll)
  // exe: effects/fuse.md, 0x48B85C — the counter [+0x9C] wrapped on ten, and § The
  // frame, 0x48A5D6 — it has already ticked by the time the arm reads it, so record 1
  // is first.
  for (let frame = 1; frame <= 25; frame++) {
    advanceFuse(fuse, SEAT, roll)
    const renewed = fuse.blobs[frame % 10]
    expect({ x: renewed.x, y: renewed.y, z: renewed.z }).toEqual({ x: 0, y: 0, z: 0 })
    // Everything renewed since has flown, this one alone is on the seat.
    if (frame >= 10) {
      const seated = fuse.blobs.filter((one) => one.x === 0 && one.y === 0 && one.z === 0)
      expect(seated).toHaveLength(1)
    }
  }
})

test('it is thrown UP a narrow cone, at a quarter of the speed', { tag: '@nodata' }, () => {
  const roll = rolling()
  const fuse = beginFuse(SEAT, roll)
  // exe: effects/cloud.md, 0x489890 — the pitch is under 0xC9 of the turn, 44°,
  // and up is twice out here, so a velocity leans at most tan(44°)/2 off the vertical.
  const leanest = Math.tan((44 * Math.PI) / 180) / 2
  const speeds: number[] = []
  for (let frame = 1; frame <= 2000; frame++) {
    advanceFuse(fuse, SEAT, roll)
    const { dx, dy, dz } = fuse.blobs[frame % 10]
    // Y-down: up is negative (lib/game/cloud.ts has the sign).
    expect(dy).toBeLessThan(0)
    // A record's speeds are whole units after the division: one unit of rounding
    // on a vertical of at least eleven is what the slack is for.
    expect(Math.hypot(dx, dz) / -dy).toBeLessThanOrEqual(leanest + 0.15)
    speeds.push(-dy)
  }
  // exe: effects/cloud.md, 0x489890 — 32 · up · f/128 with f 128..255, at the
  // cone's edge cos 44°, then the quarter (effects/fuse.md, 0x48B8C2): 11..31.
  expect(Math.min(...speeds)).toBeGreaterThanOrEqual(11)
  expect(Math.max(...speeds)).toBeLessThanOrEqual(31)
})

test('the frame after it is thrown it has already begun to fall back', { tag: '@nodata' }, () => {
  const fuse = beginFuse(SEAT, lowest)
  // The lowest roll is straight up at the least speed: 32 · 2 · 128/128 = 64, a
  // quarter of it 16 (effects/cloud.md 0x489890, effects/fuse.md 0x48B8C2).
  advanceFuse(fuse, SEAT, lowest)
  expect(fuse.blobs[1]).toEqual({ x: 0, y: 0, z: 0, dx: 0, dy: -16, dz: 0 })
  // exe: effects/cloud.md, 0x48A7E0 — gravity onto the vertical FIRST, then the
  // whole velocity onto the position. Y-down, so -16 + 2 = -14.
  advanceFuse(fuse, SEAT, lowest)
  expect(fuse.blobs[1]).toEqual({ x: 0, y: -14, z: 0, dx: 0, dy: -14, dz: 0 })
})

test('until a record first comes up it only falls', { tag: '@nodata' }, () => {
  // exe: effects/fuse.md, 0x4892C8 — Init passes an up and an out of nothing, so
  // the ten start with no velocity; the step's gravity is all that moves them.
  const fuse = beginFuse(SEAT, lowest)
  expect(fuse.blobs[5]).toEqual({ x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 })
  advanceFuse(fuse, SEAT, lowest)
  expect(fuse.blobs[5]).toEqual({ x: 0, y: 2, z: 0, dx: 0, dy: 2, dz: 0 })
})

test('it never times out, and it does not outlive the charge', { tag: '@nodata' }, () => {
  const fuse = beginFuse(SEAT, lowest)
  // exe: effects/fuse.md, 0x48B85C — the age pinned at 90 after the step, every
  // frame, for as long as the charge stands: far past a cloud's twenty frames.
  for (let frame = 0; frame < 200; frame++) {
    advanceFuse(fuse, SEAT, lowest)
    expect(fuse.age).toBe(0x5a)
    expect(fuse.live).toBe(1)
  }
  // exe: effects/cloud.md, 0x489FA0 — (200 − age) · 4 · 12.5, at the pinned age.
  expect(cloudSize(fuse)).toBe(5500)
  // exe: library/notes.md, § The SIZE unit, _d3d.dll 0x1000F1B4 — the size over the
  // depth alone, a position's focal length the screen's height (0x100076B1, 0x44E0FE), and
  // the quad's whole width (0x1000F292).
  expect(cloudWidth(fuse, 480)).toBeCloseTo(5500 / 480, 5)
  expect(cloudWidth(fuse, 768)).toBeCloseTo(5500 / 768, 5)
  // exe: effects/fuse.md, § The frame, 0x48A607 — parks the effect when the parent
  // has gone, and the arm is gated on that (0x48A9A4), so the step's +5 runs on: 95
  // still draws (effects/cloud.md, the draw's gate under 100) and 100 does not.
  advanceFuse(fuse, null, lowest)
  expect(fuse.age).toBe(95)
  expect(fuseOut(fuse)).toBe(false)
  advanceFuse(fuse, null, lowest)
  expect(fuseOut(fuse)).toBe(true)
  // exe: effects/fuse.md § The frame, 0x486C2F — the effect's one particle, never
  // drawn, was pinned at 90 with them and steps 1 a frame: the effect is there until it
  // reaches 100 (0x48A783, 0x48A796), nine frames after the charge.
  let frames = 2
  while (fuse.live > 0) {
    advanceFuse(fuse, null, lowest)
    frames++
  }
  expect(frames).toBe(9)
})
