// PHASE 001 (frame) — THE COLD START: InfoLogo, Sheff, the `bruno1` picture
// held 3 s, FMV 01, then the front end, which opens on the title screen
// (`pigmap/films.md` § 1, 0x47DF14..0x47DF92; the title is
// `e2e/001/title.spec.ts`).
//
// Every other launch of the suite goes straight to the menu
// (`POW_COLD_START=0`, e2e/launch.ts); these two ask for the chain. A film
// and the picture are checked on what they DRAW: InfoLogo's 320×240 frame
// at twice its size over the 640×480 canvas, each texel a 2×2 block
// (0x43EE25..0x43EE4D), and `bruno1`, 640×480, laid one texel to a pixel
// (0x45CC18, 0x45CE24).

import { expect, test } from '../app'
import type { Page } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR, PHASE_ENV, launchApp } from '../launch'
import { tap } from '../controller'
import { filmPaint } from '../film'

type ColdView = { step(): string | null; shown(): string[]; held(): number }
type FilmView = { playing(): string | null; frame(): number }
type Pow = { coldStart?: ColdView; film?: FilmView }

/** One of the cold start's reads (ui/coldStart.ts). */
const cold = <K extends keyof ColdView>(page: Page, read: K): Promise<ReturnType<ColdView[K]>> =>
  page.evaluate((key) => {
    const pow = (window as unknown as { pow: Pow }).pow
    if (!pow.coldStart) throw new Error('no pow.coldStart')
    return pow.coldStart[key]()
  }, read) as Promise<ReturnType<ColdView[K]>>

/** One of the film player's reads (ui/film.ts). */
const film = <K extends keyof FilmView>(page: Page, read: K): Promise<ReturnType<FilmView[K]>> =>
  page.evaluate((key) => {
    const pow = (window as unknown as { pow: Pow }).pow
    if (!pow.film) throw new Error('no pow.film')
    return pow.film[key]()
  }, read) as Promise<ReturnType<FilmView[K]>>

/** Wait until the title screen is up and waiting for its key
 * (ui/titleScreen.ts), so a control now is its own. */
const titleUp = async (page: Page): Promise<void> => {
  await expect(page.locator('#title')).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const view = (window as unknown as { pow: { title?: { up(): boolean } } }).pow.title
        return view ? view.up() : false
      })
    )
    .toBe(true)
}

/** The one entry of `dir` named `wanted`, whatever its case. */
const entry = (dir: string, wanted: string): string => {
  const found = readdirSync(dir).find((name) => name.toLowerCase() === wanted.toLowerCase())
  if (!found) throw new Error(`no ${wanted} in ${dir}`)
  return path.join(dir, found)
}

/** A grid of points over the 640×480 screen. */
const GRID: [number, number][] = Array.from({ length: 12 * 9 }, (_, at) => [
  27 + (at % 12) * 53,
  13 + Math.floor(at / 12) * 53
])

/** The install's `Language/Tims/Title/Bruno1.BMP` at the grid's points, as
 * 0xRRGGBB: a 24-bit, bottom-up, 640×480 BMP (measured: its header). */
const bruno1AtGrid = (): number[] => {
  const file = readFileSync(entry(entry(entry(GAME_DIR, 'Language'), 'Tims'), 'Title') + path.sep + 'Bruno1.BMP')
  const pixels = file.readUInt32LE(10)
  expect([file.readInt32LE(18), file.readInt32LE(22), file.readUInt16LE(28)]).toEqual([640, 480, 24])
  return GRID.map(([x, y]) => {
    const at = pixels + ((479 - y) * 640 + x) * 3
    return (file[at + 2] << 16) | (file[at + 1] << 8) | file[at]
  })
}

/** The film canvas at the grid's points, as 0xRRGGBB. */
const canvasAtGrid = (page: Page): Promise<number[]> =>
  page.evaluate((grid) => {
    const canvas = document.getElementById('film-screen') as HTMLCanvasElement | null
    const context = canvas?.getContext('2d')
    if (!canvas || !context) throw new Error('no film canvas')
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    return grid.map(([x, y]) => {
      const at = (y * canvas.width + x) * 4
      return (data[at] << 16) | (data[at + 1] << 8) | data[at + 2]
    })
  }, GRID)

/** Wait until `name` is the film on the screen and has drawn a frame — its
 * run has begun, so a control now is its own. */
const filmUp = async (page: Page, name: string): Promise<void> => {
  await expect.poll(() => film(page, 'playing')).toBe(name)
  await expect.poll(() => film(page, 'frame')).toBeGreaterThanOrEqual(0)
}

test('the cold start: InfoLogo, Sheff, bruno1 for 3000 ms, FMV 01, then the title', async () => {
  test.setTimeout(60_000)
  const launched = await launchApp({ envFile: PHASE_ENV, coldStart: true })
  const { page } = launched
  try {
    // exe: 0x47DF2B — infologo.bik first.
    await expect(page.locator('#film')).toBeVisible()
    await filmUp(page, 'infologo')
    expect(await cold(page, 'step')).toBe('infologo')
    // InfoLogo opens on a picture (pigmap/bink.md), drawn over the whole
    // screen at twice its size (exe: 0x43EE25..0x43EE4D, 0x43EFB1..0x43EFD1).
    await expect.poll(() => film(page, 'frame')).toBeGreaterThan(10)
    await expect
      .poll(
        async () => {
          const paint = await filmPaint(page)
          return paint.colours > 50 && paint.box[0] < 160 && paint.box[1] < 120 && paint.box[2] >= 480 && paint.box[3] >= 360
        },
        { message: 'InfoLogo did not paint the 640×480 screen' }
      )
      .toBe(true)
    expect((await filmPaint(page)).blocks, 'a texel of InfoLogo was not drawn at twice its size').toBe(true)

    // A bound control ends it (exe: 0x480870 → 0x45D700) and, no ESC
    // raised, the chain goes on to sheff.bik (0x47DF3A, 0x47DF41).
    await tap(page, 'boundControl')
    await filmUp(page, 'sheff')

    // A key other than ESC ends Sheff and the chain goes on to bruno1
    // (exe: 0x47EB9E clears the film's flag only; 0x47DF50 falls through).
    await tap(page, 'boundControl')
    await expect.poll(() => cold(page, 'step')).toBe('bruno1')
    // exe: 0x45CC00..0x45CE24 — title\bruno1.bmp, 640×480, blitted onto
    // (0,0)-(640,480) one texel to a pixel, no loading bar drawn: the canvas
    // IS the install's picture, point for point over the whole screen.
    const expected = bruno1AtGrid()
    await expect
      .poll(() => canvasAtGrid(page), { message: 'bruno1 was not painted one texel to a pixel' })
      .toEqual(expected)

    // Left alone, the hold ends on its time: 3000 ms (exe: `push 0xBB8`
    // 0x47DF5C; `jae` 0x45D5B4), then fmv 01.bik (0x47DF77).
    await expect.poll(() => cold(page, 'step'), { timeout: 8_000 }).toBe('fmv 01')
    const held = await cold(page, 'held')
    expect(held).toBeGreaterThanOrEqual(3000)
    expect(held, 'the hold stood more than a few frames past 3000 ms').toBeLessThan(3500)
    await filmUp(page, 'fmv 01')

    // FMV 01 ended, fmv 02.bik is the one-byte file and shows nothing
    // (exe: 0x47DF8D, 0x43EF22), and the frontend opens (0x47DFEA) on the
    // title screen (0x427299), which a bound control leaves for the menu.
    await tap(page, 'boundControl')
    await titleUp(page)
    await tap(page, 'boundControl')
    await expect(page.locator('#menu')).toBeVisible()
    expect(await cold(page, 'shown')).toEqual(['infologo', 'sheff', 'bruno1', 'fmv 01'])
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
  }
})

test('ESC during InfoLogo skips the rest of the chain to the title', async () => {
  const launched = await launchApp({ envFile: PHASE_ENV, coldStart: true })
  const { page } = launched
  try {
    await filmUp(page, 'infologo')
    // ESC is two things at once: the skip-the-rest flag every ESC key-down
    // raises (exe: 0x47EB5D..0x47EB62), heard first, and a bound key, word
    // 14, which ends the film on the screen (0x480870 → 0x45D700).
    await tap(page, 'skipRest')
    await tap(page, 'boundControl')
    // exe: [0x520848] tested after step 1, `jne 0x47DF95` — the end of the
    // chain, then the frontend (0x47DFEA), on its title screen (0x427299).
    await titleUp(page)
    await tap(page, 'boundControl')
    await expect(page.locator('#menu')).toBeVisible()
    expect(await cold(page, 'shown')).toEqual(['infologo'])
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
  }
})
