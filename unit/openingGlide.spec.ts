// PHASE 002 (domain) — CAMERA MODE 3 WITHOUT THE SNAP: the glide from the map's
// middle onto a pig under its canopy. lib/game/openingGlide.ts.
//
// Every number is the output of the disasm repo's `parachute/opening-camera.py`,
// which replays the arm 0x4A1C99..0x4A1E5E and the placer 0x4A0B50 in the exe's
// integers on flat ground; the descent is the script's own.

import { expect, test } from '@playwright/test'

import { HAND_LOOK, NO_LOOK } from '../src/lib/game/handLook'
import { openOpeningGlide, stepOpeningGlide } from '../src/lib/game/openingGlide'
import type { GlideSubject, OpeningGlide } from '../src/lib/game/openingGlide'
import type { GroundAt } from '../src/lib/game/pressCamera'

const flat: GroundAt = () => 0

/** The exe's yaw 0, +x, as a heading. */
const ALONG_X = Math.PI / 2

/** The glide after each step of the replay's drop, from the second on. */
const replay = (marker: { x: number; z: number }, lift: number, steps: number): Map<number, OpeningGlide> => {
  let y = 160 + lift
  let speed = 0
  const subject = (): GlideSubject => ({
    body: { x: marker.x, y, z: marker.z },
    heading: ALONG_X,
    fallen: false,
    inside: false,
    hanging: y > 160
  })
  const fall = (): void => {
    if (y <= 160) return
    speed += (50 - speed) / 51
    speed -= speed / 128
    y = Math.max(160, y - speed)
  }
  fall()
  const view = openOpeningGlide(subject(), flat, HAND_LOOK)
  const seen = new Map([[2, { ...view }]])
  for (let step = 3; step <= steps; step++) {
    fall()
    stepOpeningGlide(view, subject(), flat)
    seen.set(step, { ...view })
  }
  return seen
}

test('it sweeps to the front of the pig, comes down with it and backs away', { tag: '@nodata' }, () => {
  const seen = replay({ x: 4000, z: 3000 }, 3072, 134)
  // exe: parachute/opening-camera.py — step, x, height, z, the extra, the tilt.
  const rows = [
    [2, 1396, 1648, 985, 50, 77],
    [3, 1980, 2019, 1348, 75, 52],
    [5, 2854, 2390, 1851, 125, 24],
    [10, 3957, 2425, 2253, 250, 5],
    [15, 4718, 2609, 2393, 375, 3],
    [25, 5402, 2992, 2883, 625, 3],
    [50, 6091, 2631, 2995, 1250, 3],
    [100, 7341, 1154, 2997, 2500, 3],
    // …and once the pig is down it comes no closer again.
    [134, 8000, 772, 2997, 3025, 3]
  ]
  for (const [step, x, y, z, extra, tilt] of rows) {
    const view = seen.get(step)
    if (view === undefined) throw new Error(`step ${step} was not made`)
    for (const [axis, wanted] of [['x', x], ['y', y], ['z', z]] as const) {
      expect(Math.abs(view.camera[axis] - wanted), `step ${step}, ${axis} ${view.camera[axis]} against ${wanted}`).toBeLessThanOrEqual(4)
    }
    expect([view.extra, view.tilt], `step ${step}`).toEqual([extra, tilt])
  }
})

const HANGING: GlideSubject = {
  body: { x: 4000, y: 3000, z: 3000 },
  heading: ALONG_X,
  fallen: false,
  inside: false,
  hanging: true
}

test('out of the pregame card it looks straight at the pig from the first picture', { tag: '@nodata' }, () => {
  const { camera, look, tilt } = openOpeningGlide(HANGING, flat, NO_LOOK)
  expect(look).toEqual(HANGING.body)
  // exe: 0x4A4D5E — the flight's own look above its pig is none.
  expect(tilt).toBe(0)
  // exe: 0x49F7C4..0x49F86F — two steps out of (0, 0, 0).
  expect(Math.hypot(camera.x, camera.z)).toBeLessThan(2500)
})

test('after a pause it is cut in front of the pig every step, still backing away', { tag: '@nodata' }, () => {
  const view = openOpeningGlide(HANGING, flat, NO_LOOK)
  view.held = true
  for (const extra of [50, 75, 100]) {
    stepOpeningGlide(view, HANGING, flat)
    // exe: 0x4A1AC4..0x4A1C8D, 0x4A1E50 — 1000 and the extra out on its nose's
    // side, 300 over the body.
    expect(view.camera).toEqual({ x: 5000 + extra, y: 3300, z: 3000 })
  }
})
