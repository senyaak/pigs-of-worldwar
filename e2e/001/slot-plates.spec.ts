// PHASE 001 — MULTI-PLAYER's four plates, read off the canvas.
//
// Their motion is held tick by tick in unit/slotPlates.spec.ts. What this spec
// owns is the PAINT: each slot's strip at the left of the screen is matched
// against the game's own art laid the way `frontend/multi-player-pieces.md`
// (disasm repo) says the draw code lays it. The places are written here from
// the note, not taken from the code.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { choose, setSlots, standing } from '../menu'
import { tap } from '../controller'
import { advance, holdClock, letClockGo } from '../heldClock'
import { EXE_FRAME_MS } from '../view'

/** What a slot's strip shows, and how wide its picture stands. */
interface Strip {
  shows: 'pcpad' | 'pcchip' | 'nothing'
  width: number
  /** The share of the strip's pixels that are as the note lays them. */
  share: number
}

/** Each slot's strip, x 0..211, as the nearest of everything the note lets it
 * show: the backdrop alone, or the plate with either picture at any turn. */
const strips = (page: Page): Promise<Strip[]> =>
  page.evaluate(async () => {
    type Raw = { name: string; width: number; height: number; rgba: Uint8Array }
    const host = window as unknown as {
      api: { loadFrontendImages(names: string[]): Promise<{ ok: boolean; images?: Raw[]; error?: string }> }
    }
    // The canvas first: the clock may run while the art loads.
    const screen = (document.getElementById('mp-screen') as HTMLCanvasElement).getContext('2d')
    if (!screen) throw new Error('mp-screen has no 2d context')
    const WIDE = 211
    const TALL = 78
    const tops = [114, 192, 270, 348]
    const shown = tops.map((top) => screen.getImageData(0, top, WIDE, TALL).data)

    const loaded = await host.api.loadFrontendImages(['pigbkpc1', 'com_man', 'pcpad', 'pcchip'])
    if (!loaded.ok || !loaded.images) throw new Error(`the art would not load: ${loaded.error}`)
    const art = new Map<string, ImageBitmap>()
    for (const { name, width, height, rgba } of loaded.images) {
      art.set(name.toLowerCase(), await createImageBitmap(new ImageData(new Uint8ClampedArray(rgba), width, height)))
    }
    const sprite = (name: string): ImageBitmap => {
      const one = art.get(name)
      if (!one) throw new Error(`no ${name}`)
      return one
    }
    const reference = new OffscreenCanvas(WIDE, TALL).getContext('2d', { willReadFrequently: true })
    if (!reference) throw new Error('no 2d context for the reference')

    /** The share of a strip's pixels that are the reference's: stretched art is
     * matched within a margin. */
    const share = (pixels: Uint8ClampedArray): number => {
      const want = reference.getImageData(0, 0, WIDE, TALL).data
      let same = 0
      for (let i = 0; i < want.length; i += 4) {
        if ([0, 1, 2].every((c) => Math.abs(want[i + c] - pixels[i + c]) <= 24)) same++
      }
      return same / (WIDE * TALL)
    }

    return shown.map((pixels, slot) => {
      reference.drawImage(sprite('pigbkpc1'), 0, -tops[slot])
      let best: Strip = { shows: 'nothing', width: 0, share: share(pixels) }
      // exe: 0x41D256, 0x41D1ED — the plate squeezed to 40 at x −32, and whole at 8.
      for (const shows of ['pcpad', 'pcchip'] as const) {
        const picture = sprite(shows)
        // exe: 0x41D0AE..0x41D1D3 — 53..62 wide about x 140, from the picture's
        // (2, 2) on, 14 under the plate's top, a pixel up or down.
        for (let width = 53; width <= 62; width++) {
          for (const off of [-1, 0, 1]) {
            reference.drawImage(sprite('pigbkpc1'), 0, -tops[slot])
            reference.drawImage(sprite('com_man'), -32, 0, 40, TALL)
            reference.drawImage(sprite('com_man'), 8, 0)
            const left = 124 - Math.trunc((width - 32) / 2)
            reference.drawImage(picture, 2, 2, picture.width - 2, picture.height - 2, left, 14 + off, width, 50)
            const one = share(pixels)
            if (one > best.share) best = { shows, width, share: one }
          }
        }
      }
      return best
    })
  })

/** MULTI-PLAYER up and standing with PLAYER, PLAYER, CPU, OFF, every plate at
 * rest, on the held clock. */
async function plates(page: Page): Promise<void> {
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'CPU', 'OFF'])
  await standing(page, 'multiPlayer')
  await holdClock(page)
  // A changed slot's plate is home on tick 14 (0x4242AD..0x42432F).
  await advance(page, 15 * EXE_FRAME_MS)
}

/** BACK to the main menu, `ticks` of the leave run on the held clock. */
async function leave(page: Page, ticks: number): Promise<void> {
  await tap(page, 'menuBack')
  await advance(page, ticks * EXE_FRAME_MS)
}

async function home(page: Page): Promise<void> {
  await letClockGo(page)
  await expect(page.locator('#menu')).toBeVisible()
}

test('#1878 R1 R2 a gamepad for PLAYER, a chip for CPU, the bare backdrop for OFF', async ({ app }) => {
  const { page } = app
  await plates(page)
  const atRest = await strips(page)
  await page.locator('#mp-screen').screenshot({ path: test.info().outputPath('slot-plates.png') })
  expect(atRest.map(({ shows }) => shows)).toEqual(['pcpad', 'pcpad', 'pcchip', 'nothing'])
  for (const [slot, { share }] of atRest.entries()) expect(share, `slot ${slot}'s strip`).toBeGreaterThan(0.97)
  await leave(page, 1)
  await home(page)
  expect(app.errors()).toEqual([])
})

test('#1878 R3 the pictures turn while the screen stands, all together', async ({ app }) => {
  const { page } = app
  await plates(page)
  // exe: 0x424331 — from widest to narrowest is a quarter round, under 15 ticks.
  const widths = new Set<number>()
  for (let look = 0; look < 8; look++) {
    await advance(page, 2 * EXE_FRAME_MS)
    const [a, b, c] = await strips(page)
    expect([b.width, c.width], 'all the pictures turn together').toEqual([a.width, a.width])
    widths.add(a.width)
  }
  expect(Math.max(...widths) - Math.min(...widths), `the widths seen: ${[...widths].join(', ')}`).toBeGreaterThanOrEqual(4)
  await leave(page, 1)
  await home(page)
  expect(app.errors()).toEqual([])
})

test('#1878 R7 the leave pulls every plate off the screen at once', async ({ app }) => {
  const { page } = app
  await plates(page)
  expect((await strips(page)).filter(({ shows }) => shows === 'nothing')).toHaveLength(1)
  // exe: 0x42570A — off the screen on the leave's third tick.
  await leave(page, 4)
  expect((await strips(page)).map(({ shows }) => shows)).toEqual(Array(4).fill('nothing'))
  await home(page)
  expect(app.errors()).toEqual([])
})
