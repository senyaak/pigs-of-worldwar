// PHASE 002 — A GENERATED LEVEL UNDER THE NIGHT, WITH ITS CRATES (#1413 R1, #1414 R1).
//
// `[exe]` `frontend/level-code.md` § The parameters, `objects/gen-objects.md` § The
// crates (disasm repo): a level whose code draws the sky 2 has BAY's mission
// record, its night and its dark blue, and five crates lie about on it.
//
// THE PAINT CHECK (docs/testing.md), read off the canvas:
//
// - where nothing is drawn the picture is the night's fog colour, black, where
//   the default mood's is a pale grey;
// - a crate is drawn where the level put it, in the record's colours: what goes
//   out of the picture with it is bluer than it is red, and a crate's
//   wood is the other way about in the file.
//
// The numbers are unit/generatedCrates.spec.ts's and unit/generatedMood.spec.ts's.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, landed, takeCard } from '../controller'
import { openGenerated } from '../load'
import type { DebugHooks } from '../../src/renderer/src/input/pow'
import { levelFromCode } from '../../src/lib/game/generated/levelCode'
import { PregameItem } from '../../src/lib/game/pregameCard'

type Rgb = readonly [number, number, number]
type Spot = { x: number; y: number; z: number }

/** measured: SNOWY ground, sky 2, four large objects. */
const CODE = 'AAAAAAAAAAA'

/** The clock the drop and the crates are drawn off (0x45398A..0x4539A2): the same
 * ones every run, with a crate in the picture. */
const MILLISECONDS = 5003

/** Open the level with the clock standing at `ms`, and let it go. */
async function openAt(page: Page, ms: number): Promise<void> {
  await page.evaluate((at) => {
    performance.now = () => at
  }, ms)
  await openGenerated(page, CODE)
  // The page's own clock is the prototype's, under what was put over it.
  await page.evaluate(() => Reflect.deleteProperty(performance, 'now'))
}

/** The ids of what stands on the level, and more. */
const EVERY_RECORD = Array.from({ length: 100 }, (_, id) => id)

/** The pixels of the middle of a look from `eye` at `at`, world space, Y up,
 * with these records left out of the picture. */
const middleOf = (page: Page, eye: Spot, at: Spot, without: readonly number[] = []): Promise<Rgb[]> =>
  page.evaluate(
    ({ eye, at, without }) => {
      const { debug } = (window as unknown as { pow: { debug: DebugHooks } }).pow
      const { width, height } = debug.lensFrom(eye, at)
      const spots: [number, number][] = []
      for (let across = -10; across <= 10; across++) {
        for (let down = -10; down <= 10; down++) {
          spots.push([Math.floor(width / 2 + (across * height) / 50), Math.floor(height / 2 + (down * height) / 50)])
        }
      }
      return debug.pixelsFrom(eye, at, spots, without)
    },
    { eye, at, without }
  )

/** Every skill crate as it is drawn, game space. */
const crates = (page: Page): Promise<Spot[]> =>
  page.evaluate(() =>
    (window as unknown as { pow: { debug: DebugHooks } }).pow.debug
      .props()
      .at.filter(({ name }) => name === 'CRATE1')
      .map(({ x, y, z }) => ({ x, y, z }))
  )

const warp = (page: Page, x: number, z: number, heading: number): Promise<void> =>
  page.evaluate((to) => (window as unknown as { pow: { debug: DebugHooks } }).pow.debug.warp(to.x, to.z, to.heading), { x, z, heading })

test('a code\'s level comes up at night, its crates on its ground and both in the night\'s colours', async ({ app }) => {
  const { page } = app
  expect(levelFromCode(CODE).parameters.sky).toBe(2)
  await openAt(page, MILLISECONDS)
  await takeCard(page, PregameItem.Play)
  await landed(page)
  await beginTurn(page)
  // exe: 0x4866B0 — the night's dome; 0x44F9ED — and nothing falls.
  const up = await page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: DebugHooks } }).pow
    return { mood: debug.sky()?.mood, weather: debug.weather() }
  })
  expect(up).toEqual({ mood: 'night1', weather: null })

  // exe: 0x485767, _d3d.dll 0x1000B6E0 — past the dome, looking away: the fog's colour.
  const empty = await middleOf(page, { x: 60_000, y: 3000, z: 0 }, { x: 61_000, y: 3000, z: 0 })
  for (const pixel of empty) expect(Math.max(...pixel), `background ${pixel.join(',')}`).toBeLessThanOrEqual(3)

  // exe: 0x4534C4..0x4534DA — SOME pick-ups, five.
  const lying = await crates(page)
  expect(lying).toHaveLength(5)
  const [crate] = lying

  // A pig a few steps short of it, for the picture.
  await warp(page, crate.x, crate.z - 700, 0)
  await page.screenshot({ path: 'test-results/generated-night-crate.png' })

  await warp(page, crate.x, crate.z - 2000, 0)
  const at = { x: crate.x, y: -crate.y, z: -crate.z }
  const eye = { x: at.x + 150, y: at.y + 420, z: at.z }
  const there = await middleOf(page, eye, at)
  const bare = await middleOf(page, eye, at, EVERY_RECORD)
  const drawn = there.filter((pixel, i) => pixel.some((channel, c) => Math.abs(channel - bare[i][c]) > 12))
  expect(drawn.length, 'pixels the crate covers').toBeGreaterThan(60)
  const sum = (channel: 0 | 2): number => drawn.reduce((total, pixel) => total + pixel[channel], 0) / drawn.length
  // exe: library/palette-colour.md — 60% of the way to (3, 3, 13).
  expect(sum(2), `the crate's blue over its red, ${sum(0).toFixed(0)}`).toBeGreaterThan(sum(0))
  expect(app.errors()).toEqual([])
})
