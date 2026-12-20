// THE SIGHTS OVERLAY the rifle cam and the barrel cam lay over the screen
// (#722). Pure: which shape is up, where the mask's triangles land and where
// the crosshair stands (ui/hud/sights.ts). The canvas is e2e/002/sights-overlay.spec.ts.
//
// `[exe]` in the disasm repo: `library/sights-switches.md` (the HUD's flag up
// in modes 0x0E and 0x11, 0x49F8D6..0x49F8DE, down on leaving them,
// 0x49F87D..0x49F8A9; the overlay 0x457EB0), `library/sights-art.md` (the
// mask `chars\sight.mad` laid at 0x454A40..0x454C1B; `target`) and
// `weapons/fire/barrel-cam-sights.md` (the bars, 0x457EEB..0x457F85).

import { test, expect } from '@playwright/test'

import {
  BAR_WIDTH,
  MASK_RECORDS,
  SIGHT_ARCHIVE,
  SIGHT_MODEL,
  SightsOverlay,
  TARGET_SIZE,
  maskTriangles,
  overlayFor,
  targetCorner
} from '../src/renderer/src/ui/hud/sights'

test('the bars in a building or a vehicle, the mask on foot, nothing outside the sights', { tag: '@nodata' }, () => {
  // exe: 0x457EB5 — nothing while the HUD's flag is down; 0x457ECC..0x457EDD —
  // the acting pig's state 3 (a vehicle) or 4 (a building) takes the bars,
  // anything else the mask.
  expect(overlayFor(false, false)).toBeNull()
  expect(overlayFor(false, true)).toBeNull()
  expect(overlayFor(true, true)).toBe(SightsOverlay.Bars)
  expect(overlayFor(true, false)).toBe(SightsOverlay.Mask)
})

test('the pieces’ sizes are the exe’s, in screen pixels', { tag: '@nodata' }, () => {
  // exe: 0x457EEB..0x457F85 — each bar 0xF0 wide, the screen's height.
  expect(BAR_WIDTH).toBe(240)
  // exe: 0x4CF7B8, 0x4CF7BC — `target` 48 by 48.
  expect(TARGET_SIZE).toBe(48)
  // exe: 0x454A2C, 0x454C0B..0x454C1B — 46 records of the model's faces.
  expect(MASK_RECORDS).toBe(46)
  // exe: 0x4CF974 — `chars\sight.mad`, whose one model is `hole`
  // (`library/sights-mask.py`).
  expect(SIGHT_ARCHIVE.toLowerCase()).toBe('chars/sight.mad')
  expect(SIGHT_MODEL).toBe('hole')
})

test('a mask corner lands at z × 0.8 + W/2 across and y × 0.8 + H/2 − 9 down', { tag: '@nodata' }, () => {
  // One triangle, x 5 as every vertex of `hole` is.
  const positions = new Float32Array([5, 100, 50, 5, -200, -400, 5, 0, 0])
  // exe: 0x454A63..0x454A7B (0.8, the double 0x4BC808; W/2) and
  // 0x454A87..0x454AA9 (H/2 less 9.0, the double 0x4BC810).
  expect(maskTriangles(positions, 640, 480)).toEqual([
    [
      [360, 311],
      [0, 71],
      [320, 231]
    ]
  ])
  // The same model at another size: the same pixel offsets from the centre.
  const [[a]] = maskTriangles(positions, 1024, 768)
  expect(a).toEqual([552, 455])
})

test('the mask lays no more than its 46 records', { tag: '@nodata' }, () => {
  const positions = new Float32Array(9 * 50)
  // exe: 0x454C0B..0x454C1B — the loop stops at the 46th record.
  expect(maskTriangles(positions, 640, 480)).toHaveLength(46)
})

test('the crosshair is centred: W/2 − 24, H/2 − 24', { tag: '@nodata' }, () => {
  // exe: library/dashboard-anchors.md, 0x454641..0x454675.
  expect(targetCorner(640, 480)).toEqual({ x: 296, y: 216 })
  expect(targetCorner(1024, 768)).toEqual({ x: 488, y: 360 })
})
