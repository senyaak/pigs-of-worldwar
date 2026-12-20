// PHASE 001 (frame) — THE TITLE SCREEN: PRESS ANY KEY over `title.bmp`,
// once per launch between the opening films and the main menu
// (`frontend/title-screen.md`, 0x45CFD0).
//
// Every other launch of the suite goes straight to the menu
// (`POW_COLD_START=0`, e2e/launch.ts); these ask for the chain and skip it
// with ESC, which goes on to the front end and its title like the chain's
// own end (0x47DF95 → 0x426CE0(0)). The screen is checked on what it DRAWS:
// the install's picture at (0, 0) and each word's own pixels, opaque, at the
// place it stood in the same frame.

import { expect, test } from '../app'
import type { Page } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR, PHASE_ENV, launchApp } from '../launch'
import type { Launched } from '../launch'
import { tap } from '../controller'
import { choose } from '../menu'

type Place = { x: number; y: number }
type TitleView = { up(): boolean; opened(): number; words(): Place[]; heard(): string[] }
type FilmView = { playing(): string | null; frame(): number }
type Pow = { title?: TitleView; film?: FilmView }

/** One of the title screen's reads (ui/titleScreen.ts). */
const title = <K extends keyof TitleView>(page: Page, read: K): Promise<ReturnType<TitleView[K]>> =>
  page.evaluate((key) => {
    const pow = (window as unknown as { pow: Pow }).pow
    if (!pow.title) throw new Error('no pow.title')
    return pow.title[key]()
  }, read) as Promise<ReturnType<TitleView[K]>>

/** The one entry of `dir` named `wanted`, whatever its case. */
const entry = (dir: string, wanted: string): string => {
  const found = readdirSync(dir).find((name) => name.toLowerCase() === wanted.toLowerCase())
  if (!found) throw new Error(`no ${wanted} in ${dir}`)
  return path.join(dir, found)
}

/** A BMP of `Language/Tims/Title` as 0xRRGGBB rows, top first: 24-bit or
 * paletted 8-bit, bottom-up (the shipped headers). */
const picture = (name: string): { width: number; height: number; at(x: number, y: number): number } => {
  const file = readFileSync(entry(entry(entry(entry(GAME_DIR, 'Language'), 'Tims'), 'Title'), `${name}.bmp`))
  const pixels = file.readUInt32LE(10)
  const width = file.readInt32LE(18)
  const height = file.readInt32LE(22)
  const bits = file.readUInt16LE(28)
  const header = file.readUInt32LE(14)
  const row = Math.ceil((width * bits) / 32) * 4
  const at = (x: number, y: number): number => {
    const base = pixels + (height - 1 - y) * row
    if (bits === 24) {
      const p = base + x * 3
      return (file[p + 2] << 16) | (file[p + 1] << 8) | file[p]
    }
    const p = 14 + header + file[base + x] * 4
    return (file[p + 2] << 16) | (file[p + 1] << 8) | file[p]
  }
  return { width, height, at }
}

/** In ONE task of the page, so no pass falls between them: where the words
 * stand and the title canvas's pixels in the boxes asked, as 0xRRGGBB. */
const frame = (
  page: Page,
  boxes: { x: number; y: number; width: number; height: number }[]
): Promise<{ words: Place[]; boxes: number[][] }> =>
  page.evaluate((asked) => {
    const pow = (window as unknown as { pow: Pow }).pow
    const canvas = document.getElementById('title-screen') as HTMLCanvasElement | null
    const context = canvas ? canvas.getContext('2d') : null
    if (!pow.title || !canvas || !context) throw new Error('no title canvas')
    const words = pow.title.words()
    return {
      words,
      boxes: asked.map((box, at) => {
        const place = at < words.length ? { x: words[at].x, y: words[at].y } : { x: box.x, y: box.y }
        const data = context.getImageData(place.x, place.y, box.width, box.height).data
        const out: number[] = []
        for (let i = 0; i < data.length; i += 4) out.push((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
        return out
      })
    }
  }, boxes)

/** Launch with the chain and ESC through InfoLogo to the title. */
async function toTitle(): Promise<Launched> {
  const launched = await launchApp({ envFile: PHASE_ENV, coldStart: true })
  const { page } = launched
  await expect
    .poll(() =>
      page.evaluate(() => {
        const film = (window as unknown as { pow: Pow }).pow.film
        return film ? film.playing() === 'infologo' && film.frame() >= 0 : false
      })
    )
    .toBe(true)
  // exe: ESC raises the skip flag (0x47EB5D) and is a bound key (0x45D700);
  // the chain ends and the front end opens at launch (0x47DF95, 0x47DFEA).
  await tap(page, 'skipRest')
  await tap(page, 'boundControl')
  await expect(page.locator('#title')).toBeVisible()
  await expect.poll(() => title(page, 'up')).toBe(true)
  return launched
}

test('the title: title.bmp, PRESS ANY KEY bobbing under it, a coin flip, and a bound control to the menu', async () => {
  test.setTimeout(60_000)
  const launched = await toTitle()
  const { page } = launched
  try {
    const back = picture('title')
    const words = ['press', 'any', 'key'].map(picture)
    expect([back.width, back.height]).toEqual([640, 480])
    // exe: 0x45D14E..0x45D170 — PRESS ends 10 before ANY at 323 (0x45D08F),
    // KEY starts 10 after it, by the install's own widths.
    const xs = [323 - words[0].width - 10, 323, 323 + words[1].width + 10]

    // A strip of the picture well above the words' line, and each word's box.
    const strip = { x: 0, y: 380, width: 640, height: 40 }
    const shot = await frame(page, [
      ...words.map((word) => ({ x: 0, y: 0, width: word.width, height: word.height })),
      strip
    ])
    expect(shot.words.map((place) => place.x)).toEqual(xs)
    for (const place of shot.words) {
      // exe: 0x1BB (0x45D044) less 5 · the sine, truncated (0x4BC908, 0x45D1F6).
      expect(place.y).toBeGreaterThanOrEqual(438)
      expect(place.y).toBeLessThanOrEqual(448)
    }
    // exe: the picture blitted at (0, 0) (0x45D218..0x45D229), one texel to a
    // pixel.
    const expectedStrip: number[] = []
    for (let y = strip.y; y < strip.y + strip.height; y++) {
      for (let x = 0; x < strip.width; x++) expectedStrip.push(back.at(x, y))
    }
    expect(shot.boxes[3], 'title.bmp is not on the canvas one texel to a pixel').toEqual(expectedStrip)
    // exe: each word blitted with no flags (0x45D1D1, 0x44D54C): opaque, its
    // own texels at its place, ground and all.
    words.forEach((word, at) => {
      const expected: number[] = []
      for (let y = 0; y < word.height; y++) for (let x = 0; x < word.width; x++) expected.push(word.at(x, y))
      expect(shot.boxes[at], `${['PRESS', 'ANY', 'KEY'][at]} is not drawn opaque at its place`).toEqual(expected)
    })

    // The line ripples: the words do not all stand on one y at once for long
    // (exe: phases 0, 0x400, 0x800 at 5 steps a millisecond, 0x45D10B, 0x45D1DE).
    await expect
      .poll(async () => new Set((await title(page, 'words')).map((place) => place.y)).size)
      .toBeGreaterThan(1)
    // exe: entry 23 of the front end's bank, COINFLIP, played once as it opens
    // (0x45D1C8; anim/unplaced-sounds.md).
    expect(await title(page, 'heard')).toEqual(['COINFLIP'])

    // A bound control leaves it for the main menu (exe: 0x480870 at 0x45D243).
    await tap(page, 'boundControl')
    await expect(page.locator('#menu')).toBeVisible()
    await expect(page.locator('#title')).toBeHidden()
    expect(await title(page, 'up')).toBe(false)
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
  }
})

test('a click leaves the title too, and the main menu reached again does not bring it back', async () => {
  test.setTimeout(60_000)
  const launched = await toTitle()
  const { page } = launched
  try {
    // THE MOUSE (docs/facts/menu.md): an any-key screen takes a click anywhere.
    const box = await page.locator('#title-screen').boundingBox()
    if (!box) throw new Error('the title canvas has no box')
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page.locator('#menu')).toBeVisible()
    expect(await title(page, 'opened')).toBe(1)

    // exe: shown once a launch — it clears its own latch (0x45D0E0) and the
    // front end shows it only at the launch entry (0x427270..0x427297).
    // OPTIONS and ESC back reach the main menu again with no title.
    await page.mouse.move(0, 0)
    await choose(page, 'OPTIONS')
    await expect(page.locator('#options')).toBeVisible()
    await tap(page, 'menuEscape')
    await expect(page.locator('#menu')).toBeVisible()
    await expect(page.locator('#title')).toBeHidden()
    expect(await title(page, 'opened')).toBe(1)
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
  }
})
