// Where a word is DRAWN on a menu's canvas, read off the pixels that change
// when the screen prints it in another shade, or prints another word in its
// place: the art behind it stands still between the two reads, so what changed
// is the letters alone.

import type { Page } from '@playwright/test'

export interface Region {
  x: number
  y: number
  width: number
  height: number
}

/** Every pixel of `region` on the canvas with this id, packed RGB. */
export const readRegion = (page: Page, canvas: string, region: Region): Promise<number[]> =>
  page.evaluate(
    ({ id, at }) => {
      const context = (document.getElementById(id) as HTMLCanvasElement | null)?.getContext('2d')
      if (!context) throw new Error(`${id} has no 2d context`)
      const data = context.getImageData(at.x, at.y, at.width, at.height).data
      const out: number[] = []
      for (let i = 0; i < data.length; i += 4) out.push((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
      return out
    },
    { id: canvas, at: region }
  )

/** The middle of the columns two reads of `region` differ in, in canvas
 * pixels, or null when they are alike. */
export function changedCentre(before: number[], after: number[], region: Region): number | null {
  let left = Infinity
  let right = -Infinity
  before.forEach((pixel, i) => {
    if (pixel === after[i]) return
    const x = i % region.width
    left = Math.min(left, x)
    right = Math.max(right, x)
  })
  return right < 0 ? null : region.x + (left + right + 1) / 2
}
