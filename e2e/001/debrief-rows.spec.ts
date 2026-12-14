// PHASE 001 (frame) — the debrief's FIVE ROWS, read off the CANVAS.
//
// The page draws five rows always: the row loop's bound is a literal 5
// (`debrief/notes.md` § How many are FIELDED, 0x484B77, back to 0x4849A7).
// The fielded count (0x450AB0, called per row at 0x4849C0, compared at
// 0x4849C5) only picks the portrait: a row past it wears the plain face,
// with the uniform over it and the name under it all the same. The first
// real mission fields three (0x450AB0: 3 at position 1), so rows 4 and 5 are
// the bench. The face lands at (82, y − 12) and the uniform at (86, y − 4),
// y = 77 + 74·i (`debrief/notes.md` § What it draws).
//
// How it is read (docs/testing.md § A debug read is not a paint check): the
// page is painted with its rows and without them, and the canvas between the
// two says each portrait and each name LANDED. Which picture a row blitted is
// a debug read, `pow.debrief.drawn`, said as one. The canvas then tells the
// faces apart by itself: the bench wears the same face on the won page and
// the lost one, pixel for pixel, while a fielded pig's wounded face on the
// loss differs from its plain face on the win. No image file is loaded.

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { skinOf } from '../../src/lib/game/nations'
import type { DebriefRowDrawn } from '../../src/renderer/src/ui/debrief'

type Pow = {
  debrief?: {
    open(position: number, earned: number, won?: boolean): Promise<void>
    paint(angle: number, tokens: boolean, rows: boolean): void
    drawn(): DebriefRowDrawn[]
    close(): void
  }
}

const WIDTH = 640
/** The first real mission: three take the field (0x450AB0). */
const FIRST_MISSION = 1
const FIELDED = 3
const ROWS = 5
/** The page's own rows (0x4849A7..0x484B77): the row line, its pitch. */
const ROW_TOP = 77
const ROW_PITCH = 74
// exe: debrief/notes.md § What it draws — the face at (82, y−12).
const FACE = { x: 82, lift: 12 }
/** The portrait's box: the face and the uniform over it. */
const PORTRAIT = { width: 70, height: 60 }
/** The names, centred on x 215 at 90 + 73·i, small font. */
const NAME = { top: 90, pitch: 73, left: 160, right: 270, height: 12 }
/** The uniforms in file order, the order `skinOf` indexes (debrief/notes.md § The art). */
const UNIFORMS = ['unifeng', 'unifusa', 'uniffren', 'unifgerm', 'unifruss', 'unifjap', 'uniflard']

type Box = { left: number; top: number; width: number; height: number }

const portraitBox = (row: number): Box => ({
  left: FACE.x,
  top: ROW_TOP + ROW_PITCH * row - FACE.lift,
  ...PORTRAIT
})
const nameBox = (row: number): Box => ({
  left: NAME.left,
  top: NAME.top + NAME.pitch * row,
  width: NAME.right - NAME.left,
  height: NAME.height
})

const sameAt = (a: Uint8Array, b: Uint8Array, at: number): boolean =>
  a[at] === b[at] && a[at + 1] === b[at + 1] && a[at + 2] === b[at + 2]

/** Every pixel offset of `box`. */
function* offsets(box: Box): Generator<number> {
  for (let y = box.top; y < box.top + box.height; y++) {
    for (let x = box.left; x < box.left + box.width; x++) yield (y * WIDTH + x) * 4
  }
}

/** One page, painted with its rows and without them, and what it says it blitted. */
type Painted = { rows: Uint8Array; bare: Uint8Array; drawn: DebriefRowDrawn[] }

/** The page painted bare, then with its rows, each read off the canvas in the
 * SAME task as its paint: the page's own frame loop repaints it in between
 * otherwise. */
async function paintBoth(page: Page): Promise<Painted> {
  const read = await page.evaluate(() => {
    const debrief = (window as unknown as { pow: Pow }).pow.debrief
    if (!debrief) throw new Error('no pow.debrief')
    const canvas = document.getElementById('debrief-screen') as HTMLCanvasElement | null
    if (!canvas) throw new Error('no debrief canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no 2d context on the debrief')
    const bytes = (): string => {
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data
      let binary = ''
      for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000))
      return btoa(binary)
    }
    debrief.paint(0, false, false)
    const bare = bytes()
    debrief.paint(0, false, true)
    return { bare, rows: bytes(), drawn: debrief.drawn() }
  })
  const decode = (encoded: string): Uint8Array => new Uint8Array(Buffer.from(encoded, 'base64'))
  return { bare: decode(read.bare), rows: decode(read.rows), drawn: read.drawn }
}

async function paintPage(page: Page, won: boolean): Promise<Painted> {
  // The squad `pow.debrief.open` stands up: eight pigs, all standing, slot
  // i of identity i, nation 0 — so row i's faces are Facepc{i+1} and
  // facepcw{i+1}.
  await page.evaluate(
    ({ position, won }) => (window as unknown as { pow: Pow }).pow.debrief?.open(position, 0, won),
    { position: FIRST_MISSION, won }
  )
  await expect(page.locator('#debrief')).toBeVisible()
  return paintBoth(page)
}

/** How many pixels of `box` the rows laid down over the bare page. */
const ink = (painted: Painted, box: Box): number => {
  let count = 0
  for (const at of offsets(box)) if (!sameAt(painted.rows, painted.bare, at)) count++
  return count
}

/** Of the pixels of `box` the rows laid down on BOTH pages, how many differ in
 * colour between them — 0 where the two pages blitted the same picture. */
const differAcross = (a: Painted, b: Painted, box: Box): { shared: number; differ: number } => {
  let shared = 0
  let differ = 0
  for (const at of offsets(box)) {
    if (sameAt(a.rows, a.bare, at) || sameAt(b.rows, b.bare, at)) continue
    shared++
    if (!sameAt(a.rows, b.rows, at)) differ++
  }
  return { shared, differ }
}

test('after the first mission, five rows on either page, the bench in its plain face', async ({ app }) => {
  const { page } = app
  const won = await paintPage(page, true)
  const lost = await paintPage(page, false)
  const uniform = UNIFORMS[skinOf(0)]

  for (const [verdict, painted] of [['won', won], ['lost', lost]] as const) {
    expect(painted.drawn.length, `${verdict}: five rows, always (0x484B77)`).toBe(ROWS)
    for (let row = 0; row < ROWS; row++) {
      // exe: 0x4848CF..0x4848EF — a loss gives every occupied slot the
      // wounded state; 0x4849C5..0x4849CF — past the fielded count the face
      // drops to the bare identity, so the bench is plain on either page.
      const wounded = verdict === 'lost' && row < FIELDED
      expect(painted.drawn[row], `${verdict}, row ${row + 1}: what it blitted (a debug read)`).toEqual({
        face: wounded ? `facepcw${row + 1}` : `Facepc${row + 1}`,
        uniform,
        name: `PIG ${row + 1}`
      })
      // The paint check: the portrait and the name landed on the canvas.
      expect(ink(painted, portraitBox(row)), `${verdict}, row ${row + 1}: its portrait is on the canvas`).toBeGreaterThan(1000)
      expect(ink(painted, nameBox(row)), `${verdict}, row ${row + 1}: its name is printed`).toBeGreaterThan(20)
    }
  }

  // The canvas tells the faces apart: the bench is the same picture on both
  // pages, a fielded pig's wounded face on the loss is not its plain one.
  for (let row = 0; row < ROWS; row++) {
    const { shared, differ } = differAcross(won, lost, portraitBox(row))
    expect(shared, `row ${row + 1}: the portrait lands on both pages`).toBeGreaterThan(1000)
    if (row < FIELDED) expect(differ, `row ${row + 1}: wounded on the loss, plain on the win`).toBeGreaterThan(100)
    else expect(differ, `row ${row + 1}: the bench wears the plain face on either page`).toBe(0)
  }

  expect(app.errors()).toEqual([])
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.close())
})
