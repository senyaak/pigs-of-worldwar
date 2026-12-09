// PHASE 001 (frame) — THE NEWSPAPER as it lands on the canvas.
//
// What the exe does to the page (`pigmap/notes.md` § The NEWSPAPER, 0x45C700):
// the OWN nation's front page blitted opaque (flags 0, 0x45CAA6), then the
// story and the photo blitted with DDBLT_KEYSRC (flags 0x8000, 0x45CACD and
// 0x45CAF3). Both were loaded by 0x44D9C0 with its second argument 1
// (0x45C8E3, 0x45C902), which sets the source key through 0x44B170 with the
// colour -1 — and 0x44B070 handed -1 sets no pixel and reads the surface's
// FIRST pixel back as the key. So each block keys out its own top-left
// texel's colour: the red field both ship on (252,3,15 behind the stories,
// 255,0,0 behind the photos and text26 — measured). No tint anywhere: no
// nation colour reaches the page.
//
// Play saw the field instead: "газеты кстати както странно красятся - у меня
// красныйм хотя я за синим" — two red blocks on a BLUE player's page, because
// the blocks were punched on magenta, which neither carries.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { GAME_DIR } from '../launch'
import { parseBmp } from '../../src/lib/formats/bmp'
import type { Bmp } from '../../src/lib/formats/bmp'
import { FRONT_PAGES, paperFor } from '../../src/lib/game/newspaper'
import { skinOf } from '../../src/lib/game/nations'

type Pow = {
  paper?: {
    open(nation: number, survivors: number, points: number, position: number, mapId: number): void
    ready(): boolean
  }
}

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

// The two BLUE nations of the map's colours (0x4D34E0 in ART order: American
// 8FACD4, French 6E7DC3; `pigmap/notes.md`) — as SELECT TEAM numbers them
// (docs/facts/nations.md): 1 French, 2 American.
for (const [nation, label] of [
  [1, 'French'],
  [2, 'American']
] as const) {
  test(`the ${label} (blue) player's paper is the page untinted, its blocks keyed on their corner`, async ({
    app
  }) => {
    const { page } = app
    // A flawless win at position 2 on a map with no special page: photo 5,
    // story 17 + 2 mod 4 (lib/game/newspaper.ts, 0x45CB68).
    const win = { survivors: 5, points: 2, position: 2, mapId: 25 }
    const sheet = paperFor(win.survivors, win.points, win.position, win.mapId)
    const story = `text${sheet.story}`
    const photo = `pic${String(sheet.photo).padStart(2, '0')}`
    const front = FRONT_PAGES[skinOf(nation)]
    expect(front).toBe(label.toLowerCase())

    await page.evaluate(
      ({ nation, win }) => {
        const pow = (window as unknown as { pow: Pow }).pow
        if (!pow.paper) throw new Error('no pow.paper')
        pow.paper.open(nation, win.survivors, win.points, win.position, win.mapId)
      },
      { nation, win }
    )
    await expect(page.locator('#paper')).toBeVisible()
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const pow = (window as unknown as { pow: Pow }).pow
            if (!pow.paper) throw new Error('no pow.paper')
            return pow.paper.ready()
          }),
        { message: 'the three bitmaps never came in' }
      )
      .toBe(true)
    // Let a frame draw them.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))))
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))))

    const wanted = expectedPage(front, story, photo)
    const drawn = await canvasBytes(page)
    expect(drawn.length).toBe(wanted.length)
    // Measured: the stories ship on 252,3,15, the photos on 255,0,0.
    const result = compare(drawn, wanted, [
      [252, 3, 15],
      [255, 0, 0]
    ])
    expect(result.red, 'the red key field is on the page').toBe(0)
    expect(result.differ, 'pixels the exe would not draw').toBe(0)

    expect(app.errors()).toEqual([])
  })
}
