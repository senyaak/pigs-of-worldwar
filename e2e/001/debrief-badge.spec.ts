// PHASE 001 (frame) — the class badges on the debrief, read off the CANVAS.
//
// The page draws each pig's badge out of a table of its own at 0x4D35C8
// (`debrief/notes.md`), not the 0x4D29C0 the player screen reads, and its row
// 16 is the legend twice: a class-16 pig wears two medals, the second drawn
// over the first's right half. The page is painted twice, every pig a GRUNT
// (row 0, nothing drawn) and then with the classes under test, and what changed
// in each row's badge band is where its pictures were laid down.

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'

/** The page's debug surface, as far as this spec reaches into it (input/pow.ts). */
type Pow = {
  debrief?: {
    open(position: number, earned: number, ranks: number[]): Promise<void>
    paint(angle: number, tokens: boolean): void
    close(): void
  }
}

type Pixel = { x: number; y: number; colour: number[] }

/** A position past the first mission, where all five slots are fielded. */
const FIVE_FIELDED = 2
const GRUNT = 0
const HERO = 14
const CLASS_16 = 16

// exe: debrief/notes.md § What it draws — the names at y 0x72 + 0x49·i (pitch
// 73), the badges centred on x 0xD7 = 215; the badge row is the remake's
// 24 below the name (ui/debrief.ts), and every badge BMP is 24 tall.
const NAME_TOP = 90
const NAME_PITCH = 73
const BADGE_DROP = 24
const BADGE_HEIGHT = 24
const CENTRE = 215
/** Every badge picture is 52 wide (`Language/Tims/debrief/pc*.bmp`). */
const BADGE_WIDTH = 52

/**
 * Paint the won page with every pig a GRUNT, then with `ranks`, and return per
 * slot the pixels of its badge band that changed, with their colour after.
 */
async function badgesPainted(page: Page, ranks: number[]): Promise<Pixel[][]> {
  const bare = ranks.map(() => GRUNT)
  const read = async (classes: number[]): Promise<number[]> => {
    await page.evaluate(
      ({ position, classes }) =>
        (window as unknown as { pow: Pow }).pow.debrief?.open(position, 0, classes),
      { position: FIVE_FIELDED, classes }
    )
    return page.evaluate(() => {
      const pow = (window as unknown as { pow: Pow }).pow
      if (!pow.debrief) throw new Error('no pow.debrief')
      pow.debrief.paint(0, false)
      const canvas = document.getElementById('debrief-screen') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no 2d context')
      return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data)
    })
  }
  const under = await read(bare)
  const over = await read(ranks)
  const width = 640
  return ranks.map((_, slot) => {
    const top = NAME_TOP + NAME_PITCH * slot + BADGE_DROP
    const pixels: Pixel[] = []
    for (let y = top; y < top + BADGE_HEIGHT; y++) {
      for (let x = CENTRE - BADGE_WIDTH; x < CENTRE + BADGE_WIDTH; x++) {
        const at = (y * width + x) * 4
        const a = under.slice(at, at + 3)
        const b = over.slice(at, at + 3)
        if (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]) continue
        pixels.push({ x, y: y - top, colour: b })
      }
    }
    return pixels
  })
}

const span = (pixels: Pixel[]): { left: number; right: number } => ({
  left: Math.min(...pixels.map((pixel) => pixel.x)),
  right: Math.max(...pixels.map((pixel) => pixel.x))
})

test('a class-16 pig wears the legend twice, a HERO once', async ({ app }) => {
  const { page } = app
  const [double, single, bare] = await badgesPainted(page, [CLASS_16, HERO, GRUNT, GRUNT, GRUNT])
  // The picture, for the reviewer on this machine (test-results/, ignored —
  // the art is the original's and is not committed or posted).
  await page.locator('#debrief-screen').screenshot({ path: test.info().outputPath('debrief-badges.png') })
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.close())

  // A GRUNT is bare (0x4D35C8 row 0: −1, −1).
  expect(bare).toHaveLength(0)
  // The HERO's one legend (row 14: 5, −1), centred: x − 26 (0x484A81).
  expect(single.length).toBeGreaterThan(100)
  const one = span(single)
  expect(one.left).toBeGreaterThanOrEqual(CENTRE - BADGE_WIDTH / 2)
  expect(one.right).toBeLessThan(CENTRE + BADGE_WIDTH / 2)

  // Class 16 (row 16: 5, 5): the first legend at x − ¾·52 = x − 39, the
  // second at x − ¼·52 = x − 13 (0x484AF7, 0x484B25) — 13 px either side of
  // where the HERO's one stands, so its painted span is 26 px wider.
  const two = span(double)
  expect(two.left).toBe(one.left - 13)
  expect(two.right).toBe(one.right + 13)
  // The second, drawn last, is the whole legend: every pixel the HERO's
  // badge laid down is there 13 px to the right, in the same colour.
  const seen = new Map(double.map((pixel) => [`${pixel.x},${pixel.y}`, pixel.colour]))
  for (const pixel of single) {
    expect(seen.get(`${pixel.x + 13},${pixel.y}`), `(${pixel.x + 13}, ${pixel.y})`).toEqual(pixel.colour)
  }
})
