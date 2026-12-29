// PHASE 002 (domain) — CAMERA MODE 7, step by step: the pregame card's swing out
// of the map's middle onto the figure-eight, and how the flight looks at its pigs.
// lib/game/mapFlight.ts and the placer it shares, lib/game/placer.ts.
//
// The source is the disasm repo's `turns/pregame-card.md` § Where the camera
// stands before the flight has it, its table worked without the exe's rounding:
// hence the two units allowed.

import { expect, test } from '@playwright/test'

import { drawnPose, stepOn, steppedFrom } from '../src/lib/game/cameraSteps'
import { openCardFlight, openPauseFlight, stepFlight } from '../src/lib/game/mapFlight'
import type { FlightField, MapFlight } from '../src/lib/game/mapFlight'
import { orbitPoint } from '../src/lib/game/mapView'

const PEAK = 5000
/** The first pig too far from the start of the path to end the look early. */
const FIRST = { id: 3, body: { x: -9000, y: 2000, z: 6000 } }
const field = (pigs = [FIRST]): FlightField => ({ pigs, peak: PEAK, ground: () => 0 })

/** The card's flight after `call` calls of the handler; the first picture is the second. */
const atCall = (call: number, over = field()): MapFlight => {
  const view = openCardFlight(over)
  for (let made = 2; made < call; made++) stepFlight(view, over)
  return view
}

const near = (value: number, wanted: number, by = 2): void => {
  expect(Math.abs(value - wanted), `${value} against ${wanted}`).toBeLessThanOrEqual(by)
}

test('the first picture is a third of the way out and up from the map\'s middle', { tag: '@nodata' }, () => {
  const { camera, look, tilt } = atCall(2)
  // exe: 0x4A0B50 with 0x4BD6A8 and 0x4BD6A0, twice (0x49FDC7, 0x49FEAA).
  near(camera.x, 3361)
  near(camera.z, 34)
  near(camera.y, PEAK * 0.36)
  // exe: 0x4A0A70 with 0x4BD68C, a thirteenth a call, out of (0, 0, 0).
  near(look.x, FIRST.body.x * 0.148, 5)
  near(look.y, FIRST.body.y * 0.148, 5)
  near(look.z, FIRST.body.z * 0.148, 5)
  // exe: 0x49FCED and 0x4A0DC7..0x4A0DF1 — 172, 115, 77.
  expect(tilt).toBe(77)
})

test('it swings out onto the path in about a second, the tilt gone', { tag: '@nodata' }, () => {
  // exe: turns/pregame-card.md, the table's rows 5 and 13.
  const fifth = atCall(5)
  near(fifth.camera.x, 6577, 4)
  near(fifth.camera.z, 286, 4)
  near(fifth.camera.y, PEAK * 0.67, 20)
  expect(fifth.tilt).toBe(24)
  const late = atCall(13)
  near(late.look.x, FIRST.body.x * 0.65, 40)
  expect(late.tilt).toBeLessThan(5)
})

test('from then on it trails the path by 350 to 1130', { tag: '@nodata' }, () => {
  const over = field()
  const view = atCall(40, over)
  const behind: number[] = []
  for (let step = 0; step < 683; step++) {
    const { x, z } = orbitPoint(view.bearing)
    stepFlight(view, over)
    behind.push(Math.hypot(view.camera.x - x, view.camera.z - z))
  }
  // exe: turns/pregame-card.md — nearest where the point is slowest.
  near(Math.min(...behind), 350, 20)
  near(Math.max(...behind), 1130, 20)
})

test('the first pig is looked at for 127 calls, the next for 126', { tag: '@nodata' }, () => {
  const over = field([FIRST, { id: 4, body: { x: 12000, y: 0, z: 9000 } }])
  // exe: 0x4A4F37..0x4A4FFC — the count is asked before it is raised, and a
  // change puts it back to 0 ahead of the raise.
  expect(atCall(126, over).watching).toBe(3)
  expect(atCall(127, over).watching).toBe(4)
  const view = atCall(127, over)
  for (let call = 0; call < 125; call++) stepFlight(view, over)
  expect(view.watching).toBe(4)
  stepFlight(view, over)
  expect(view.watching).toBe(3)
})

test('a pig the path comes near is left at once, for the next one far enough', { tag: '@nodata' }, () => {
  const over = field([
    { id: 1, body: { x: 9000, y: 0, z: 0 } },
    { id: 2, body: { x: 8000, y: 0, z: 500 } },
    FIRST
  ])
  // exe: 0x4A4F3C, 0x4A4FE4 — within 4408 on the flat, asked in the first call.
  expect(openCardFlight(over).watching).toBe(3)
})

test('the pause\'s flight begins on the path, looking at its pig', { tag: '@nodata' }, () => {
  // Ours, not the exe's: the `[gap]` in docs/facts/pause.md.
  const { camera, look } = openPauseFlight(field())
  expect(camera).toEqual({ x: 11000, y: PEAK, z: 0 })
  expect(look).toEqual(FIRST.body)
})

test('the picture goes from one step to the next however the time is cut', { tag: '@nodata' }, () => {
  const over = field()
  const whole = steppedFrom(openCardFlight(over))
  const cut = steppedFrom(openCardFlight(over))
  for (let step = 0; step < 10; step++) stepOn(whole, 1, (view) => stepFlight(view, over))
  for (let part = 0; part < 40; part++) stepOn(cut, 0.25, (view) => stepFlight(view, over))
  expect(drawnPose(cut)).toEqual(drawnPose(whole))
  stepOn(cut, 0.5, (view) => stepFlight(view, over))
  const { camera } = drawnPose(cut)
  expect(camera.x).toBe((cut.before.camera.x + cut.now.camera.x) / 2)
})
