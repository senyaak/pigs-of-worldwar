// PHASE 002 (domain) — the scope's zoom: the creep, the limit the ray sets, what a
// zoom magnifies, and the aim step past ×4. Pure.
//
// Read in `weapons/fire/scope-zoom-limit.md` (the disasm repo, disasm#467):
// `AddZoom` 0x44F790 adds 32 a frame and holds the zoom to 0x4A0550's answer, −1
// taken as 0x1000 and nothing else bounding it. `afSetZoom` in `Data/_d3d.dll`
// (`library/notes.md` § `afSetZoom`) turns a zoom into a target focal over the 15
// at rest, and the library glides the live focal toward it. The numbers are
// printed by `scope-zoom-limit.py`, which runs `AddZoom` and the dll's own
// `afSetZoom` through tools/xemu.py.

import { test, expect } from '@playwright/test'

import { NOTHING_HIT } from '../src/lib/game/scopeRay'
import { NO_PAIRS } from '../src/lib/game/controls'
import { createSights } from '../src/lib/game/sights'
import { STILL_STICK } from '../src/lib/game/stick'
import { SKILL } from '../src/lib/game/skills'
import {
  FOCAL_REST,
  ZOOM_FULL,
  createZoom,
  magnification,
  targetFocal,
  updateZoom,
  zoomedStep
} from '../src/lib/game/zoom'
import type { ZoomState } from '../src/lib/game/zoom'
import { FIELD_OF_VIEW, magnifiedFieldOfView } from '../src/renderer/src/three/fieldOfView'

/** The zoom frame by frame against one answer, from `start`: what each frame
 * leaves it at (the script's `frames`). */
const frames = (answer: number, count: number, start = 0): number[] => {
  const zoom: ZoomState = { ...createZoom(), value: start }
  const out: number[] = []
  for (let frame = 0; frame < count; frame++) {
    updateZoom(zoom, 1, true, answer)
    out.push(zoom.value)
  }
  return out
}

test('R1 WHEN down the sights with nothing in the line THEN it creeps 32 a frame and stops at ×4 after 128 frames', { tag: '@nodata' }, () => {
  // measured: scope-zoom-limit.py § 1 — answer −1: frame 127 hands 0xFE0, frame 128
  // 0x1000, and it stays (0x44F79E: −1 is 0x1000; the step 0x20, 0x495E5F).
  const z = frames(NOTHING_HIT, 200)
  expect(z[0]).toBe(32)
  expect(z[126]).toBe(0xfe0)
  expect(z[127]).toBe(0x1000)
  expect(z[199]).toBe(0x1000)
  // measured: scope-zoom-limit.py § 5 — afSetZoom(4096) sets a target of 60: ×4.
  expect(targetFocal(ZOOM_FULL) / FOCAL_REST).toBe(4)
})

test.describe('R2 a body in the line stops the zoom at its distance, past ×4 if it is farther', () => {
  test('WHEN the ray answers a distance THEN the zoom stops there, above 0x1000 as well', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 1 — answer 1500 stops at 1500 after 47 frames;
    // 7000 at 7000 after 219 (0x44F7BC, the only bound); 0 hands 0.
    const near = frames(1500, 100)
    expect(near.indexOf(1500) + 1).toBe(47)
    expect(near[99]).toBe(1500)
    const far = frames(7000, 300)
    expect(far.indexOf(7000) + 1).toBe(219)
    expect(far[299]).toBe(7000)
    expect(frames(0, 1)).toEqual([0])
  })

  test('WHEN the sights swing onto a nearer body THEN the zoom is pulled back to it at once', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 1 — zoom 5000, answer 1000: the next frame hands
    // 1000.
    expect(frames(1000, 1, 5000)).toEqual([1000])
  })

  test('WHEN a zoom is set THEN it magnifies (15 + trunc(45 z / 4096)) / 15', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 5 — afSetZoom's targets (dll 0x1000FB60..
    // 0x1000FB7C): 1024 → 26 (×1.73), 1499 → 31, 1999 → 36, 2048 → 37 (×2.47), 2912 →
    // 46, 3216 → 50, 4096 → 60 (×4), 5999 → 80, 8099 → 103, 8192 → 105 (×7).
    const table: [number, number][] = [
      [1024, 26],
      [1499, 31],
      [1999, 36],
      [2048, 37],
      [2912, 46],
      [3216, 50],
      [4096, 60],
      [5999, 80],
      [8099, 103],
      [8192, 105]
    ]
    for (const [z, target] of table) expect(targetFocal(z), `zoom ${z}`).toBe(target)
  })

  test('WHEN the target moves THEN the live focal glides a third of the gap a frame, and one when that is nothing', { tag: '@nodata' }, () => {
    // exe: library/notes.md § afSetZoom — dll 0x100066DC..0x10006702: the gap times
    // 0.333 (0x100200E0), truncated (0x10014210); a step of nothing is ±1.
    const zoom: ZoomState = { value: 0x1000 - 32, live: FOCAL_REST, owed: 0 }
    const lives: number[] = []
    for (let frame = 0; frame < 12; frame++) {
      updateZoom(zoom, 1, true, NOTHING_HIT)
      lives.push(zoom.live)
    }
    // Toward 60: +14, +10, +6, +4, +3, +2, +1, +1, +1, then 0.999 truncates to
    // nothing and one is taken, twice.
    expect(lives).toEqual([29, 39, 45, 49, 52, 54, 55, 56, 57, 58, 59, 60])
    expect(magnification(zoom)).toBe(4)
    // …and pulled back to 1000 the target falls to 25 at once; the view follows by
    // thirds, 60 → 49.
    updateZoom(zoom, 1, true, 1000)
    expect(zoom.value).toBe(1000)
    expect(zoom.live).toBe(49)
  })

  test('WHEN the engine steps in pieces of a frame THEN the focal glides once a whole frame has gone by', { tag: '@nodata' }, () => {
    // exe: library/notes.md § afSetZoom — the glide is Begin2D's, once a drawn frame
    // (dll 0x10006696); the battle steps 40 ms frames (scale/frame-rate.md, 0x48F02B),
    // and the engine may hand them in pieces. Five steps of 0.4 frames, from 15 toward
    // 60: the glide runs at the third and the fifth, 15 → 29 → 39 (as the glide above).
    const zoom: ZoomState = { value: 0x1000 - 32, live: FOCAL_REST, owed: 0 }
    const lives: number[] = []
    for (let step = 0; step < 5; step++) {
      updateZoom(zoom, 0.4, true, NOTHING_HIT)
      lives.push(zoom.live)
    }
    expect(lives).toEqual([15, 15, 29, 29, 39])
  })

  test('WHEN the sights are let go THEN the zoom is none and the view ×1 on the next frame', { tag: '@nodata' }, () => {
    // exe: library/sights-switches.md § afResetZoom — 15 into the live focal and the
    // target both (dll 0x1000FB90..0x1000FB9F); the zoom 0 (0x44F7F0(0), 0x492907).
    const zoom: ZoomState = { value: 7000, live: 98, owed: 0.5 }
    updateZoom(zoom, 1, false, 7000)
    expect(zoom).toEqual({ value: 0, live: FOCAL_REST, owed: 0 })
    expect(magnification(zoom)).toBe(1)
  })

  test('WHEN the view magnifies four times THEN it is 14.25° tall', { tag: '@nodata' }, () => {
    // exe: library/projection.md — the focal `base × live/15` (dll 0x10006709..
    // 0x10006731); at afSetZoom(0x1000) "2·atan(1/8) = 14.25° tall".
    expect(magnifiedFieldOfView(FIELD_OF_VIEW, 4)).toBeCloseTo(14.25, 2)
    expect(magnifiedFieldOfView(FIELD_OF_VIEW, 1)).toBeCloseTo(FIELD_OF_VIEW, 12)
  })

  test('WHEN the rifle is down the sights THEN the sights hold the zoom to the ray they are handed', { tag: '@nodata' }, () => {
    // exe: weapons/fire/sniper-magnification.md, 0x495E64..0x495E75 — the rifle's arm
    // calls AddZoom each frame; scope-zoom-limit.py § 1, answer 1500.
    const sights = createSights()
    sights.rearm(SKILL.SNIPER_RIFLE)
    sights.setHeld(true)
    const frame = { holding: SKILL.SNIPER_RIFLE, mayAct: true, firing: false, turning: 0, walkKeys: false, pairs: NO_PAIRS, stick: STILL_STICK, delta: 1 / 25, ray: 1500 }
    for (let step = 0; step < 100; step++) sights.advance(frame)
    expect(sights.zoom() * ZOOM_FULL).toBe(1500)
    // …a far body lets it past ×4: afSetZoom(7000) is 15 + 76 = 91.
    for (let step = 0; step < 300; step++) sights.advance({ ...frame, ray: 7000 })
    expect(sights.magnify()).toBe(91 / 15)
  })
})

test('R6 WHEN past ×4 THEN the sights turn no slower than at ×4', { tag: '@nodata' }, () => {
  // exe: weapons/fire/scope-zoom-limit.md § The cap — `((0x1000 − zoom) × speed) >> 12`
  // goes negative past 0x1000 and every step takes its floor first (the base step at
  // 0x495BA0, 0x495C56, 0x495D2D, 0x495DFA; `cmp`, `jge`, signed).
  const at = (value: number, step: number): number => zoomedStep({ value, live: FOCAL_REST, owed: 0 }, step, 1)
  expect(at(0x1000, 16)).toBe(1)
  expect(at(6000, 16)).toBe(at(0x1000, 16))
  expect(at(8192, -16)).toBe(at(0x1000, -16))
  expect(at(8192, -16)).toBe(-1)
})
