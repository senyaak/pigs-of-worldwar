// A LOOK AT ONE RECORD of the map: the held frame drawn with it and without it
// (docs/testing.md § A debug read is not a paint check), and the same look written
// out as a picture for the reviewer.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Page } from '@playwright/test'

export interface Spot {
  x: number
  y: number
  z: number
}

interface Debug {
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[], without?: readonly number[]): [number, number, number][]
}

/** Game space (Y-down) to the scene's world: the battle's root is turned half
 * round x (docs/facts/space-and-scale.md). */
export const world = (at: Spot): Spot => ({ x: at.x, y: -at.y, z: -at.z })

/** The frozen frame from `eye` at a grid of pixels over where `at` projects,
 * drawn with record `id` and without: how many changed, of how many. `half` is the
 * record's half-height, which the grid spans half of. */
export const withAndWithout = (page: Page, eye: Spot, at: Spot, id: number, half: number): Promise<{ spots: number; changed: number }> =>
  page.evaluate(
    ({ eye, at, id, half }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const toPixel = (point: number[]): [number, number] => {
        const clip = through(projection, through(view, [...point, 1]))
        return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
      }
      const [cx, cy] = toPixel([at.x, at.y, at.z])
      const [, top] = toPixel([at.x, at.y + half, at.z])
      const reach = Math.max(2, Math.abs(cy - top) / 2)
      const spots: [number, number][] = []
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const x = Math.round(cx + (dx / 4) * reach)
          const y = Math.round(cy + (dy / 4) * reach)
          if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
        }
      }
      const lit = debug.pixelsFrom(eye, at, spots)
      const bare = debug.pixelsFrom(eye, at, spots, [id])
      let changed = 0
      for (let i = 0; i < spots.length; i++) {
        const gap = Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
        if (gap > 30) changed++
      }
      return { spots: spots.length, changed }
    },
    { eye, at, id, half }
  )

/** That look drawn once on the canvas and written out as a picture, for the
 * reviewer, as `name` under test-results/: never read back by the spec
 * (docs/testing.md). */
export const picture = async (page: Page, eye: Spot, at: Spot, name: string): Promise<void> => {
  const data = await page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      debug.pixelsFrom(eye, at, [])
      const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
      return canvas === null ? null : canvas.toDataURL('image/png')
    },
    { eye, at }
  )
  if (data === null) throw new Error('no canvas to take a picture of')
  const file = join('test-results', name)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, Buffer.from(data.replace(/^data:image\/png;base64,/, ''), 'base64'))
}
