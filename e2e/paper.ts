// THE NEWSPAPER'S PAGE as the exe composes it, and the canvas held to it
// (src/renderer/src/ui/newspaper.ts). How the blocks are keyed is read in
// `pigmap/notes.md` § The NEWSPAPER; e2e/001/newspaper.spec.ts says it whole.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { GAME_DIR } from './launch'
import { parseBmp } from '../src/lib/formats/bmp'
import type { Bmp } from '../src/lib/formats/bmp'
import type { FRONT_PAGES, PaperPage } from '../src/lib/game/newspaper'

const WIDTH = 640
const HEIGHT = 480
// exe: 0x45C9A9..0x45C9BD — the story's rect starts at (0x17, 0x90).
const STORY_AT = { x: 23, y: 144 }
// exe: 0x45CA21..0x45CA32 — the photo's at (0x135, 0x6F).
const PHOTO_AT = { x: 309, y: 111 }

const paper = (name: string): Bmp =>
  parseBmp(readFileSync(path.join(GAME_DIR, 'Language', 'Tims', 'Papers', `${name}.bmp`)))

/** Blit `block` onto `frame` at `at`, leaving through every texel that
 * matches the block's own top-left texel — the exe's source key. */
function keyedBlit(frame: Uint8Array, block: Bmp, at: { x: number; y: number }): void {
  const key = [block.rgba[0], block.rgba[1], block.rgba[2]]
  for (let y = 0; y < block.height; y++) {
    for (let x = 0; x < block.width; x++) {
      const from = (y * block.width + x) * 4
      if (
        block.rgba[from] === key[0] &&
        block.rgba[from + 1] === key[1] &&
        block.rgba[from + 2] === key[2]
      ) {
        continue
      }
      const to = ((at.y + y) * WIDTH + at.x + x) * 4
      frame.set(block.rgba.subarray(from, from + 4), to)
    }
  }
}

/** The page the exe composes: front opaque, then story, then photo, keyed. */
function expectedPage(front: string, story: string, photo: string): Uint8Array {
  const page = paper(front)
  expect(`${page.width}x${page.height}`).toBe(`${WIDTH}x${HEIGHT}`)
  const frame = new Uint8Array(page.rgba)
  keyedBlit(frame, paper(story), STORY_AT)
  keyedBlit(frame, paper(photo), PHOTO_AT)
  return frame
}

/** The paper's canvas, every pixel, as bytes. */
async function canvasBytes(page: Page): Promise<Uint8Array> {
  const encoded = await page.evaluate(() => {
    const canvas = document.getElementById('paper-screen') as HTMLCanvasElement | null
    if (!canvas) throw new Error('no paper canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no 2d context on the paper')
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let binary = ''
    for (let i = 0; i < data.length; i += 0x8000) {
      binary += String.fromCharCode(...data.subarray(i, i + 0x8000))
    }
    return btoa(binary)
  })
  return new Uint8Array(Buffer.from(encoded, 'base64'))
}

/** How many pixels differ in colour, and how many still show `red`. */
function compare(
  drawn: Uint8Array,
  wanted: Uint8Array,
  red: number[][]
): { differ: number; red: number } {
  let differ = 0
  let reds = 0
  for (let i = 0; i < wanted.length; i += 4) {
    if (drawn[i] !== wanted[i] || drawn[i + 1] !== wanted[i + 1] || drawn[i + 2] !== wanted[i + 2]) {
      differ++
    }
    if (red.some((c) => drawn[i] === c[0] && drawn[i + 1] === c[1] && drawn[i + 2] === c[2])) reds++
  }
  return { differ, red: reds }
}

/**
 * The paper on the screen is `front` with this photo and story, pixel for
 * pixel. The page leaves by itself after ten seconds, so ask while it stands.
 */
export async function expectPaper(
  page: Page,
  front: (typeof FRONT_PAGES)[number],
  sheet: PaperPage
): Promise<void> {
  await expect(page.locator('#paper')).toBeVisible()
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const { pow } = window as unknown as { pow: { paper?: { ready(): boolean } } }
          if (!pow.paper) throw new Error('no pow.paper')
          return pow.paper.ready()
        }),
      { message: 'the three bitmaps never came in' }
    )
    .toBe(true)
  // Let a frame draw them.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))))
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))))

  const wanted = expectedPage(front, `text${sheet.story}`, `pic${String(sheet.photo).padStart(2, '0')}`)
  const drawn = await canvasBytes(page)
  expect(drawn.length).toBe(wanted.length)
  // Measured: the stories ship on 252,3,15, the photos on 255,0,0.
  const result = compare(drawn, wanted, [
    [252, 3, 15],
    [255, 0, 0]
  ])
  expect(result.red, 'the red key field is on the page').toBe(0)
  expect(result.differ, 'pixels the exe would not draw').toBe(0)
}
