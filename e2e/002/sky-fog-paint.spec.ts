// PHASE 002 — THE FOG LEAVES THE SKY ALONE, AND THE BACKGROUND IS THE FOG.
//
// Two things a player sees of the mood's fog (#721), read off the CANVAS
// through looks drawn for the purpose (`pow.debug.pixelsFrom`):
//
// - the sky dome is never fogged: `afDrawObj` turns FOGENABLE off for the
//   dome's two halves (`_d3d.dll` 0x1000D4D4, 0x1000D7AD;
//   `sky/fog-distance.md` § What the fog does not touch). The remake's dome
//   stands 20 000..40 000 from the eye, and a desert's fog is full at 28 568
//   (238..3571 × 8, the mood arm 0x4858DB): fogged, the dome's lower band
//   would be one flat field of the fog colour, so a band of its pixels that
//   mostly differ from that colour, in several colours, is its own skin;
// - wherever nothing is drawn the screen is a flat field of the fog colour:
//   the backdrop quad in the colour `afSetFog` keeps (`_d3d.dll` 0x1000B6E0,
//   0x1000B6E9). A look from outside the dome, away from it, has nothing in
//   it but that.
//
// A desert map, because the desert draws no weather (lib/game/sky.ts,
// `weatherFor`) to stand between the lens and the sky.

import { expect, test } from '../app'
import { openBattle } from '../load'
import type { DebugHooks } from '../../src/renderer/src/input/pow'
import { skyFogFor } from '../../src/lib/game/sky'

type Rgb = readonly [number, number, number]
type Spot = { x: number; y: number; z: number }

/** DEVI wears the desert (exe: the mission table 0x4D5210, `sky/notes.md`). */
const MAP = 'DEVI'
const FOG = skyFogFor(MAP)

/** How far a pixel may be from the fog colour, over the three channels, and
 * still be the fog colour. */
const SAME = 24

const distance = (a: Rgb, b: Rgb): number =>
  Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

interface Look {
  /** Every pixel read, and the grid it was read on. */
  pixels: Rgb[]
}

/**
 * The battle's own lens at `lift` over the chase camera and `out` ahead of it
 * along its heading, pitched `pitch` degrees up, and the pixels of the rows at
 * `elevations` degrees, sixteen columns across the middle half of the canvas.
 */
const look = (
  page: import('@playwright/test').Page,
  lift: number,
  out: number,
  pitch: number,
  elevations: readonly number[]
): Promise<Look> =>
  page.evaluate(
    ({ lift, out, pitch, elevations }) => {
      const { debug } = (window as unknown as { pow: { debug: DebugHooks } }).pow
      const camera = debug.camera()
      const facing = debug.facing()
      const heading = Math.atan2(facing.x, facing.z)
      const eye: Spot = {
        x: camera.x + Math.sin(heading) * out,
        y: camera.y + lift,
        z: camera.z + Math.cos(heading) * out
      }
      const up = (pitch * Math.PI) / 180
      const at: Spot = {
        x: eye.x + Math.sin(heading) * Math.cos(up) * 1000,
        y: eye.y + Math.sin(up) * 1000,
        z: eye.z + Math.cos(heading) * Math.cos(up) * 1000
      }
      const { width, height, projection } = debug.lensFrom(eye, at)
      const spots: [number, number][] = []
      for (const elevation of elevations) {
        const ndc = Math.tan(((elevation - pitch) * Math.PI) / 180) * projection[5]
        const row = Math.round(((1 - ndc) / 2) * height)
        for (let across = 0; across < 16; across++) {
          spots.push([Math.round(width * (0.25 + (across + 0.5) / 32)), row])
        }
      }
      return { pixels: debug.pixelsFrom(eye, at, spots) }
    },
    { lift, out, pitch, elevations }
  )

test('the dome shows its own skin through the fog, and the background is the fog colour', async ({ app }) => {
  const { page } = app
  await openBattle(page, MAP)
  const fog: Rgb = FOG.color
  // exe: sky/fog-distance.md, the desert's 238..3571 × 8 (the arm 0x4858DB).
  expect([FOG.near, FOG.far]).toEqual([1904, 28568])

  // The dome's band from 12° to 26° over the horizontal, from 1500 over the
  // chase camera: the dome there stands 28 600..38 000 away, past the
  // desert's full fog, and over every hill of the map.
  const sky = await look(page, 1500, 0, 18, [12, 14, 16, 18, 20, 22, 24, 26])
  const unfogged = sky.pixels.filter((pixel) => distance(pixel, fog) > SAME)
  expect(unfogged.length, 'dome pixels that are not the fog colour').toBeGreaterThan(sky.pixels.length * 0.8)
  const colours = new Set(sky.pixels.map(([r, g, b]) => `${r >> 3},${g >> 3},${b >> 3}`))
  expect(colours.size, 'distinct colours in the dome band').toBeGreaterThan(8)

  // From 60 000 out, past the dome's 40 000, looking further out: nothing is
  // drawn there, so every pixel is the background — the fog colour.
  const empty = await look(page, 0, 60_000, 10, [-10, 0, 10, 20, 30])
  for (const pixel of empty.pixels) {
    expect(distance(pixel, fog), `background ${pixel.join(',')} against the fog ${fog.join(',')}`).toBeLessThanOrEqual(3)
  }
  expect(app.errors()).toEqual([])
})
