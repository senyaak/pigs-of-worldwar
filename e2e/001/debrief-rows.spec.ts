// PHASE 001 (frame) — the debrief's FIVE ROWS, read off the CANVAS.
//
// The page draws five rows always: the row loop's bound is a literal 5
// (`debrief/notes.md` § How many are FIELDED, 0x484B77, back to 0x4849A7).
// The fielded count (0x450AB0, called per row at 0x4849C0, compared at
// 0x4849C5) only picks the portrait: a row past it wears the plain face,
// with the uniform over it and the name under it all the same. The first
// real mission fields three (0x450AB0: 3 at position 1), so rows 4 and 5 are
// the bench. Each portrait is held, pixel for pixel, to the exe's blits: the
// face at (82, y − 12) and the uniform at (86, y − 4), y = 77 + 74·i
// (`debrief/notes.md` § What it draws), both colour-keyed.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { GAME_DIR } from '../launch'
import { parseBmp } from '../../src/lib/formats/bmp'
import { punchMagenta } from '../../src/lib/formats/alpha'
import { skinOf } from '../../src/lib/game/nations'

type Pow = {
  debrief?: {
    open(position: number, earned: number, won?: boolean): Promise<void>
    paint(angle: number, tokens: boolean): void
    close(): void
  }
}

const WIDTH = 640
/** The first real mission: three take the field (0x450AB0). */
const FIRST_MISSION = 1
const FIELDED = 3
/** The page's own rows (0x4849A7..0x484B77): the row line, its pitch. */
const ROW_TOP = 77
const ROW_PITCH = 74
// exe: debrief/notes.md § What it draws — the face at (82, y−12), the
// uniform under it at (86, y−4).
const FACE = { x: 82, lift: 12 }
const UNIFORM = { x: 86, lift: 4 }
/** The names, centred on x 215 at 90 + 73·i, small font. */
const NAME = { top: 90, pitch: 73, left: 160, right: 270, height: 12 }
/** The uniforms in file order, the order `skinOf` indexes (debrief/notes.md § The art). */
const UNIFORMS = ['unifeng', 'unifusa', 'uniffren', 'unifgerm', 'unifruss', 'unifjap', 'uniflard']

type Picture = { width: number; height: number; rgba: Uint8Array }

const art = (name: string): Picture => {
  const bmp = parseBmp(readFileSync(path.join(GAME_DIR, 'Language', 'Tims', 'debrief', `${name}.bmp`)))
  return { width: bmp.width, height: bmp.height, rgba: punchMagenta(bmp) }
}

/** Blit `picture` onto `frame` at `at`, leaving its punched texels through. */
function keyedBlit(frame: Uint8Array, picture: Picture, at: { x: number; y: number }): void {
  for (let y = 0; y < picture.height; y++) {
    for (let x = 0; x < picture.width; x++) {
      const from = (y * picture.width + x) * 4
      if (picture.rgba[from + 3] === 0) continue
      frame.set(picture.rgba.subarray(from, from + 4), ((at.y + y) * WIDTH + at.x + x) * 4)
    }
  }
}

/** The page's canvas, every pixel. */
async function canvasBytes(page: Page): Promise<Uint8Array> {
  const encoded = await page.evaluate(() => {
    const canvas = document.getElementById('debrief-screen') as HTMLCanvasElement | null
    if (!canvas) throw new Error('no debrief canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no 2d context on the debrief')
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let binary = ''
    for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000))
    return btoa(binary)
  })
  return new Uint8Array(Buffer.from(encoded, 'base64'))
}

/** How many pixels of the portrait box of row `row` differ from `wanted`. */
function portraitDiffers(drawn: Uint8Array, wanted: Uint8Array, row: number): number {
  const top = ROW_TOP + ROW_PITCH * row - FACE.lift
  let differ = 0
  for (let y = top; y < top + 60; y++) {
    for (let x = FACE.x; x < FACE.x + 70; x++) {
      const at = (y * WIDTH + x) * 4
      if (drawn[at] !== wanted[at] || drawn[at + 1] !== wanted[at + 1] || drawn[at + 2] !== wanted[at + 2]) differ++
    }
  }
  return differ
}

/** How many pixels of the name strip of row `row` differ from the backdrop. */
function nameInk(drawn: Uint8Array, backdrop: Picture, row: number): number {
  const top = NAME.top + NAME.pitch * row
  let ink = 0
  for (let y = top; y < top + NAME.height; y++) {
    for (let x = NAME.left; x < NAME.right; x++) {
      const at = (y * WIDTH + x) * 4
      if (drawn[at] !== backdrop.rgba[at] || drawn[at + 1] !== backdrop.rgba[at + 1] || drawn[at + 2] !== backdrop.rgba[at + 2]) ink++
    }
  }
  return ink
}

/** The portrait the exe blits for row `row`: `face` over the backdrop, the
 * team's uniform over that. */
function portrait(backdrop: Picture, face: string, row: number): Uint8Array {
  const frame = new Uint8Array(backdrop.rgba)
  const top = ROW_TOP + ROW_PITCH * row
  keyedBlit(frame, art(face), { x: FACE.x, y: top - FACE.lift })
  keyedBlit(frame, art(UNIFORMS[skinOf(0)]), { x: UNIFORM.x, y: top - UNIFORM.lift })
  return frame
}

for (const won of [true, false]) {
  test(`after the first mission ${won ? 'won' : 'lost'}, five rows, the bench in its plain face`, async ({ app }) => {
    const { page } = app
    // The squad `pow.debrief.open` stands up: eight pigs, all standing, slot
    // i of identity i, nation 0 — so row i's faces are Facepc{i+1} and
    // facepcw{i+1}.
    await page.evaluate(
      ({ position, won }) => (window as unknown as { pow: Pow }).pow.debrief?.open(position, 0, won),
      { position: FIRST_MISSION, won }
    )
    await expect(page.locator('#debrief')).toBeVisible()
    await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.paint(0, false))
    const drawn = await canvasBytes(page)
    // exe: 0x484819 — pigbkpc1 on a win, pigbkpc2 on a loss.
    const backdrop = art(won ? 'Pigbkpc1' : 'Pigbkpc2')

    for (let row = 0; row < 5; row++) {
      // exe: 0x4848CF..0x4848EF — a loss gives every occupied slot the
      // wounded state; 0x4849C5..0x4849CF — past the fielded count the face
      // drops to the bare identity, so the bench is plain on either page.
      const wounded = !won && row < FIELDED
      const plain = `Facepc${row + 1}`
      const hurt = `facepcw${row + 1}`
      const wanted = portrait(backdrop, wounded ? hurt : plain, row)
      const other = portrait(backdrop, wounded ? plain : hurt, row)
      expect(portraitDiffers(drawn, wanted, row), `row ${row + 1}: the ${wounded ? 'wounded' : 'plain'} face and uniform`).toBe(0)
      // The two faces differ where it shows, so the match above tells them apart.
      expect(portraitDiffers(drawn, other, row), `row ${row + 1}: not the other face`).toBeGreaterThan(100)
      // The name is printed on every row, the bench's too.
      expect(nameInk(drawn, backdrop, row), `row ${row + 1}: its name is printed`).toBeGreaterThan(20)
    }
    expect(app.errors()).toEqual([])
    await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.close())
  })
}
