// PHASE 002 (app) — THE NAME PLATES LIE UNDER THE CARDS, on the canvas (#1826):
// cut off at the pregame card's band, and behind the letters of MISSION
// ACCOMPLISHED!, between and round which they show.
//
// `[exe]` (the disasm repo): `turns/pregame-card.md` § What lies over what,
// `turns/end-of-game.md` § The words lie over the name plates. The order is
// pinned with no window (unit/pregameCard.spec.ts, unit/titleOverPlates.spec.ts);
// this reads the pixels.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { hud } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle, openGenerated } from '../load'
import { linesOver } from '../sound'
import { EXE_FRAME_MS } from '../view'
import { FRONT_END_MODE } from '../../src/lib/game/launchSettings'
import { PLATE_HEIGHT, PLATE_WIDTH } from '../../src/lib/game/plateSpread'
import { FULLY_IN } from '../../src/lib/game/platesUp'
import { CARD_Y } from '../../src/renderer/src/ui/titleCard'

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The dashboard's own pixels in a box, four bytes each. */
const pixelsOf = async (page: Page, { x, y, width, height }: Box): Promise<number[][]> => {
  const flat = await page.locator('#battle-hud').evaluate(
    (element, box) => {
      const context = (element as HTMLCanvasElement).getContext('2d')
      if (!context) throw new Error('the dashboard has no 2d context')
      return [...context.getImageData(box[0], box[1], box[2], box[3]).data]
    },
    [x, y, width, height] as const
  )
  return Array.from({ length: flat.length / 4 }, (_, at) => flat.slice(at * 4, at * 4 + 4))
}

const solid = (pixels: number[][]): number => pixels.filter(([, , , alpha]) => alpha === 255).length

/** exe: 0x45B960..0x45BB0C — the band's top is H − 115, and its first words
 * stand 15 lines down it. */
const BAND_UP = 115
const CLEAR = 15
/** How much of a plate must stand on each side of the edge to be read. */
const ENOUGH = 12

/** The plates over their own pigs, which is where the map view has them all
 * (exe: 0x459DFD), each in its box (0x459D6D..0x459DCC). */
const platesAt = async (page: Page): Promise<{ height: number; boxes: Box[] }> => {
  const { height, pigs } = await page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle scene is up')
    const canvas = document.querySelector<HTMLCanvasElement>('#battle-hud')
    if (!canvas) throw new Error('no dashboard')
    return { height: canvas.height, pigs: debug.plates(canvas.width, canvas.height) }
  })
  const boxes = pigs.map(({ x, y, depth }) => ({
    x: Math.round(x - PLATE_WIDTH / 2),
    y: Math.round(y - 0x2c880 / depth / 2 - PLATE_HEIGHT),
    width: PLATE_WIDTH,
    height: PLATE_HEIGHT
  }))
  return { height, boxes }
}

test('under the pregame card a plate is cut off at the band\'s top edge', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openGenerated(page, 'ABCDEFGHIJK')
  await holdClock(page)
  let met: { top: number; box: Box } | null = null
  await advanceUntil(
    page,
    'a plate across the band\'s top edge',
    async () => {
      if ((await hud(page)).plates !== FULLY_IN) return false
      const { height, boxes } = await platesAt(page)
      const top = height - BAND_UP
      // Between the corner map and the clock, which lie over the band.
      const box = boxes.find(
        (one) => one.x > 220 && one.x + one.width < 480 && one.y < top - ENOUGH && one.y + one.height > top + ENOUGH
      )
      if (box === undefined) return false
      met = { top, box }
      return true
    },
    60_000
  )
  if (met === null) throw new Error('unreachable: the wait found a plate')
  const { top, box }: { top: number; box: Box } = met
  await page.screenshot({ path: test.info().outputPath('band.png') })
  expect(solid(await pixelsOf(page, { ...box, height: top - box.y })), 'the plate over the edge').toBeGreaterThan(60)
  // exe: 0x45BAF8, dll 0x1000F3DA — the band at depth 0 and drawn first; the
  // plate behind it (dll 0x1000DF00). So the band alone, half black.
  const within = await pixelsOf(page, { ...box, y: top, height: CLEAR })
  expect(within.filter((one) => one.join() !== '0,0,0,128').length, 'pixels in the band that are not its own').toBe(0)
})

test('MISSION ACCOMPLISHED! is over the plate of the pig it meets', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, 'SUPLINE')
  await linesOver(page)
  await holdClock(page)
  await page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle scene is up')
    const health = new Map(debug.health().map((one) => [one.name, one.health]))
    for (const { id, name } of debug.squads()[1].pigs) debug.wound(id, (health.get(name) ?? 0) + 20)
    debug.hurryTurn(0.1)
  })
  // Frame by frame, so that the ending is met on its first picture. A dying pig's
  // line runs on the sound's own time, which no held clock stops.
  const reached = (): Promise<boolean> =>
    page.evaluate(async (ms) => {
      const { heldClock, pow } = window
      const debug = pow?.debug
      if (!heldClock || !debug) throw new Error('no battle scene is up on a held clock')
      for (let at = 0; at < 25 && debug.ending() === null; at++) await heldClock.advance(ms)
      return debug.ending() !== null
    }, EXE_FRAME_MS)
  await expect
    .poll(
      async () => {
        await linesOver(page)
        return reached()
      },
      { timeout: 90_000, intervals: [0] }
    )
    .toBe(true)

  // The words alone: the first pig is seen from behind, its plate under them. The
  // rows are the letters' own, 32 down.
  const rows = { x: 0, y: CARD_Y, width: FRONT_END_MODE.width, height: 32 }
  const words = await pixelsOf(page, rows)
  const lettered = words.flatMap(([, , , alpha], at) => (alpha === 255 ? [at] : []))
  expect(lettered.length, 'the words are up').toBeGreaterThan(1000)

  // The tour's cut to the front of the next survivor (0x490F7F), nearer and so
  // higher on the screen, its plate across the words.
  const watching = (): Promise<number | null | undefined> => page.evaluate(() => window.pow?.debug?.ending()?.watching)
  const first = await watching()
  await advanceUntil(page, 'the next survivor', async () => (await watching()) !== first, 2_200)
  await advanceUntil(page, 'the plates in', async () => (await hud(page)).plates === FULLY_IN, 1_000)
  const both = await pixelsOf(page, rows)
  await page.screenshot({ path: test.info().outputPath('ending.png') })
  // exe: 0x45BE97..0x45BEBE, 0x480D8E, dll 0x1000DEE5 — the words at depth 0, a
  // plate behind (dll 0x1000DF00): it shows between and round the letters…
  expect(solid(both) - lettered.length, 'the plate meets the words').toBeGreaterThan(100)
  // …and a pixel of a letter is the letter's.
  expect(lettered.filter((at) => both[at].join() !== words[at].join()).length, 'letter pixels a plate has').toBe(0)
})
