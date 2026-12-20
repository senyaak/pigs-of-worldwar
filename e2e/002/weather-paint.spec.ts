// PHASE 002 — THE SNOW AND RAIN ONLY LIGHTEN, AND BY THE EXE'S GREYS (#724).
//
// `[exe]` sky/snow-rain.md § The colour and the blend: each flake's quad is
// drawn with SRCBLEND and DESTBLEND both ONE (dll 0x1000EB32..0x1000EB4F), its
// texture MODULATEd by a grey per layer — snow `(8 − phase) × 8`
// (0x45010A..0x450115), rain `128 − 10 × phase` (0x44FD30, 0x44FD5E..0x44FD67)
// — so a flake ADDS `texel × g / 255` and never darkens anything. The art's
// glyphs are grey 148..206, so snow's nearest layer adds at most about 52 of
// 255 and rain's about 103.
//
// THE PAINT CHECK (docs/testing.md): the battle is paused, and the same frozen
// look through the battle's own camera is drawn with the field and without it,
// with no frame between. Read over a grid of the whole picture: no channel of
// any pixel is darker with the field, some pixels are lighter, and the most any
// pixel gains is within the kind's nearest grey — snow's well under rain's.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { openBattle } from '../load'
import { swapMap } from '../controller'
import type { DebugHooks } from '../../src/renderer/src/input/pow'

/** What the field did to the picture. */
interface Change {
  kind: string | null
  /** Channels that came out darker with the field than without. */
  darker: number
  /** Pixels that came out lighter. */
  lighter: number
  /** The most any channel of any pixel gained. */
  most: number
}

/** Every other pixel of the picture, both ways. */
const withAndWithout = (page: Page): Promise<Change> =>
  page.evaluate(() => {
    const { debug, battle } = (
      window as unknown as { pow: { debug: DebugHooks; battle: { pause(wanted?: boolean): boolean } } }
    ).pow
    battle.pause(true)
    const eye = debug.camera()
    const look = debug.facing()
    const at = { x: eye.x + look.x * 1000, y: eye.y + look.y * 1000, z: eye.z + look.z * 1000 }
    const { width, height } = debug.lensFrom(eye, at)
    const spots: [number, number][] = []
    for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) spots.push([x, y])
    debug.paintWeather(true)
    const lit = debug.pixelsFrom(eye, at, spots)
    debug.paintWeather(false)
    const bare = debug.pixelsFrom(eye, at, spots)
    debug.paintWeather(true)
    battle.pause(false)
    let darker = 0
    let lighter = 0
    let most = 0
    lit.forEach((pixel, n) => {
      let gained = false
      pixel.forEach((channel, c) => {
        const gain = channel - bare[n][c]
        if (gain < 0) darker++
        if (gain > 0) gained = true
        most = Math.max(most, gain)
      })
      if (gained) lighter++
    })
    return { kind: debug.weather()?.kind ?? null, darker, lighter, most }
  })

test('snow and rain only lighten the picture, rain about twice as much', async ({ app }) => {
  const { page } = app
  await openBattle(page)

  // CAMP is cold: snow, whose nearest layer's grey is 64 — 206 × 64 / 255 is 52.
  const snow = await withAndWithout(page)
  expect(snow.kind).toBe('snow')
  expect(snow.darker, 'channels darker with the snow').toBe(0)
  expect(snow.lighter, 'pixels the snow lightens').toBeGreaterThan(50)
  expect(snow.most, 'the most the snow adds').toBeGreaterThan(10)
  expect(snow.most, 'the most the snow adds').toBeLessThanOrEqual(56)

  // TRENCH is ominous: rain, nearest grey 128 — 206 × 128 / 255 is 103.
  expect(await swapMap(page, 'TRENCH')).toBe(true)
  const rain = await withAndWithout(page)
  expect(rain.kind).toBe('rain')
  expect(rain.darker, 'channels darker with the rain').toBe(0)
  expect(rain.lighter, 'pixels the rain lightens').toBeGreaterThan(50)
  expect(rain.most, 'the most the rain adds').toBeGreaterThan(56)
  expect(rain.most, 'the most the rain adds').toBeLessThanOrEqual(108)

  // Back to the default for the specs that share this app.
  expect(await swapMap(page, 'CAMP')).toBe(true)
  expect(app.errors()).toEqual([])
})
