// The PIXELS of LOAD GAME and SAVE ARMY (ui/slotScreen.ts), one screen on two
// canvases: what a piece of it inks, read by pushing that piece off the canvas
// and reading again.

import type { Page } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { advanceUntil, onHeldClock } from './heldClock'

/** The screen draws on its tick and not on every frame (ui/slotScreen.ts,
 * `TICK_MS`), so this much of the held time always ends on a picture drawn
 * after it began. */
const TICK_MS = FRAME_SECONDS * 1000

/** Which of the two screens is read: its name in `pow.screen.layout`. */
export type SlotView = 'load' | 'save'

/** The pieces of the screen a reading can push off the canvas. */
type Piece = 'rows' | 'title' | 'panel' | 'frame'

/** A rectangle of the screen's canvas, in its own 640×480 pixels. */
export interface Region {
  left: number
  top: number
  width: number
  height: number
}

/** The screen's layout as `pow.screen.layout` carries it (ui/slotScreen.ts). */
interface SlotLayout {
  frame: { x: number }
  panel: { x: number; y: number }
  rows: { x: number; width: number; y: number[] }
  text: { title: { x: number; y: number; width: number } }
}

export const layoutOf = (page: Page, view: SlotView): Promise<SlotLayout> =>
  page.evaluate(
    (which) =>
      (window as unknown as { pow: { screen: { print(): Record<SlotView, SlotLayout> } } }).pow.screen.print()[which],
    view
  )

/**
 * The canvas inside `region`, once per entry of `pushes`, with those pieces
 * pushed off the canvas for that reading: each pixel packed as `0xRRGGBB`. A
 * frontend particle passing through would change pixels too, so the readings
 * count only when every frame they were taken from had no particle — null
 * otherwise, and the caller asks again. On the held clock only: the screen's
 * next tick is stepped for each reading.
 */
const readings = (page: Page, view: SlotView, region: Region, pushes: Piece[][]): Promise<number[][] | null> =>
  page.evaluate(
    async ({ view, region, pushes, tick }) => {
      const clock = window.heldClock
      if (!clock) throw new Error("the clock is running: hold it, and the screen's tick can be stepped")
      const pow = (
        window as unknown as {
          pow: {
            frontendParticles: { counts(): { puffs: number; sparks: number; sparkles: number } }
            screen: { layout: Record<SlotView, SlotLayout> }
          }
        }
      ).pow
      const layout = pow.screen.layout[view]
      const canvas = document.getElementById(`${view}-screen`) as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error(`#${view}-screen has no 2d context`)
      const quiet = (): boolean => {
        const counts = pow.frontendParticles.counts()
        return counts.puffs + counts.sparks + counts.sparkles === 0
      }
      const boxes = {
        rows: layout.rows,
        title: layout.text.title,
        panel: layout.panel,
        frame: layout.frame
      }
      const out: number[][] = []
      for (const off of pushes) {
        const home = off.map((piece) => boxes[piece].x)
        off.forEach((piece) => (boxes[piece].x = -100000))
        await clock.advance(tick)
        const still = quiet()
        const data = context.getImageData(region.left, region.top, region.width, region.height).data
        off.forEach((piece, i) => (boxes[piece].x = home[i]))
        if (!still) return null
        const pixels: number[] = []
        for (let i = 0; i < data.length; i += 4) {
          pixels.push((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
        }
        out.push(pixels)
      }
      return out
    },
    { view, region, pushes, tick: TICK_MS }
  )

/** Steps the screen until every frame `readings` took was free of particles. */
export const readQuiet = (
  page: Page,
  view: SlotView,
  region: Region,
  pushes: Piece[][],
  what: string
): Promise<number[][]> =>
  onHeldClock(page, async () => {
    let got: number[][] | null = null
    await advanceUntil(
      page,
      `frames of the ${view} screen with no particle on them, for ${what}`,
      async () => {
        got = await readings(page, view, region, pushes)
        return got !== null
      },
      20_000
    )
    if (got === null) throw new Error(`no reading of ${what}`)
    return got
  })

/** The pixels a piece inks: `on` against the same region with it pushed off,
 * as `[index, colour]` of every pixel that differs. */
export const inkOf = (on: number[], off: number[]): [number, number][] =>
  on.flatMap((colour, i) => (colour === off[i] ? [] : [[i, colour] as [number, number]]))

/** The colour most of `ink` is painted in — a glyph's body. */
export const modeOf = (ink: [number, number][]): number => {
  const counts = new Map<number, number>()
  for (const [, colour] of ink) counts.set(colour, (counts.get(colour) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
}
