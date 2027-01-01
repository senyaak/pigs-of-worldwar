// PHASE 002 — when the name plates are up: the camera's flag and the fade.
//
// `scanner/plates-up.md` in the disasm repo, every number below from it.
// lib/game/platesUp.ts. Pure, no Electron.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import {
  PlateCamera,
  newPlatesUp,
  plateCamera,
  platesSpread,
  stepPlatesUp
} from '../src/lib/game/platesUp'
import type { BattleView, CameraPose, PlatesUp } from '../src/lib/game/platesUp'

const HERE: CameraPose = { x: 100, y: 200, z: 300, yaw: 1000, pitch: 4000 }
const off = (by: Partial<CameraPose>): CameraPose => ({ ...HERE, ...by })

/** One of the exe's pictures, 40 ms, on this view. */
const picture = (plates: PlatesUp, view: BattleView, pose: CameraPose = HERE, dying = false): number => {
  stepPlatesUp(plates, plateCamera(view, dying), pose, FRAME_SECONDS)
  return plates.level
}

/** Plates fully in behind a pig whose camera has settled at `HERE`. */
const settled = (): PlatesUp => {
  const plates = newPlatesUp()
  for (let n = 0; n < 20; n++) picture(plates, 'blade')
  expect(plates.level, 'up behind a camera at rest').toBe(255)
  return plates
}

/** Plates fully out, the camera last seen at `HERE` on a picture it moved. */
const moving = (): PlatesUp => {
  const plates = settled()
  for (let n = 10; n > 0; n--) picture(plates, 'blade', off({ x: 100 + n * 50 }))
  picture(plates, 'blade')
  expect(plates.level, 'down behind a camera on the move').toBe(0)
  return plates
}

test('a camera that stands still brings the plates in over 11 pictures, and one that moves takes them out over 7', { tag: '@nodata' }, () => {
  const plates = moving()
  expect(plates.level).toBe(0)
  // exe: 0x457859..0x457879 — plus 0x19 a picture, capped at 0xFF.
  expect(Array.from({ length: 12 }, () => picture(plates, 'blade'))).toEqual([
    25, 50, 75, 100, 125, 150, 175, 200, 225, 250, 255, 255
  ])
  // exe: 0x457883..0x45789A — minus 0x28, floored at 0.
  let x = 100
  expect(Array.from({ length: 8 }, () => picture(plates, 'blade', off({ x: (x += 5) })))).toEqual([
    215, 175, 135, 95, 55, 15, 0, 0
  ])
})

test('any one of the place, the turn and the tilt changing by a whole unit counts as moving, and less does not', { tag: '@nodata' }, () => {
  // exe: 0x4A0E38..0x4A0E76 — the place in world units and the two angles in
  // 4096ths, all whole numbers, compared for equality.
  for (const by of [{ x: 101 }, { y: 199 }, { z: 301 }, { yaw: 1001 }, { pitch: 3999 }]) {
    const plates = settled()
    expect(picture(plates, 'blade', off(by)), JSON.stringify(by)).toBe(255 - 0x28)
    // …and it stands there now, so the next picture has them back up.
    expect(picture(plates, 'blade', off(by)), JSON.stringify(by)).toBe(255 - 0x28 + 0x19)
  }
  // Nothing between two whole numbers is a pose of the exe's camera.
  const easing = settled()
  expect(picture(easing, 'blade', { x: 100.4, y: 200.6, z: 299.5, yaw: 1000.5, pitch: 3999.4 })).toBe(255)
  // A turn is round: 4095.8 and 0.2 are neighbours.
  const round = settled()
  picture(round, 'map', off({ yaw: 4095.8 }))
  expect(picture(round, 'blade', off({ yaw: 0.2 }))).toBe(255)
})

test('a picture is 40 ms whatever the screen runs at, and a stalled frame is one picture', { tag: '@nodata' }, () => {
  // exe: scale/frame-rate.md, 0x47FC49 — one picture a pass, at most one a step.
  const plates = moving()
  for (let frame = 0; frame < 30; frame++) stepPlatesUp(plates, PlateCamera.Follows, HERE, FRAME_SECONDS / 3)
  expect(plates.level).toBe(250)
  const stalled = moving()
  stepPlatesUp(stalled, PlateCamera.Follows, HERE, 1)
  expect(stalled.level).toBe(0x19)
  stepPlatesUp(stalled, PlateCamera.Follows, HERE, FRAME_SECONDS / 2)
  expect(stalled.level).toBe(0x19)
})

test('a battle opens with the plates up and nothing of them faded in', { tag: '@nodata' }, () => {
  // exe: 0x454819 the flag 1, 0x4547BC the fade 0.
  expect(newPlatesUp()).toMatchObject({ up: true, level: 0 })
})

test('MAP VIEW and the targeting view have the plates up however the camera flies, and do not spread them', { tag: '@nodata' }, () => {
  for (const view of ['map', 'target'] as const) {
    const plates = moving()
    let x = 0
    for (let n = 0; n < 11; n++) picture(plates, view, off({ x: (x += 90) }))
    // exe: 0x4A0E78..0x4A0E9B mode 7, 0x49FCE1 mode 9.
    expect(plates.level, view).toBe(255)
    // exe: 0x459DFD..0x459E14 — both skip the two passes.
    expect(platesSpread(view), view).toBe(false)
  }
  expect(platesSpread('blade')).toBe(true)
})

test('the shot camera, the follow camera, the rifle cam, the barrel cam and the press view a pause cut leave the plates as they were', { tag: '@nodata' }, () => {
  // exe: plates-up.md § Which camera modes run the tail — modes 1, 2, 0x0E and
  // 0x11 call no writer of the flag; and mode 0x10 once a pause has cut it
  // returns before the tail (0x4A36C5, frontend/pause-camera.md).
  for (const view of ['watch', 'strike', 'blast', 'scope', 'barrel', 'pressCut', 'rest'] as const) {
    const up = settled()
    const down = moving()
    let x = 0
    for (let n = 0; n < 5; n++) {
      picture(up, view, off({ x: (x += 90) }))
      picture(down, view, off({ x }))
    }
    expect(up.level, `${view}, up when it took over`).toBe(255)
    expect(down.level, `${view}, down when it took over`).toBe(0)
    // …and standing still does not bring them in either.
    for (let n = 0; n < 5; n++) picture(down, view, off({ x }))
    expect(down.level, `${view}, standing`).toBe(0)
    // Giving the camera back somewhere else reads as a move: the pose compared
    // is the last one a camera that remembers drew.
    expect(picture(up, 'blade', off({ x })), `${view}, handed back`).toBe(255 - 0x28)
    const same = settled()
    picture(same, view, off({ x }))
    expect(picture(same, 'blade'), `${view}, handed back where it was`).toBe(255)
  }
})

test('the turn\'s camera on a pig not dying keeps the plates up, and on a dying one they go as it backs away', { tag: '@nodata' }, () => {
  const living = settled()
  let x = 0
  // exe: 0x4A1C8D — the cut again every step, the flag raised each time.
  for (let n = 0; n < 5; n++) picture(living, 'cut', off({ x: (x += 90) }), false)
  expect(living.level).toBe(255)
  // exe: 0x4A1C7F — a subject in state 6 or more: the cut writes nothing, and
  // every step after it is the tail's (0x4A208B).
  const dying = settled()
  expect(picture(dying, 'cut', off({ x: 500 }), true), 'the cut itself').toBe(255)
  expect(picture(dying, 'backOff', off({ x: 520 }), true)).toBe(215)
  expect(picture(dying, 'backOff', off({ x: 540 }), true)).toBe(175)
  // …and where it has stopped they are back.
  expect(picture(dying, 'backOff', off({ x: 540 }), true)).toBe(200)
})

test('every other camera follows its own motion', { tag: '@nodata' }, () => {
  // exe: plates-up.md § Which camera modes run the tail — modes 0, 4, 0x0A,
  // 0x0D, 0x10, 0x12 and 0x13.
  for (const view of ['chase', 'ride', 'blade', 'lob', 'missile', 'jet', 'jetCut', 'rideJet', 'pursue', 'press', 'throw', 'melee', 'face'] as const) {
    expect(plateCamera(view, false), view).toBe(PlateCamera.Follows)
  }
})
