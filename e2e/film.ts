// What the FILM SCREEN carries (src/renderer/src/ui/film.ts) — the paint
// check of a film, or of the picture the cold start holds on it
// (docs/testing.md § A debug read is not a paint check).

import type { Page } from '@playwright/test'

export interface FilmPaint {
  /** How many distinct colours the canvas holds. */
  colours: number
  /** Whether every 2×2 block of the canvas is one colour. */
  blocks: boolean
  /** The box the non-black pixels span: left, top, right, bottom. */
  box: number[]
}

/** Read the film canvas: its distinct colours, whether every 2×2 block is
 * one colour, and the box the non-black pixels span. */
export const filmPaint = (page: Page): Promise<FilmPaint> =>
  page.evaluate(() => {
    const canvas = document.getElementById('film-screen') as HTMLCanvasElement | null
    const context = canvas?.getContext('2d')
    if (!canvas || !context) throw new Error('no film canvas')
    const { width, height } = canvas
    const data = context.getImageData(0, 0, width, height).data
    const at = (x: number, y: number): number =>
      (data[(y * width + x) * 4] << 16) | (data[(y * width + x) * 4 + 1] << 8) | data[(y * width + x) * 4 + 2]
    const seen = new Set<number>()
    let blocks = true
    const box = [width, height, -1, -1]
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const colour = at(x, y)
        seen.add(colour)
        if (blocks && at(x & ~1, y & ~1) !== colour) blocks = false
        if (colour !== 0) {
          box[0] = Math.min(box[0], x)
          box[1] = Math.min(box[1], y)
          box[2] = Math.max(box[2], x)
          box[3] = Math.max(box[3], y)
        }
      }
    }
    return { colours: seen.size, blocks, box }
  })
