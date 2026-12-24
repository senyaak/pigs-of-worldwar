// PHASE 002 — THE SNOW AND RAIN ONLY LIGHTEN, AND BY THE EXE'S GREYS (#724).
//
// `[exe]` sky/snow-rain.md § The colour and the blend: each flake's quad is
// drawn with SRCBLEND and DESTBLEND both ONE (dll 0x1000EB32..0x1000EB4F), its
// texture MODULATEd by a grey per layer — snow `(8 − phase) × 8`
// (0x45010A..0x450115), rain `128 − 10 × phase` (0x44FD30, 0x44FD5E..0x44FD67)
// — so a flake ADDS `texel × g / 255` and never darkens anything. The snow's
// glyphs are grey 115..206 and the rain's 8..132 (sky/weather-art.py), so
// snow's nearest layer adds at most 52 of 255 and rain's 66.
//
// THE PAINT CHECK (docs/testing.md): the battle is paused, and the same frozen
// look through the battle's own camera is drawn with the field and without it,
// with no frame between. Read over a grid of the whole picture: no channel of
// any pixel is darker with the field, some pixels are lighter, and what nearly
// all of them gain is within the kind's brightest flake (two flakes overlapping
// add up, so the top 5% are left out).

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { openBattle } from '../load'
import { swapMap } from '../controller'
import type { DebugHooks } from '../../src/renderer/src/input/pow'
import { advanceUntil, holdClock } from '../heldClock'

/** What the field did to the picture. */
interface Change {
  kind: string | null
  /** Channels that came out darker with the field than without, by more
   * than a rounding step. */
  darker: number
  /** Pixels that came out lighter. */
  lighter: number
  /** What the lightened pixels gained, each its most-gaining channel, in
   * order: overlapping flakes add up, so the top few are two flakes at once. */
  gains: number[]
}

/** The gain `share` of the lightened pixels stay at or under. */
const percentile = (gains: number[], share: number): number =>
  gains[Math.min(gains.length - 1, Math.floor(gains.length * share))] ?? 0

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
    const gains: number[] = []
    lit.forEach((pixel, n) => {
      let most = 0
      pixel.forEach((channel, c) => {
        const gain = channel - bare[n][c]
        // A step of one is the 8-bit rounding of whatever is blended over a
        // flake afterwards; a blend that paints over shows as hundreds of
        // channels darker by tens.
        if (gain < -1) darker++
        most = Math.max(most, gain)
      })
      if (most > 0) gains.push(most)
    })
    gains.sort((a, b) => a - b)
    return { kind: debug.weather()?.kind ?? null, darker, lighter: gains.length, gains }
  })

/** Until the new battle's field has been stepped and laid out once. */
const fieldDrawn = async (page: Page): Promise<void> => {
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { pow: { debug: DebugHooks } }).pow.debug.weather()?.fallen ?? 0)
    )
    .toBeGreaterThan(0)
}

/** The plain grenade's row (weapons/skills.md). */
const GRENADE = 19

/** A mark looked at past a flake: how many pixels the mark has alone on the picture and a
 * flake is on too, and on how many of those the flake is seen and no mark. The rest have the
 * mark, over a flake beyond it. */
interface Crossed {
  crossed: number
  cut: number
}

/** The mark and each flake of the brightest layer in turn, looked at along the line through
 * both, from 300 this side of the nearer: the flake, or the mark. The eye is raised and
 * lowered a little too, for the text is not at the middle of its place. Every look is one
 * held picture drawn four times, with the field and the mark and without. */
const crossTheMark = (page: Page, flakeFirst: boolean): Promise<Crossed> =>
  page.evaluate((flakeFirst) => {
    const { debug } = (window as unknown as { pow: { debug: DebugHooks } }).pow
    const [mark] = debug.marks()
    if (mark === undefined) throw new Error('no mark is up')
    const seen = { crossed: 0, cut: 0 }
    const gap = (a: number[], b: number[]): number => a.reduce((sum, c, k) => sum + Math.abs(c - b[k]), 0)
    // The nearest layer is every eighth.
    const flakes = debug.weatherDrawn().filter((_, i) => i % 8 === 0)
    for (const [flake, up] of flakes.flatMap((one) => [-15, -10, -5, 0, 5, 10, 15].map((up) => [one, up] as const))) {
      const [front, back] = flakeFirst ? [flake, mark] : [mark, flake]
      const away = Math.hypot(front.x - back.x, front.y - back.y, front.z - back.z)
      const out = (a: number, b: number): number => a + ((a - b) / away) * 300
      const eye = { x: out(front.x, back.x), y: out(front.y, back.y) + up, z: out(front.z, back.z) }
      const { width, height } = debug.lensFrom(eye, mark)
      const spots: [number, number][] = []
      for (let y = -12; y <= 24; y++) for (let x = -12; x <= 12; x++) spots.push([width / 2 + x, height / 2 + y])
      const draw = (field: boolean, marks: boolean): [number, number, number][] => {
        debug.paintWeather(field)
        debug.paintMarks(marks)
        return debug.pixelsFrom(eye, mark, spots)
      }
      const [bare, marked, flaked, both] = [draw(false, false), draw(false, true), draw(true, false), draw(true, true)]
      spots.forEach((_, i) => {
        if (gap(marked[i], bare[i]) <= 60) return
        if (gap(flaked[i], bare[i]) === 0) return
        seen.crossed++
        if (gap(both[i], flaked[i]) === 0) seen.cut++
      })
    }
    return seen
  }, flakeFirst)

test('#803 a flake before a mark leaves its shape in it, and one behind it does not', async ({ app }) => {
  const { page } = app
  // The rain's dark map, for a white mark to stand out on.
  await openBattle(page, 'TRENCH')
  await fieldDrawn(page)
  await holdClock(page)
  const at = await page.evaluate(() => (window as unknown as { pow: { debug: DebugHooks } }).pow.debug.currentPig())
  // A grenade wears its count from the first (weapons/projectile-mark.md), here at some 600 up.
  await page.evaluate(
    ({ skill, x, z }) => (window as unknown as { pow: { debug: DebugHooks } }).pow.debug.letFall(skill, x, z, 600),
    { skill: GRENADE, x: at.x, z: at.z }
  )
  await advanceUntil(page, 'the mark up', () =>
    page.evaluate(() => (window as unknown as { pow: { debug: DebugHooks } }).pow.debug.marks().length > 0)
  )
  // exe: _d3d.dll 0x1000638C, 0x1000EB16..0x1000EBF2 — a flake writes its depth and goes down
  // before the mark, in bucket 8 to its 1 (0x10009050, 0x10008F87).
  const before = await crossTheMark(page, true)
  const behind = await crossTheMark(page, false)
  console.log(`flake before the mark ${JSON.stringify(before)}, behind it ${JSON.stringify(behind)}`)
  expect(before.cut, 'pixels a flake leaves in the mark').toBeGreaterThanOrEqual(100)
  expect(behind.crossed, 'no flake is behind a mark').toBeGreaterThanOrEqual(20)
  expect(behind.cut, 'the flake is over the mark').toBe(0)
  expect(app.errors()).toEqual([])
})

test('snow and rain only lighten the picture, each by its own greys', async ({ app }) => {
  const { page } = app
  await openBattle(page)

  // CAMP is cold: snow. Its nearest grey 64 over its brightest texel 206 is 52.
  await fieldDrawn(page)
  const snow = await withAndWithout(page)
  expect(snow.kind).toBe('snow')
  expect(snow.darker, 'channels darker with the snow').toBe(0)
  expect(snow.lighter, 'pixels the snow lightens').toBeGreaterThan(50)
  const snowTop = percentile(snow.gains, 0.95)
  expect(snowTop, 'what all but the top 5% of snow-lit pixels gain').toBeGreaterThan(30)
  expect(snowTop, 'what all but the top 5% of snow-lit pixels gain').toBeLessThanOrEqual(56)

  // TRENCH is ominous: rain. Its nearest grey 128 over its brightest texel 132
  // is 66, but most of its streak is texels of 8 to 57.
  // Opened to its first turn, so the camera is the battle's and not a swap's.
  await openBattle(page, 'TRENCH')
  await fieldDrawn(page)
  const rain = await withAndWithout(page)
  expect(rain.kind).toBe('rain')
  expect(rain.darker, 'channels darker with the rain').toBe(0)
  expect(rain.lighter, 'pixels the rain lightens').toBeGreaterThan(50)
  const rainTop = percentile(rain.gains, 0.95)
  expect(rainTop, 'what all but the top 5% of rain-lit pixels gain').toBeGreaterThan(15)
  expect(rainTop, 'what all but the top 5% of rain-lit pixels gain').toBeLessThanOrEqual(70)

  // Back to the default for the specs that share this app.
  expect(await swapMap(page, 'CAMP')).toBe(true)
  expect(app.errors()).toEqual([])
})
