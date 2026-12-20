// The PIXELS of LOAD GAME and SAVE ARMY (ui/slotScreen.ts), one screen on two
// canvases: what a piece of it inks, read by pushing that piece off the canvas
// and reading again.

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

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
 * otherwise, and the caller polls again.
 */
const readings = (page: Page, view: SlotView, region: Region, pushes: Piece[][]): Promise<number[][] | null> =>
  page.evaluate(
    async ({ view, region, pushes }) => {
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
      // The screen draws on its 40 ms tick, not on every animation frame, so
      // a reading waits out three ticks and then two frames.
      const painted = (): Promise<void> =>
        new Promise((done) =>
          setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => done())), 120)
        )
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
        await painted()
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
    { view, region, pushes }
  )

/** Polls `readings` until every frame it took was free of particles. */
export const readQuiet = async (
  page: Page,
  view: SlotView,
  region: Region,
  pushes: Piece[][],
  what: string
): Promise<number[][]> => {
  let got: number[][] | null = null
  await expect
    .poll(
      async () => {
        got = await readings(page, view, region, pushes)
        return got !== null
      },
      { message: `frames of the ${view} screen with no particle on them, for ${what}`, timeout: 20_000 }
    )
    .toBe(true)
  if (got === null) throw new Error(`no reading of ${what}`)
  return got
}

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
