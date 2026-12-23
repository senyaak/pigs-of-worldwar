// PHASE 001 — THE PREGAME CARD over a real generated level (#890): the band and
// its words as the canvas has them, the pause over it, GENERATE ANOTHER from the
// menus' own way in, and PLAY THIS LEVEL.
//
// The rules are pinned headless (unit/pregameCard.spec.ts). The source is
// `turns/pregame-card.md` in the disasm repo.

import type { Page } from '@playwright/test'

import { expect, leaveBattle, test } from '../app'
import { hud, landed, press, release, takeCard, tap } from '../controller'
import { openGenerated } from '../load'
import { passLoadingPig } from '../loadingPig'
import { choose, openGenerate, opens, passSides } from '../menu'
import { LAYOUT } from '../../src/renderer/src/ui/hud/layout'
import { PregameItem } from '../../src/lib/game/pregameCard'
import { viewOf } from '../view'

/** The dashboard's canvas over the band's rows, and how high the band stands. */
interface Strip {
  width: number
  height: number
  /** Four bytes a pixel, from the row above the band down to the last. */
  pixels: number[]
}

/** exe: 0x45B960..0x45BB0C — the band's top is H − 115, 95 high. */
const BAND_UP = 115
const BAND_HEIGHT = 95

const strip = (page: Page): Promise<Strip> =>
  page.locator('#battle-hud').evaluate((element, up) => {
    const canvas = element as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('the dashboard has no 2d context')
    const height = up + 1
    return {
      width: canvas.width,
      height,
      pixels: [...context.getImageData(0, canvas.height - height, canvas.width, height).data]
    }
  }, BAND_UP)

const pixel = ({ width, pixels }: Strip, x: number, row: number): number[] => pixels.slice((row * width + x) * 4, (row * width + x) * 4 + 4)

/** The brightest value of the letters in rows `top` to `bottom` of the band,
 * over the left and the right of what is drawn there. */
const brightest = ({ width, pixels }: Strip, top: number, bottom: number): { left: number; right: number; ink: number } => {
  const lit: { x: number; value: number }[] = []
  // Row 0 of the strip is the one above the band.
  for (let row = top + 1; row < bottom + 1; row++) {
    // Between the scanner, whose board turns with the camera (its middle 110 in,
    // `scanner/notes.md`), and the clock.
    for (let x = Math.round((width * 5) / 16); x < (width * 3) / 4; x++) {
      const value = pixels[(row * width + x) * 4]
      if (value > 60) lit.push({ x, value })
    }
  }
  const from = Math.min(...lit.map((one) => one.x))
  const to = Math.max(...lit.map((one) => one.x))
  const third = (to - from) / 3
  return {
    left: Math.max(0, ...lit.filter((one) => one.x < from + third).map((one) => one.value)),
    right: Math.max(0, ...lit.filter((one) => one.x > to - third).map((one) => one.value)),
    ink: lit.length
  }
}

/** The clock's left rim, clear of its digits, in the rows the band crosses. */
const rim = (from: Strip): number[][] => {
  const { width, height, margin, digits } = LAYOUT.clock
  const left = from.width - margin.right - width
  const top = BAND_UP + 1 - margin.bottom - height
  const drawn: number[][] = []
  for (let row = top; row <= BAND_HEIGHT; row++) {
    for (let x = left; x < left + digits.x - 4; x++) drawn.push(pixel(from, x, row))
  }
  return drawn
}

/** The choice's rows and the code's, from the band's top: their letters' tops
 * are 15 and 55 down it (0x45B9A0..0x45BB0C). */
const CHOICE = [15, 40] as const
const CODE = [55, 80] as const

test('R3, R4, R5 the band, the two greys of its words, the pause over it, and PLAY THIS LEVEL', async ({ app }) => {
  const { page } = app
  await openGenerated(page, 'ABCDEFGHIJK')
  await expect.poll(async () => (await hud(page)).pregame).toBe(PregameItem.Play)
  await expect.poll(async () => brightest(await strip(page), ...CHOICE).ink).toBeGreaterThan(200)

  // exe: 0x496C47 — the map view's flight.
  expect(await viewOf(page)).toBe('map')
  const play = await strip(page)
  // The band: half black over nothing else, and nothing of it a row above or below.
  const edge = play.width - 3
  expect(pixel(play, edge, 0)[3]).toBe(0)
  expect(pixel(play, edge, 1)).toEqual([0, 0, 0, 0x80])
  expect(pixel(play, edge, BAND_HEIGHT)).toEqual([0, 0, 0, 0x80])
  expect(pixel(play, edge, BAND_HEIGHT + 1)[3]).toBe(0)
  // exe: 0x45B9A0..0x45BB0C — white and half grey, and the code's grey between.
  const first = brightest(play, ...CHOICE)
  expect(first.left).toBeGreaterThan(first.right * 1.6)
  const code = brightest(play, ...CODE)
  expect(code.ink).toBeGreaterThan(100)
  expect(code.left).toBeLessThan(first.left)
  expect(code.left).toBeGreaterThan(first.right)
  await page.screenshot({ path: 'test-results/pregame-play.png' })

  await tap(page, 'turnRight')
  expect((await hud(page)).pregame).toBe(PregameItem.Another)
  await expect.poll(async () => {
    const { left, right } = brightest(await strip(page), ...CHOICE)
    return right > left * 1.6
  }).toBe(true)
  await page.screenshot({ path: 'test-results/pregame-another.png' })

  // PAUSE over it: the camera flies on, and CONTINUE is back on the card.
  const eye = (): Promise<{ x: number; z: number }> =>
    page.evaluate(() => {
      const debug = window.pow?.debug
      if (!debug) throw new Error('no battle scene is up')
      const { x, z } = debug.camera()
      return { x, z }
    })
  await tap(page, 'pause')
  const before = await eye()
  await expect.poll(async () => (await eye()).x).not.toBe(before.x)
  // exe: 0x45B959, 0x45BEC5 — the pause's arm draws no band.
  expect(pixel(await strip(page), edge, 1)[3]).toBe(0)
  await page.screenshot({ path: 'test-results/pregame-pause.png' })
  await tap(page, 'fire')
  expect((await hud(page)).pregame).toBe(PregameItem.Another)

  await tap(page, 'turnLeft')
  await tap(page, 'fire')
  const after = await hud(page)
  expect(after.pregame).toBeNull()
  await expect.poll(async () => pixel(await strip(page), edge, 1)[3]).toBe(0)
  // The clock was as bright over the band as it is with none under it.
  // dll: 0x100091A9, 0x10009286.
  const bare = rim(await strip(page))
  const solid = bare.flatMap(([, , , alpha], at) => (alpha === 255 ? [at] : []))
  expect(solid.length).toBeGreaterThan(500)
  const overBand = rim(play)
  expect(solid.map((at) => overBand[at])).toEqual(solid.map((at) => bare[at]))
  await landed(page)
  await expect.poll(() => viewOf(page)).toBe('blade')
  await page.screenshot({ path: 'test-results/pregame-battle.png' })
  expect(app.errors()).toEqual([])
})

test('R1, R7 GENERATE ANOTHER from the menus, twice over, each on its card in silence, and then a battle', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openGenerate(page)
  await tap(page, 'menuSelect')
  await choose(page, 'SURVIVAL-RANDOM', 'levelSelect')
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 30_000 })
  const standing = (): Promise<{ canvases: number; front: number | null }> =>
    page.evaluate(() => ({
      canvases: document.querySelectorAll('canvas').length,
      front: window.pow?.music?.now().clip ?? null
    }))
  const first = await standing()
  // exe: 0x496C58 — nothing plays.
  expect(first.front).toBeNull()

  for (let level = 0; level < 2; level++) {
    const opened = await opens(page)
    await takeCard(page, PregameItem.Another)
    // exe: 0x47E588 — the load screen's pig, as after every battle.
    await passLoadingPig(page)
    await expect(page.locator('#battle')).toBeVisible({ timeout: 30_000 })
    expect(await opens(page)).toBe(opened + 1)
    await expect.poll(async () => (await hud(page)).pregame).toBe(PregameItem.Play)
    expect(await standing()).toEqual(first)
  }
  // A FIRE that takes ANOTHER and stays down takes PLAY on the next card, two
  // players being here. exe: 0x48F1A8, 0x490429..0x490491.
  await tap(page, 'turnRight')
  await press(page, 'fire')
  await passLoadingPig(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 30_000 })
  await expect.poll(async () => (await hud(page)).pregame).toBeNull()
  await release(page, 'fire')
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
