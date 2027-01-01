// A RING ON THE CANVAS: how much of its band the effects light, from over it or from under
// it (e2e/002/ring-side.spec.ts, e2e/002/round-puff.spec.ts). The map, which would hide a
// ring from under it, is taken out of the look.

import type { Page } from '@playwright/test'

export type Rgb = [number, number, number]

/** The ring is LIGHT, added to whatever is under it (three/ringMesh.ts), so a few levels
 * more on any channel is the band. */
const MEANS_LIT = 5

/** Spots looked at round the band. */
export const BEARINGS = 64

export enum Side {
  Over = 1,
  Under = -1
}

export interface Ring {
  radius: number
  width: number
}

/** The first ring up in this colour. */
export const ringOf = (page: Page, colour: Rgb): Promise<Ring | null> =>
  page.evaluate((colour) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const ring = pow.debug.ringsAt().find((one) => one.colour.every((c, i) => c === colour[i]))
    return ring === undefined ? null : { radius: ring.radius, width: ring.width }
  }, colour)

/** How many of `BEARINGS` spots round the middle of that ring's band the effects light, from as
 * far over it, or under it, as it is wide. */
export const litFrom = (page: Page, colour: Rgb, side: Side): Promise<number> =>
  page.evaluate(
    ({ colour, side, bearings, meansLit }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const ring = debug.ringsAt().find((one) => one.colour.every((c, i) => c === colour[i]))
      if (ring === undefined) throw new Error(`no ring of ${colour.join(', ')} is up`)
      // World space, as the camera stands in it: the battle's root is a half turn about x,
      // so y and z negate (docs/facts/space-and-scale.md).
      const at = { x: ring.x, y: -ring.y, z: -ring.z }
      const reach = Math.max(Math.abs(ring.radius), Math.abs(ring.radius - ring.width))
      const eye = { x: at.x - reach, y: at.y + side * 2 * reach, z: at.z }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const middle = ring.radius - ring.width / 2
      const spots = Array.from({ length: bearings }, (_, step): [number, number] => {
        const angle = ((step + 0.5) / bearings) * 2 * Math.PI
        const point = [ring.x + Math.cos(angle) * middle, -ring.y, -(ring.z + Math.sin(angle) * middle), 1]
        const clip = through(projection, through(view, point))
        const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
        const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
        if (x < 0 || y < 0 || x >= width || y >= height) throw new Error(`a spot of the band is off the canvas: ${x}, ${y}`)
        return [x, y]
      })
      debug.paintMap(false)
      debug.paintEffects(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(true)
      debug.paintMap(true)
      return lit.filter((pixel, spot) => pixel.some((channel, k) => channel - bare[spot][k] >= meansLit)).length
    },
    { colour, side, bearings: BEARINGS, meansLit: MEANS_LIT }
  )
