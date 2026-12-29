// PHASE 002 (domain): the acting pig at the map's limit. Its step is cut to the line on x
// and on z, each by itself, and refused only with neither left (`terrain/boundary.md` in
// the disasm repo; `Pig::UpdateMovement` 0x46B461..0x46B494, `Pig::TryMove`
// 0x478D40..0x478DC9).

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { ANIM, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import { terrain } from './fixture'

/** Heading 0 faces +z; forward is (sin h, cos h). */
const EAST = Math.PI / 2
const NORTH_EAST = Math.PI / 4
const flat = terrain(() => 0)
/** A healthy grunt's step in one of the exe's frames (`movement/walk-speed.md`). */
const STEP = 52
/** What of it a pig at 45 degrees to the line keeps. */
const ALONG = STEP * Math.SQRT1_2

const frames = (state: LocomotionState, count: number, field: Obstruction = NO_OBSTACLES, walk = 1): void => {
  for (let k = 0; k < count; k++) updateLocomotion(state, flat, { walk, turn: 0, jump: false }, FRAME_SECONDS, field)
}

/** Something 64 high, wherever `at` says. */
const low = (at: (x: number, z: number) => boolean): Obstruction => ({
  ...NO_OBSTACLES,
  blocks: (x, z, footY, reach) => at(x, z) && footY - reach > -64,
  standOn: (x, z, footY, reach) => (at(x, z) && footY - reach <= -64 ? -64 : null)
})

test('R1 WHEN a pig walks over the limit at a slant THEN it slides on along it', { tag: '@nodata' }, () => {
  // exe: 0x46B461..0x46B494: each axis is cut by itself, on all four sides.
  for (const side of [1, -1]) {
    for (const way of [1, -1]) {
      const onX = createLocomotion(flat, side * (WORLD_LIMIT - 20), 0, Math.atan2(side, way))
      frames(onX, 1)
      expect(onX.x, 'the first step goes up to the line').toBe(side * WORLD_LIMIT)
      expect(onX.z).toBeCloseTo(way * ALONG, 6)
      frames(onX, 4)
      expect(onX.x).toBe(side * WORLD_LIMIT)
      expect(onX.z).toBeCloseTo(way * 5 * ALONG, 6)
      expect(onX.clip).toBe(ANIM.RUN)
      const onZ = createLocomotion(flat, 0, side * WORLD_LIMIT, Math.atan2(way, side))
      frames(onZ, 5)
      expect(onZ.z).toBe(side * WORLD_LIMIT)
      expect(onZ.x).toBeCloseTo(way * 5 * ALONG, 6)
    }
  }
})

test('R1: in the engine’s own steps it goes as far, and backwards too', { tag: '@nodata' }, () => {
  // Twelve of the engine's steps are five frames of the exe (docs/facts/time.md).
  const fine = createLocomotion(flat, WORLD_LIMIT - 20, 0, NORTH_EAST)
  for (let k = 0; k < 12; k++) updateLocomotion(fine, flat, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, NO_OBSTACLES)
  expect(fine.x).toBe(WORLD_LIMIT)
  expect(fine.z).toBeCloseTo(5 * ALONG, 6)
  // Backwards a grunt goes 26 a frame (0x46AA1A).
  const back = createLocomotion(flat, WORLD_LIMIT, 0, NORTH_EAST + Math.PI)
  frames(back, 5, NO_OBSTACLES, -1)
  expect(back.x).toBe(WORLD_LIMIT)
  expect(back.z).toBeCloseTo((5 * ALONG) / 2, 6)
})

test('R2 WHEN a pig walks straight at the limit THEN it stops on the line, running on the spot', { tag: '@nodata' }, () => {
  for (const heading of [0, EAST, Math.PI, -EAST]) {
    const [ax, az] = [Math.round(Math.sin(heading)), Math.round(Math.cos(heading))]
    const s = createLocomotion(flat, ax * (WORLD_LIMIT - 60), az * (WORLD_LIMIT - 60), heading)
    frames(s, 10)
    // exe: 0x478DA3..0x478DD2; the refused step goes on to its clip (0x46B76E, 0x46C35C).
    expect(s.x, `heading ${heading}`).toBeCloseTo(ax * WORLD_LIMIT, 6)
    expect(s.z, `heading ${heading}`).toBeCloseTo(az * WORLD_LIMIT, 6)
    // …asked from a stand on the line as well.
    const stood = createLocomotion(flat, ax * WORLD_LIMIT, az * WORLD_LIMIT, heading)
    frames(stood, 1)
    expect([stood.x, stood.z]).toEqual([ax * WORLD_LIMIT, az * WORLD_LIMIT])
    expect(stood.clip).toBe(ANIM.RUN)
  }
  // In the corner a slant is straight at it.
  const corner = createLocomotion(flat, WORLD_LIMIT, WORLD_LIMIT, NORTH_EAST)
  frames(corner, 5)
  expect([corner.x, corner.z]).toEqual([WORLD_LIMIT, WORLD_LIMIT])
})

test('R3 WHEN what is left of the step is barred THEN it steps up, goes round or stands', { tag: '@nodata' }, () => {
  const start = (): LocomotionState => createLocomotion(flat, WORLD_LIMIT, 90, NORTH_EAST)
  // exe: 0x478DDE..0x47956C, all of it asked of the spot the cut left: (12288, 126).
  const up = start()
  frames(up, 1, low((_x, z) => z > 100))
  expect(up.x).toBe(WORLD_LIMIT)
  expect(up.z).toBeCloseTo(90 + ALONG, 6)
  expect(up.y).toBe(-64)
  // Clear 73 to its left, back inside: 8 that way, 5 and 5 (0x4793F4). The right is past
  // the line, and so shut (0x4791A9).
  const round = start()
  frames(round, 1, { ...NO_OBSTACLES, blocks: (x, z) => z > 100 && x > WORLD_LIMIT - 60 })
  expect(round.x).toBeCloseTo(WORLD_LIMIT - 5, 6)
  expect(round.z).toBeCloseTo(95, 6)
  const shut = start()
  frames(shut, 5, { ...NO_OBSTACLES, blocks: (_x, z) => z > 100 })
  expect([shut.x, shut.z]).toEqual([WORLD_LIMIT, 90])
})

test('R3: the look ahead is not cut: clear past the line, the step along it is taken', { tag: '@nodata' }, () => {
  // Something on the line from 100 on, ending 20 past it; the look is 45 past it.
  const s = createLocomotion(flat, WORLD_LIMIT, 90, NORTH_EAST)
  frames(s, 1, { ...NO_OBSTACLES, blocks: (x, z) => z > 100 && x < WORLD_LIMIT + 20 })
  // exe: 0x46AB36..0x46AC1B asks of the whole 64, 0x46B499..0x46B52C moves.
  expect(s.x).toBe(WORLD_LIMIT)
  expect(s.z).toBeCloseTo(90 + ALONG, 6)
})

test('a pig the limit stops keeps its height, whatever low thing stands over its spot', { tag: '@nodata' }, () => {
  for (const [what, far] of [
    // The look past it: the step is the free one, onto the ground (0x46B499..0x46B52C).
    ['the look clear', 30],
    // The look in it: `TryMove` answers before it sweeps (0x478DCB).
    ['the look met', 100]
  ] as const) {
    const s = createLocomotion(flat, WORLD_LIMIT, 0, EAST)
    const field = low((x) => x > WORLD_LIMIT - 10 && x < WORLD_LIMIT + far)
    frames(s, 3, field)
    expect(s.x, what).toBe(WORLD_LIMIT)
    expect(s.y, what).toBeCloseTo(0, 9)
    frames(s, 2, field, 0)
    expect(s.y, `${what}, then standing`).toBeCloseTo(0, 9)
  }
})

test('UNCHANGED: a pig the limit does not hold walks over it, and one outside walks on', { tag: '@nodata' }, () => {
  // exe: `terrain/boundary.md`, 0x478D29..0x478D3A and 0x46B452..0x46B45F: the acting pig
  // alone, and not in mode 13.
  for (const x of [WORLD_LIMIT - 20, WORLD_LIMIT + 300]) {
    const s = createLocomotion(flat, x, 0, NORTH_EAST)
    s.heldAtLimit = false
    frames(s, 5)
    expect(s.x).toBeCloseTo(x + 5 * ALONG, 6)
    expect(s.z).toBeCloseTo(5 * ALONG, 6)
  }
})
