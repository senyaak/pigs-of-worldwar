// Which of its three shades the frontend writes a line in
// (lib/game/textShade.ts).

import { test, expect } from '@playwright/test'

import { Shade, shadeOf } from '../src/lib/game/textShade'

test('a colour picks its shade by its mean: under 50 dark, over 100 light', { tag: '@nodata' }, () => {
  // exe: frontend/words-and-boxes.md, 0x4317ED..0x43181A — the mean of the
  // three, truncated; < 50 the dark atlas, > 100 the light one.
  expect(shadeOf([80, 80, 45])).toBe(Shade.Plain)
  expect(shadeOf([120, 120, 75])).toBe(Shade.Lit)
  expect(shadeOf([30, 30, 25])).toBe(Shade.Dark)
  expect(shadeOf([50, 50, 50])).toBe(Shade.Plain)
  expect(shadeOf([100, 100, 102])).toBe(Shade.Plain)
  expect(shadeOf([101, 101, 101])).toBe(Shade.Lit)
  expect(shadeOf([49, 50, 50])).toBe(Shade.Dark)
})
