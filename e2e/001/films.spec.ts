// PHASE 001 (frame) — THE FILMS after a won mission, on the canvas
// (`pigmap/films.md` § The player, § How a film is left, § 2).
//
// A campaign win is not something a spec can play to, so the paper is put
// up the way the debrief's CONTINUE puts it up (`pow.paper.open`), with the
// films the stepped position earns waiting behind it; a key leaves the paper
// and the film comes up. The film is checked on what it DRAWS: its 320×240
// picture laid over the whole 640×480 canvas at twice its size, every texel
// a 2×2 block (0x43EE25..0x43EE4D, 0x43EFB1..0x43EFD1).

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { passLoadingPig } from '../loadingPig'
import { FIRST_ARMY, TEST_TEAM, choose, nameTeam } from '../menu'
import { press, release, tap } from '../controller'

type FilmView = {
  play(films: string[]): void
  playing(): string | null
  shown(): string[]
  frame(): number
  sound(): number
}
type Pow = {
  paper?: {
    open(nation: number, survivors: number, points: number, position: number, mapId: number): void
    ready(): boolean
  }
  film?: FilmView
}

type FilmRead = Exclude<keyof FilmView, 'play'>

/** One of the film player's reads (ui/film.ts). */
const film = <K extends FilmRead>(page: Page, read: K): Promise<ReturnType<FilmView[K]>> =>
  page.evaluate((key) => {
    const pow = (window as unknown as { pow: Pow }).pow
    if (!pow.film) throw new Error('no pow.film')
    return pow.film[key]()
  }, read) as Promise<ReturnType<FilmView[K]>>

/** What the film canvas carries: its distinct colours, whether every 2×2
 * block is one colour, and the box the non-black pixels span. */
const filmPaint = (page: Page): Promise<{ colours: number; blocks: boolean; box: number[] }> =>
  page.evaluate(() => {
    const canvas = document.getElementById('film-screen') as HTMLCanvasElement | null
    const context = canvas?.getContext('2d')
    if (!canvas || !context) throw new Error('no film canvas')
    const { width, height } = canvas
    const data = context.getImageData(0, 0, width, height).data
    const at = (x: number, y: number): number =>
      (data[(y * width + x) * 4] << 16) | (data[(y * width + x) * 4 + 1] << 8) | data[(y * width + x) * 4 + 2]
    const seen = new Set<number>()
    let blocks = true
    const box = [width, height, -1, -1]
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const colour = at(x, y)
        seen.add(colour)
        if (blocks && at(x & ~1, y & ~1) !== colour) blocks = false
        if (colour !== 0) {
          box[0] = Math.min(box[0], x)
          box[1] = Math.min(box[1], y)
          box[2] = Math.max(box[2], x)
          box[3] = Math.max(box[3], y)
        }
      }
    }
    return { colours: seen.size, blocks, box }
  })

test('a region won: the paper, fmv 04 over the whole screen, a bound control, the squad', async ({ app }) => {
  const { page } = app
  // A campaign to come back to: the squad is what follows the films.
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await nameTeam(page, TEST_TEAM)
  await expect(page.locator('#player')).toBeVisible()

  // Position 10 won steps to 11, which plays fmv 04 (exe: 0x47E786..0x47E7AA,
  // the table 0x4D18D0).
  await page.evaluate(() => {
    const pow = (window as unknown as { pow: Pow }).pow
    if (!pow.paper) throw new Error('no pow.paper')
    pow.paper.open(0, 5, 2, 11, 25)
  })
  await expect(page.locator('#paper')).toBeVisible()
  await tap(page, 'menuSelect')

  await expect(page.locator('#film')).toBeVisible()
  await expect.poll(() => film(page, 'playing')).toBe('fmv 04')
  // pigmap/bink.md: FMV 04 opens on black until frame 5; past it the
  // picture is drawn over the whole screen, each texel a 2×2 block.
  await expect.poll(() => film(page, 'frame')).toBeGreaterThan(25)
  await expect
    .poll(
      async () => {
        const paint = await filmPaint(page)
        return paint.colours > 50 && paint.box[0] < 160 && paint.box[1] < 120 && paint.box[2] >= 480 && paint.box[3] >= 360
      },
      { message: 'the film did not paint the 640×480 screen' }
    )
    .toBe(true)
  expect((await filmPaint(page)).blocks, 'a texel was not drawn at twice its size').toBe(true)
  // Its own soundtrack: the first frame alone carries 34 560 sample pairs,
  // 0.78 s (docs/facts/films.md, pigmap/bink.md).
  expect(await film(page, 'sound')).toBeGreaterThan(0.78)

  // A bound control held ends it (exe: 0x480870 → 0x45D700), and the squad
  // comes up — through the load screen over `pigbkpc1` (exe: 0x47E809).
  await press(page, 'boundControl')
  await passLoadingPig(page)
  await expect(page.locator('#player')).toBeVisible()
  await release(page, 'boundControl')
  await expect(page.locator('#film')).toBeHidden()
  expect(await film(page, 'shown')).toEqual(['fmv 04'])
})

test('a placeholder shows nothing, and leaving one film plays the next', async ({ app }) => {
  const { page } = app
  // FMV 09 is one byte: nothing is shown and no time passes (exe: 0x43EF22),
  // so FMV 07 is the first film up. Leaving it does not leave the list: the
  // films after a win read no skip-the-rest flag (exe: 0x47E7C9..0x47E7D4).
  await page.evaluate(() => {
    const pow = (window as unknown as { pow: Pow }).pow
    if (!pow.film) throw new Error('no pow.film')
    pow.film.play(['fmv 09', 'fmv 07', 'fmv 03'])
  })
  await expect(page.locator('#film')).toBeVisible()
  await expect.poll(() => film(page, 'playing')).toBe('fmv 07')
  await expect.poll(() => film(page, 'frame')).toBeGreaterThanOrEqual(0)
  await tap(page, 'boundControl')
  await expect.poll(() => film(page, 'playing')).toBe('fmv 03')
  await expect.poll(() => film(page, 'frame')).toBeGreaterThanOrEqual(0)
  await tap(page, 'boundControl')
  await expect(page.locator('#film')).toBeHidden()
  expect(await film(page, 'shown')).toEqual(['fmv 07', 'fmv 03'])
})
