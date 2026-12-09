// The computer's walk, frame by frame, and the advance that picks where a walk
// to shoot ends. Pure, no Electron.
//
// Every number asserted is the exe's, read in `ai/walk.md` § The walk:
// 0x444920 and § The choosers, and cited beside it.

import { test, expect } from '@playwright/test'

import { startWalk, stepWalk, walkStep } from '../src/lib/game/computerWalk'
import { GRID_FIRST, GRID_LAST, MINE, REACHED, WALL, emptyGrid, wordOf } from '../src/lib/game/searchGrid'
import { createPathObject } from '../src/lib/game/pathSearch'
import { passesBounds } from '../src/lib/game/walkPatch'
import { stillClock } from '../src/lib/game/searchClock'
import { advancePoint } from '../src/lib/game/shotWalk'

const STEP = 52

test('far from the waypoint and facing it: full speed, no turn', { tag: '@nodata' }, () => {
  const walk = startWalk([{ x: 0, z: 2000 }])
  // exe: ai/walk.md § The walk, step 6 — e capped at the step, byte 1 =
  // 0xFF − 127, which the handler halves and negates to 64 (0x492829..
  // 0x492865, 0x492D70..0x492D81): the keys' own 64.
  expect(stepWalk(walk, { x: 0, z: 0, heading: 0 }, 1, STEP)).toEqual({ there: false, walk: 64, turn: 0 })
})

test('inside the last step before the waypoint it slows', { tag: '@nodata' }, () => {
  const walk = startWalk([{ x: 0, z: 40 }])
  // exe: 0x444C22..0x444C53 — e = 40 − 1 = 39, k = 39 × 127 / 52 = 95, and
  // ⌈95 / 2⌉ = 48 reaches `Pig::Walk`.
  expect(stepWalk(walk, { x: 0, z: 0, heading: 0 }, 1, STEP)).toEqual({ there: false, walk: 48, turn: 0 })
})

test('the next leg far off its facing: it turns on the spot, at the most', { tag: '@nodata' }, () => {
  const walk = startWalk([{ x: 0, z: -2000 }])
  // exe: 0x444BBD..0x444BF5 — |d| > 0x80 turns only, byte 0 at 0x80, halved
  // twice to 32 a frame (0x492D84..0x492DA1), the keys' own cap.
  const step = stepWalk(walk, { x: 0, z: 0, heading: 0 }, 1, STEP)
  expect(step).toEqual({ there: false, walk: 0, turn: -32 })
})

test('a small error is walked on; a middling one is turned out first', { tag: '@nodata' }, () => {
  // 0x30 of 4096 off: walked on, the turn d / 4 (0x444BFA..0x444C0E).
  const small = ((0x30 + 0.5) / 4096) * 2 * Math.PI
  const walking = stepWalk(startWalk([{ x: 0, z: 2000 }]), { x: 0, z: 0, heading: small }, 1, STEP)
  expect(walking).toEqual({ there: false, walk: 64, turn: 12 })
  // 0x50 off is past 0x40: turned only.
  const middling = ((0x50 + 0.5) / 4096) * 2 * Math.PI
  const turning = stepWalk(startWalk([{ x: 0, z: 2000 }]), { x: 0, z: 0, heading: middling }, 1, STEP)
  expect(turning).toEqual({ there: false, walk: 0, turn: 20 })
  // …and within 64 of the waypoint (radius off) 0x30 is turned out too
  // (0x444C14..0x444C1C).
  const close = stepWalk(startWalk([{ x: 0, z: 50 }]), { x: 0, z: 0, heading: small }, 1, STEP)
  expect(close).toEqual({ there: false, walk: 0, turn: 12 })
})

test('within the radius + 15 the next waypoint is taken; past the last, there', { tag: '@nodata' }, () => {
  const walk = startWalk([
    { x: 0, z: 10 },
    { x: 0, z: 2000 }
  ])
  // exe: 0x444B3E — `cmp edi, 0xF`: 10 − 1 is within.
  const first = stepWalk(walk, { x: 0, z: 0, heading: 0 }, 1, STEP)
  expect(first.there).toBe(false)
  expect(walk.next).toBe(1)
  const last = stepWalk(walk, { x: 0, z: 1990, heading: 0 }, 1, STEP)
  expect(last).toEqual({ there: true })
})

test('five frames without headway end the walk where the pig stands', { tag: '@nodata' }, () => {
  const walk = startWalk([{ x: 0, z: 2000 }])
  const pig = { x: 0, z: 0, heading: 0 }
  // exe: 0x444C51..0x444C8A — a frame not nearer than the best adds one and
  // resets the best, so the next frame always counts as nearer: standing
  // still, the count goes up every other frame, and the frame after the
  // fifth answers "there".
  const answers: boolean[] = []
  for (let frame = 0; frame < 12; frame++) answers.push(stepWalk(walk, pig, 1, STEP).there)
  expect(answers.indexOf(true)).toBe(11)
})

test('the walk step is the stride, cut by wounds', { tag: '@nodata' }, () => {
  // exe: 0x46A9B0 — grant × 64 / 16; two thirds at 0xC80 (25 points) or
  // less, a third at 0x500 (10 points) or less.
  expect(walkStep(13, 50)).toBe(52)
  expect(walkStep(15, 50)).toBe(60)
  expect(walkStep(13, 25)).toBe(34)
  expect(walkStep(13, 10)).toBe(17)
})

test('the advance on a longer path takes the waypoint 2n/3 from the target', { tag: '@nodata' }, () => {
  // The self-test's wall (unit/pathSearch.spec.ts): the path found is
  // (20, 20) -> (22, 20) -> (22, 30) -> (26, 21), three legs.
  const grid = emptyGrid()
  for (let tz = GRID_FIRST; tz <= GRID_LAST; tz++) {
    for (let tx = GRID_FIRST; tx <= GRID_LAST; tx++) {
      const rim = tx === GRID_FIRST || tx === GRID_LAST || tz === GRID_FIRST || tz === GRID_LAST
      grid.words[wordOf(tx, tz)] = rim ? MINE : REACHED
    }
  }
  for (let z = 14; z <= 26; z++) grid.words[wordOf(23, z)] = WALL
  const start = { x: 20 * 512 + 100, z: 20 * 512 + 300 }
  // The walk's patch on (lib/game/walkPatch.ts): the search runs.
  const paths = createPathObject(grid, start, () => [], stillClock, passesBounds)
  const target = { x: 26 * 512 + 256 - 0x4000, y: 0, z: 21 * 512 + 256 - 0x4000, health: 50 }
  // exe: ai/walk.md § The choosers, 0x447F4A..0x447F81 — the waypoint
  // ⌊2·3/3⌋ = 2 counted from the target: the corner at tile (22, 20).
  const point = advancePoint(paths, { x: start.x - 0x4000, z: start.z - 0x4000 }, target, null)
  expect(point).toEqual({ x: 22 * 512 + 256 - 0x4000, z: 20 * 512 + 256 - 0x4000 })
})
