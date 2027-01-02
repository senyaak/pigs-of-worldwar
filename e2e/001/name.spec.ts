// PHASE 001 — PLEASE NAME YOUR TEAM, record 15.
//
// The screen has no bars: the alphabet is one string and the cursor is an
// index into it, with three keys past its end (`lib/game/nameEntry.ts`, and
// `unit/nameEntry.spec.ts` for the rules). What this spec is for is the SCREEN
// — that it arrives, paints, takes a name and carries it into the campaign.

import fs from 'node:fs'
import path from 'node:path'

import { expect } from '@playwright/test'

import { parse } from '../../src/lib/game/save'
import { test } from '../app'
import { SAVE_DIR } from '../launch'
import { FIRST_ARMY, choose, labels, lightRow, nameTeam, saveArmy, selection, squadStands, startMission } from '../menu'
import { tap } from '../controller'
import { holdClock, letClockGo } from '../heldClock'

const typed = (page: import('@playwright/test').Page): Promise<string> =>
  page.evaluate(() => {
    const hooks = (window as unknown as { pow?: { nameScreen?: { typed(): string } } }).pow
      ?.nameScreen
    if (!hooks) throw new Error('the name screen is not up')
    return hooks.typed()
  })

/** The screen refuses a press while it is still driving in — the exe's own
 * gate, and the reason `lightBar` waits on the same thing. */
const settled = async (page: import('@playwright/test').Page): Promise<void> => {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const hooks = (window as unknown as { pow?: { nameScreen?: { flipping(): boolean } } })
            .pow?.nameScreen
          return hooks ? hooks.flipping() : true
        }),
      { message: 'the name screen is still driving in' }
    )
    .toBe(false)
}

const type = (page: import('@playwright/test').Page, text: string): Promise<void> =>
  page.evaluate((characters) => {
    const hooks = (window as unknown as { pow?: { nameScreen?: { type(c: string): void } } }).pow
      ?.nameScreen
    if (!hooks) throw new Error('the name screen is not up')
    for (const character of characters) hooks.type(character)
  }, text)

/** NEW GAME up to the first army's name entry, standing. */
async function openName(page: import('@playwright/test').Page): Promise<void> {
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await settled(page)
}

/** The keys' cells, past the 42 letters (frontend/name-entry.md § The
 * alphabet). */
const DELETE = 42
const SPACE = 43
const OK = 44

/** The cursor walked onto `cell`: along its row, then up or down its column
 * without wrapping, since the last row is short of letters. */
async function walkTo(page: import('@playwright/test').Page, cell: number): Promise<void> {
  const columnOf = (at: number): number => (at >= DELETE ? 10 : at % 10)
  for (let i = 0; i < 11 && columnOf(await selection(page, 'nameScreen')) !== columnOf(cell); i++) await tap(page, 'menuRight')
  for (let i = 0; i < 5; i++) {
    const at = await selection(page, 'nameScreen')
    if (at === cell) break
    await tap(page, at > cell ? 'menuUp' : 'menuDown')
  }
  expect(await selection(page, 'nameScreen')).toBe(cell)
}

/** What the front end's bank has played, read off MULTI-PLAYER, which has it
 * once it has been opened. */
const heard = (page: import('@playwright/test').Page): Promise<string[]> =>
  page.evaluate(() => {
    const view = (window as unknown as { pow?: { multiPlayer?: { heard(): string[] } } }).pow?.multiPlayer
    if (!view) throw new Error('window.pow.multiPlayer is missing')
    return view.heard()
  })

test('an army chosen opens the name entry, and it paints', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()

  // Really painted, the same reading the other two screens get.
  const distinctColors = async (): Promise<number> =>
    page.evaluate(() => {
      const canvas = document.getElementById('name-screen') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) return -1
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      const seen = new Set<number>()
      for (let i = 0; i < pixels.length; i += 4) {
        seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2])
      }
      return seen.size
    })
  await expect.poll(distinctColors, { message: 'the painted name screen' }).toBeGreaterThan(50)

  // exe: 0x42CFCD..0x42CFE4 — it opens on OK, and nothing has been typed.
  await settled(page)
  expect(await selection(page, 'nameScreen')).toBe(OK)
  expect(await typed(page)).toBe('')

  // BACKSPACE with nothing typed is SELECT TEAM again…
  await tap(page, 'menuBack')
  await expect(page.locator('#team')).toBeVisible()

  // …and with a name typed it drops the last letter: it puts the cursor on
  // DELETE and presses it (exe: 0x42D969..0x42D988), each time until none is
  // left.
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await settled(page)
  await type(page, 'PIG')
  for (const left of ['PI', 'P', '']) {
    await tap(page, 'menuBack')
    expect(await typed(page)).toBe(left)
    expect(await selection(page, 'nameScreen')).toBe(DELETE)
  }
  await expect(page.locator('#name')).toBeVisible()
  await tap(page, 'menuBack')
  await expect(page.locator('#team')).toBeVisible()
  expect(app.errors()).toEqual([])
})

/** A rectangle of the name screen's canvas, in its own 640×480 pixels. */
interface Ink {
  left: number
  right: number
  top: number
  bottom: number
}

/** A pixel of the canvas: `[x, y]` and its colour. */
type Pixel = [number, number, number]

/** The pieces `inkOver` can push off the canvas: the title's box, the typed
 * line's, or the letter grid's (`pow.screen.layout.name`). */
type Part = 'title' | 'line' | 'grid'

/** The rows each part is looked for in, so that one's blink is not read as
 * another's ink. */
const ROWS: Record<Part, [number, number]> = { title: [0, 80], line: [80, 120], grid: [165, 335] }

/**
 * Where `part` is painted on each of the next `frames` frames: the canvas with
 * its box pushed off it, one frame of the held clock, and then every frame with
 * it on; the pixels that differ are its. A frontend particle passing through
 * would differ too, so the frames run with none alive, and a reading one was
 * born in is null and taken again.
 */
const inkOver = async (page: import('@playwright/test').Page, part: Part, frames: number): Promise<Pixel[][]> => {
  let read: Pixel[][] | null = null
  await expect
    .poll(
      async () => {
        read = await page.evaluate(
          async ({ which, frames, rows: [top, bottom] }) => {
            const pow = (
              window as unknown as {
                pow: {
                  frontendParticles: { counts(): { puffs: number; sparks: number; sparkles: number } }
                  screen: {
                    layout: { name: { text: { title: { x: number }; name: { x: number } }; grid: { x: number } } }
                  }
                }
              }
            ).pow
            const clock = window.heldClock
            if (!clock) throw new Error('the clock is running: hold it before reading the ink')
            const canvas = document.getElementById('name-screen') as HTMLCanvasElement
            const context = canvas.getContext('2d')
            if (!context) throw new Error('#name-screen has no 2d context')
            const quiet = (): boolean => {
              const counts = pow.frontendParticles.counts()
              return counts.puffs + counts.sparks + counts.sparkles === 0
            }
            const read = (): Uint8ClampedArray => context.getImageData(0, top, canvas.width, bottom - top).data
            await clock.until('the last particle gone', quiet, 20_000)
            const { text, grid } = pow.screen.layout.name
            const box = which === 'title' ? text.title : which === 'line' ? text.name : grid
            const home = box.x
            box.x = -100000
            await clock.frame()
            const off = read()
            box.x = home
            const seen: [number, number, number][][] = []
            for (let i = 0; i < frames; i++) {
              await clock.frame()
              if (!quiet()) return null
              const on = read()
              const pixels: [number, number, number][] = []
              for (let at = 0; at < on.length; at += 4) {
                if (on[at] === off[at] && on[at + 1] === off[at + 1] && on[at + 2] === off[at + 2]) continue
                const pixel = at / 4
                pixels.push([
                  pixel % canvas.width,
                  top + Math.floor(pixel / canvas.width),
                  (on[at] << 16) | (on[at + 1] << 8) | on[at + 2]
                ])
              }
              seen.push(pixels)
            }
            return seen
          },
          { which: part, frames, rows: ROWS[part] }
        )
        return read !== null
      },
      { message: `${frames} frames of the name screen with no particle on them, for the ${part}`, timeout: 20_000 }
    )
    .toBe(true)
  if (read === null) throw new Error(`no reading of the ${part}`)
  return read
}

/** The front end's frames until one of them looks as `want` does in `seen`,
 * whole rounds of a blink read just before. */
const stepTo = async (page: import('@playwright/test').Page, seen: boolean[], want: boolean): Promise<void> => {
  const frames = seen.indexOf(want) + 1
  if (frames === 0) throw new Error(`no frame of the blink is ${want ? 'on' : 'off'}`)
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) await window.heldClock?.frame()
  }, frames)
}

/** The screen's picture, kept with the run's results. */
const picture = async (page: import('@playwright/test').Page, name: string): Promise<void> => {
  await page.locator('#name').screenshot({ path: test.info().outputPath(`${name}.png`) })
}

/** How long each run of equal frames in `seen` is, going round. */
const runsOf = (seen: boolean[]): { on: number[]; off: number[] } => {
  const start = seen.findIndex((one, i) => one !== seen[(i + seen.length - 1) % seen.length])
  const runs: { on: number[]; off: number[] } = { on: [], off: [] }
  if (start < 0) return runs
  const round = [...seen.slice(start), ...seen.slice(0, start)]
  for (let at = 0; at < round.length; ) {
    let end = at
    while (end < round.length && round[end] === round[at]) end++
    ;(round[at] ? runs.on : runs.off).push(end - at)
    at = end
  }
  return runs
}

/** The rectangle `pixels` fill. */
const boundsOf = (pixels: Pixel[]): Ink => {
  const ink = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  for (const [x, y] of pixels) {
    ink.left = Math.min(ink.left, x)
    ink.right = Math.max(ink.right, x)
    ink.top = Math.min(ink.top, y)
    ink.bottom = Math.max(ink.bottom, y)
  }
  return ink
}

/** Where runs of inked coordinates start: `values` sorted, a new run wherever
 * a gap of more than `gap` opens. */
const runStarts = (values: number[], gap: number): number[] => {
  const sorted = [...new Set(values)].sort((a, b) => a - b)
  return sorted.filter((value, i) => i === 0 || value - sorted[i - 1] > gap)
}

test('the title is painted in the exe’s own box, centred on 317.5 with its top at 21', async ({ app }) => {
  const { page } = app
  await openName(page)

  await holdClock(page)
  const [ink] = await inkOver(page, 'title', 1)
  const read = boundsOf(ink)
  // exe: frontend/title-origin.md, frontend/name-entry.md § The title — kind
  // 0's arm prints in its own box (208, 36) 600 wide at the origin
  // (0, [0x51296C]), 0x428754..0x428772, which folds at rest to x 130..505,
  // centred on 317.5, top 21. A glyph's ink can start a pixel inside its cell
  // and the pen is truncated, so the centre is held to two pixels and the top
  // to the first three rows.
  expect(Math.abs((read.left + read.right + 1) / 2 - 317.5)).toBeLessThanOrEqual(2)
  expect(read.top).toBeGreaterThanOrEqual(21)
  expect(read.top).toBeLessThanOrEqual(23)
  expect(app.errors()).toEqual([])
})

test('the grid is painted ten across and five down from (225, 174), the keys at x 389', async ({ app }) => {
  const { page } = app
  await openName(page)

  // The cell under the cursor blinks in ten frames: all of the grid is on the
  // most inked of them.
  await holdClock(page)
  const ink = (await inkOver(page, 'grid', 10)).reduce((most, one) => (one.length > most.length ? one : most))
  const whole = boundsOf(ink)
  // exe: frontend/name-entry.md § Folded to the screen (name-grid.py) — at
  // rest the first letter's pen is (225, 174), the two icons are blitted at
  // (389, 172) and (389, 206) and OK printed at (389, 242); the last row,
  // 8 and 9, at y 310. A glyph's ink can start a pixel or two inside its cell,
  // and an icon inside its sprite, so each edge is held to a few pixels.
  expect(whole.left).toBeGreaterThanOrEqual(225)
  expect(whole.left).toBeLessThanOrEqual(227)
  expect(whole.top).toBeGreaterThanOrEqual(172)
  expect(whole.top).toBeLessThanOrEqual(176)
  expect(whole.bottom).toBeGreaterThanOrEqual(320)
  expect(whole.bottom).toBeLessThanOrEqual(326)

  // The LETTERS are everything left of the keys' column, which starts at 389.
  const letters = ink.filter(([x]) => x < 389)
  const keys = ink.filter(([x]) => x >= 389)
  // exe: frontend/name-entry.md § The layout, 0x43143B, 0x4314FB — rows 34
  // apart: five bands of letters from 174, each starting within the first
  // rows of its cell.
  const rows = runStarts(letters.map(([, y]) => y), 4)
  expect(rows).toHaveLength(5)
  rows.forEach((top, row) => {
    expect(top - (174 + 34 * row)).toBeGreaterThanOrEqual(0)
    expect(top - (174 + 34 * row)).toBeLessThanOrEqual(2)
  })
  // exe: frontend/name-entry.md § The shape and § The layout,
  // 0x4313B6..0x431409, 0x43148C..0x4314BA — ten letters across the first
  // row, cells 16 apart from 225, each glyph centred in its 7-wide cell.
  const firstRow = letters.filter(([, y]) => y < 174 + 34 - 4)
  const columns = runStarts(firstRow.map(([x]) => x), 3)
  expect(columns).toHaveLength(10)
  columns.forEach((left, column) => {
    expect(left - (225 + 16 * column)).toBeGreaterThanOrEqual(0)
    expect(left - (225 + 16 * column)).toBeLessThanOrEqual(3)
  })
  // exe: frontend/name-entry.md § The layout, 0x431520..0x431610 — the keys'
  // column at x 389, three tall: DELETE, SPACE and the word OK, one to each of
  // the first three rows.
  const keysAt = boundsOf(keys)
  expect(keysAt.left).toBeLessThanOrEqual(391)
  const keyRows = runStarts(keys.map(([, y]) => y), 4)
  expect(keyRows).toHaveLength(3)
  expect(keysAt.bottom).toBeLessThan(174 + 3 * 34)
  expect(app.errors()).toEqual([])
})

test('R1, R2, R3 the line: the old name blinks until the first key, then dots, centred on 315 with its top at 88', async ({ app }) => {
  const { page } = app
  await openName(page)
  await holdClock(page)
  /** exe: frontend/name-entry-line.md § Folded to the screen
   * (name-line.py) — the line is centred on x 315, 16 tall from y 88. A
   * glyph's ink can start a pixel inside its cell. */
  const placed = (ink: Pixel[], width: number): void => {
    const box = boundsOf(ink)
    expect(Math.abs((box.left + box.right + 1) / 2 - 315)).toBeLessThanOrEqual(1.5)
    expect(Math.abs(box.right + 1 - box.left - width)).toBeLessThanOrEqual(2)
    expect(box.top).toBeGreaterThanOrEqual(88)
    expect(box.bottom).toBeLessThan(104)
  }

  // exe: 0x42CFE7..0x42D032 — a new team has its nation's name already,
  // TOMMY'S TROTTERS, 131 wide; 0x42869B..0x4286CD — on for 20, off for 21.
  const old = await inkOver(page, 'line', 41)
  const oldShows = old.map((one) => one.length > 0)
  expect(runsOf(oldShows)).toEqual({ on: [20], off: [21] })
  placed(old[oldShows.indexOf(true)], 131)
  await stepTo(page, oldShows, true)
  await picture(page, 'old-name-on')
  await stepTo(page, [...oldShows.slice(oldShows.indexOf(true) + 1), ...oldShows], false)
  await picture(page, 'old-name-off')

  // The cursor's keys leave it blinking (`refs 51AAFC`: none of them raises
  // the flag).
  await walkTo(page, DELETE)
  expect(runsOf((await inkOver(page, 'line', 41)).map((one) => one.length > 0))).toEqual({ on: [20], off: [21] })

  // exe: 0x42B0B3 — a first DELETE leaves the thirteen dots, 49 wide, and
  // 0x4286D4..0x428740 — they stand steady.
  await tap(page, 'menuSelect')
  const dots = await inkOver(page, 'line', 41)
  for (const one of dots) expect(one).toEqual(dots[0])
  placed(dots[0], 49)
  await picture(page, 'dots-after-delete')

  // exe: 0x42AFF2 — a letter takes the first dot, and the row is centred anew.
  await walkTo(page, 15)
  await tap(page, 'menuSelect')
  await walkTo(page, 8)
  await tap(page, 'menuSelect')
  expect(await typed(page)).toBe('PI')
  const half = await inkOver(page, 'line', 1)
  expect(half[0].length).toBeGreaterThan(dots[0].length)
  placed(half[0], boundsOf(half[0]).right + 1 - boundsOf(half[0]).left)
  await picture(page, 'half-typed')
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})

test('R6 the cell under the cursor blinks, in the shade of every other: six frames in ten, an icon seven', async ({ app }) => {
  const { page } = app
  await openName(page)
  await holdClock(page)
  /** A cell's own part of the grid's ink: a letter's 7 × 16 at its pen, a
   * key's 24 × 26 from the icon's (frontend/name-entry.md § Folded to the
   * screen). */
  const cellInk = (ink: Pixel[], cell: number): Pixel[] => {
    const row = cell >= DELETE ? cell - DELETE : Math.floor(cell / 10)
    const [left, width] = cell >= DELETE ? [389, 24] : [225 + 16 * (cell % 10), 9]
    const top = 172 + 34 * row
    return ink.filter(([x, y]) => x >= left && x < left + width && y >= top && y < top + 28)
  }
  // The grid with the cursor elsewhere: what each cell looks like unlit.
  await walkTo(page, 0)
  const unlitOk = cellInk((await inkOver(page, 'grid', 1))[0], OK)
  await walkTo(page, OK)
  const unlitA = cellInk((await inkOver(page, 'grid', 1))[0], 0)
  // exe: 0x431650..0x431675, 0x4318AB, 0x431C51.
  for (const { cell, on, name } of [
    { cell: 0, on: 6, name: 'letter' },
    { cell: DELETE, on: 7, name: 'delete' },
    { cell: SPACE, on: 7, name: 'space' },
    { cell: OK, on: 6, name: 'ok' }
  ]) {
    await walkTo(page, cell)
    const frames = await inkOver(page, 'grid', 20)
    const seen = frames.map((ink) => cellInk(ink, cell).length > 0)
    expect(runsOf(seen), name).toEqual({ on: [on, on], off: [10 - on, 10 - on] })
    // Nothing else of the grid moves: no lighter shade, no box round a key.
    const rest = frames.map((ink) => ink.length - cellInk(ink, cell).length)
    expect(new Set(rest).size, `the rest of the grid, ${name} lit`).toBe(1)
    const shown = frames[seen.indexOf(true)]
    if (cell === 0) expect(cellInk(shown, 0)).toEqual(unlitA)
    if (cell === OK) expect(cellInk(shown, OK)).toEqual(unlitOk)
    await stepTo(page, seen, true)
    await picture(page, `${name}-shown`)
    await stepTo(page, [...seen.slice(seen.indexOf(true) + 1), ...seen], false)
    await picture(page, `${name}-gone`)
  }
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})

/**
 * Counts what the name screen blits over its backdrop, draw by draw, from now
 * until its second draw is whole. The counts are taken inside the page: the
 * first draw is on the screen for one tick, less than a round trip.
 */
const watchDraws = (page: import('@playwright/test').Page): Promise<void> =>
  page.evaluate(() => {
    const prototype = CanvasRenderingContext2D.prototype
    const blit = prototype.drawImage
    const draws: number[] = []
    const hooks = window as unknown as { nameDraws?: Promise<number[]> }
    hooks.nameDraws = new Promise((done) => {
      prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]): void {
        if (this.canvas.id === 'name-screen') {
          // The backdrop, whole at the corner, opens every draw.
          if (args.length === 3 && args[1] === 0 && args[2] === 0) {
            if (draws.length === 2) {
              prototype.drawImage = blit
              done(draws)
            } else draws.push(0)
          } else draws[draws.length - 1]++
        }
        Reflect.apply(blit, this, args)
      } as typeof blit
    })
  })

test('nothing of the screen is drawn while it still stands on its start pair', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  // The first visit loads the art; the second draws the moment it opens.
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await settled(page)
  await tap(page, 'menuBack')
  await expect(page.locator('#team')).toBeVisible()

  await watchDraws(page)
  await choose(page, FIRST_ARMY, 'teamScreen')
  const [atStart, moved] = await page.evaluate(
    () => (window as unknown as { nameDraws: Promise<number[]> }).nameDraws
  )
  // exe: frontend/name-entry-motion.md, 0x4278A0..0x4278BB — the per-frame
  // function draws nothing of a record, words or arm, while its origin still
  // equals its kind's start pair, (-800, -250) for kind 0 (0x4C09B8,
  // 0x4C0A18). The backdrop is not the record's (frontend/load-save.md,
  // 0x418BC0). Counted and not read off the pixels: from that far out every
  // piece misses the canvas, so the picture is the bare backdrop either way.
  expect(atStart, 'blits over the backdrop on the first draw').toBe(0)
  // …and the first tick has moved it off, so the next draw has all of it.
  expect(moved, 'blits over the backdrop on the second draw').toBeGreaterThan(0)
  expect(app.errors()).toEqual([])
})

test('the grid types, deletes and accepts', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await expect.poll(async () => (await heard(page)).length, { message: "the front end's bank never came" }).toBeGreaterThan(0)
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  await openName(page)

  // The GRID: from OK, right wraps into the first column and up to A, and
  // choosing it types one.
  await walkTo(page, 0)
  await tap(page, 'menuSelect')
  await expect.poll(() => typed(page)).toBe('A')

  // Right off the end of a row lands in the keys' column — 42 is DELETE — and
  // choosing it takes the A back off again. A row is ten letters
  // (frontend/name-entry.md § The shape), so it is the eleventh step at most.
  for (let i = 0; i < 11; i++) {
    if ((await selection(page, 'nameScreen')) >= 42) break
    await tap(page, 'menuRight')
  }
  expect(await selection(page, 'nameScreen')).toBe(42)
  await tap(page, 'menuSelect')
  await expect.poll(() => typed(page)).toBe('')

  // ENTER on an emptied name is refused with sound 21 over the keypress's own
  // (exe: 0x42AF6F..0x42AF73, 0x42B03B..0x42B050): the screen stays.
  await tap(page, 'menuDown')
  await tap(page, 'menuDown')
  expect(await selection(page, 'nameScreen')).toBe(OK)
  const before = (await heard(page)).length
  await tap(page, 'menuSelect')
  expect((await heard(page)).slice(before)).toEqual(['CLICK1', 'CRUNCH'])
  await expect(page.locator('#name')).toBeVisible()

  // The keyboard types from wherever the cursor is, each key with its cell's
  // click, and leaves the cursor on OK (exe: 0x42E440..0x42E4F8); a fourteenth
  // letter clicks and is not taken (0x42AF71, 0x42AFF8..0x42AFFA).
  await walkTo(page, 20)
  const quiet = (await heard(page)).length
  await type(page, 'THE PIGS OF WAR')
  expect(await typed(page)).toBe('THE PIGS OF W')
  expect((await heard(page)).slice(quiet)).toEqual(Array<string>(15).fill('CLICK1'))
  expect(await selection(page, 'nameScreen')).toBe(OK)
  await picture(page, 'typed-on-keyboard')

  // With a name it goes through, and the squad is raised on the far side.
  await tap(page, 'menuSelect')
  await expect(page.locator('#player')).toBeVisible()
  await startMission(page)
  await expect(page.locator('#battle')).toBeVisible()

  expect(app.errors()).toEqual([])
})

test('R2, R5 OK before any key keeps the name: the nation’s for a new team, a pig its own', async ({ app }) => {
  const { page } = app
  await openName(page)
  // exe: 0x42B033 → 0x42B085, over 0x42CFE7..0x42D032.
  await tap(page, 'menuSelect')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  const pigs = (await labels(page, 'playerScreen')).slice(0, 8)
  const rename = async (): Promise<void> => {
    await lightRow(page, 0, 'playerScreen')
    await tap(page, 'menuSelect')
    await lightRow(page, 2, 'pigMenu')
    await tap(page, 'menuSelect')
    await expect(page.locator('#name')).toBeVisible()
    await settled(page)
  }
  await rename()
  await holdClock(page)
  const shows = (await inkOver(page, 'line', 41)).map((one) => one.length > 0)
  expect(runsOf(shows)).toEqual({ on: [20], off: [21] })
  await stepTo(page, shows, true)
  await picture(page, 'pig-old-name')
  await letClockGo(page)
  await tap(page, 'menuSelect')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  expect((await labels(page, 'playerScreen')).slice(0, 8)).toEqual(pigs)

  // exe: 0x47ED39..0x47ED54 — ESC over the squad gives the letters up.
  await rename()
  await type(page, 'HAM')
  await tap(page, 'menuEscape')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  expect((await labels(page, 'playerScreen')).slice(0, 8)).toEqual(pigs)

  await rename()
  await nameTeam(page, 'HAM')
  await expect(page.locator('#player')).toBeVisible()
  await expect.poll(async () => (await labels(page, 'playerScreen'))[0]).toBe('HAM')

  // The team's own name, read off the save.
  await saveArmy(page, 0)
  expect(parse(fs.readFileSync(path.join(SAVE_DIR, 'savearmy0.json'), 'utf-8'))?.name).toBe(FIRST_ARMY)
  expect(app.errors()).toEqual([])
})
