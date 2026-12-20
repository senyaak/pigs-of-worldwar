// WHAT THE START-UP LAUNCHER OFFERS AND REMEMBERS (lib/game/launchSettings.ts,
// issue #702 R1). Pure; the box itself is e2e/001/launcher.spec.ts.

import { test, expect } from '@playwright/test'

import { DetailLevel } from '../src/lib/game/detailLevel'
import { DETAIL_LABELS, DISPLAY_MODES, formatLaunch, modeLabel, parseLaunch } from '../src/lib/game/launchSettings'

test('a first start is the first display, 640x480 and High Detail', { tag: '@nodata' }, () => {
  // exe: library/display-mode.md — the defaults set before the file is read:
  // 0x4815F8 and 0x481600 (640, 480), 0x481608 (level 0); a missing file leaves
  // them (0x4819F0).
  expect(parseLaunch(null, 2)).toEqual({ adaptor: 0, mode: { width: 640, height: 480 }, detail: DetailLevel.High })
})

test('the file is the exe’s own line of four letters', { tag: '@nodata' }, () => {
  // exe: library/display-mode.md — `d%d x%d y%d l%d`, 0x4D236C, written 0x481AF0.
  // The install's own file reads `d1 x640 y480 l0`.
  expect(formatLaunch({ adaptor: 1, mode: { width: 640, height: 480 }, detail: DetailLevel.High })).toBe(
    'd1 x640 y480 l0'
  )
  expect(formatLaunch({ adaptor: 0, mode: { width: 1024, height: 768 }, detail: DetailLevel.Low })).toBe(
    'd0 x1024 y768 l2'
  )
})

test('what was chosen is what the next launch opens with', { tag: '@nodata' }, () => {
  // exe: library/display-mode.md — read back by the same four letters, 0x4819B0.
  for (const mode of DISPLAY_MODES) {
    for (const detail of [DetailLevel.High, DetailLevel.Medium, DetailLevel.Low]) {
      const chosen = { adaptor: 1, mode, detail }
      expect(parseLaunch(formatLaunch(chosen), 2)).toEqual(chosen)
    }
  }
})

test('a choice the lists no longer have falls back to their first', { tag: '@nodata' }, () => {
  // exe: library/display-mode.md — an item is selected where it matches the
  // file's, the first one otherwise (0x4817A7..0x4817FC); a file with no `l` is
  // level 0 (frontend/detail-level.md § The setting, 0x481608).
  expect(parseLaunch('d1 x1280 y1024', 1)).toEqual({
    adaptor: 0,
    mode: { width: 640, height: 480 },
    detail: DetailLevel.High
  })
})

test('the lists’ words are the exe’s', { tag: '@nodata' }, () => {
  // exe: library/display-mode.md — the mode line `%dx%dx%dbpp` (0x4D2354) of a
  // 16-bit mode (0x481764), kept only between 640 and 1024 wide and 480 and 768
  // tall (0x48171B..0x48174C).
  expect(DISPLAY_MODES.map(modeLabel)).toEqual(['640x480x16bpp', '800x600x16bpp', '1024x768x16bpp'])
  for (const { width, height } of DISPLAY_MODES) {
    expect(width).toBeGreaterThanOrEqual(640)
    expect(width).toBeLessThanOrEqual(1024)
    expect(height).toBeGreaterThanOrEqual(480)
    expect(height).toBeLessThanOrEqual(768)
  }
  // exe: frontend/detail-level.md § The setting — 0x4D23E8, 0x4D23D8, 0x4D23CC.
  expect([0, 1, 2].map((level: DetailLevel) => DETAIL_LABELS[level])).toEqual([
    'High Detail',
    'Medium Detail',
    'Low Detail'
  ])
})
