// PHASE 001 — PLEASE NAME YOUR TEAM, record 15.
//
// The screen has no bars: the alphabet is one string and the cursor is an
// index into it, with three keys past its end (`lib/game/nameEntry.ts`, and
// `unit/nameEntry.spec.ts` for the rules). What this spec is for is the SCREEN
// — that it arrives, paints, takes a name and carries it into the campaign.

import { expect } from '@playwright/test'

import { test } from '../app'
import { FIRST_ARMY, choose, selection, startMission } from '../menu'
import { tap } from '../controller'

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

  // It opens on the first letter, and nothing has been typed.
  await settled(page)
  expect(await selection(page, 'nameScreen')).toBe(0)
  expect(await typed(page)).toBe('')

  // BACKSPACE with nothing typed is SELECT TEAM again…
  await tap(page, 'menuBack')
  await expect(page.locator('#team')).toBeVisible()

  // …and with a name typed it ACCEPTS the name (exe: 0x42D969..0x42D988).
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await settled(page)
  await type(page, 'TEST')
  await tap(page, 'menuBack')
  await expect(page.locator('#player')).toBeVisible()
  expect(app.errors()).toEqual([])
})

/** A rectangle of the name screen's canvas, in its own 640×480 pixels. */
interface Ink {
  left: number
  right: number
  top: number
  bottom: number
}

/** A pixel of the canvas, `[x, y]`. */
type Pixel = [number, number]

/** The pieces `inkOf` can push off the canvas: the title's box, or the letter
 * grid's (`pow.screen.layout.name`). */
type Part = 'title' | 'grid'

/**
 * Where `part` is painted: the canvas with it on, against the same canvas
 * with its box pushed off it, and the pixels that differ are its. A frontend
 * particle passing through would differ too, so a reading is only taken while
 * the particle list is empty — null otherwise, and the caller polls again.
 */
const inkOf = (page: import('@playwright/test').Page, part: Part): Promise<Pixel[] | null> =>
  page.evaluate(async (which) => {
    const pow = (
      window as unknown as {
        pow: {
          frontendParticles: { counts(): { puffs: number; sparks: number; sparkles: number } }
          screen: {
            layout: { name: { text: { title: { x: number } }; grid: { x: number } } }
          }
        }
      }
    ).pow
    const canvas = document.getElementById('name-screen') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('#name-screen has no 2d context')
    const painted = (): Promise<void> =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    const quiet = (): boolean => {
      const counts = pow.frontendParticles.counts()
      return counts.puffs + counts.sparks + counts.sparkles === 0
    }
    const layout = pow.screen.layout.name
    const box = which === 'title' ? layout.text.title : layout.grid
    const home = box.x
    await painted()
    if (!quiet()) return null
    const on = context.getImageData(0, 0, canvas.width, canvas.height).data
    box.x = -100000
    await painted()
    const stillQuiet = quiet()
    const off = context.getImageData(0, 0, canvas.width, canvas.height).data
    box.x = home
    if (!stillQuiet) return null
    const pixels: [number, number][] = []
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4
        if (on[i] === off[i] && on[i + 1] === off[i + 1] && on[i + 2] === off[i + 2]) continue
        pixels.push([x, y])
      }
    }
    return pixels.length === 0 ? null : pixels
  }, part)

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

/** Polls `inkOf` until a frame with no particle on it gives a reading. */
const readInk = async (page: import('@playwright/test').Page, part: Part): Promise<Pixel[]> => {
  let ink: Pixel[] | null = null
  await expect
    .poll(
      async () => {
        ink = await inkOf(page, part)
        return ink !== null
      },
      // The screen's sparkles come and go on their own clock, and a reading
      // needs two quiet frames running; five seconds has missed them all.
      { message: `a frame of the name screen with no particle on it, for the ${part}`, timeout: 20_000 }
    )
    .toBe(true)
  if (ink === null) throw new Error(`no reading of the ${part}`)
  return ink
}

test('the title is painted in the exe’s own box, centred on 317.5 with its top at 21', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await settled(page)

  const read = boundsOf(await readInk(page, 'title'))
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
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await settled(page)

  const ink = await readInk(page, 'grid')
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
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await settled(page)

  // The GRID: the cursor starts on A, and choosing it types one.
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

  // ENTER on an empty name is refused: the screen stays.
  await tap(page, 'menuDown')
  await tap(page, 'menuDown')
  expect(await selection(page, 'nameScreen')).toBe(44)
  await tap(page, 'menuSelect')
  await expect(page.locator('#name')).toBeVisible()

  // With a name it goes through, and the squad is raised on the far side.
  await type(page, 'PIGS')
  await expect.poll(() => typed(page)).toBe('PIGS')
  await tap(page, 'menuSelect')
  await expect(page.locator('#player')).toBeVisible()
  await startMission(page)
  await expect(page.locator('#battle')).toBeVisible()

  expect(app.errors()).toEqual([])
})
