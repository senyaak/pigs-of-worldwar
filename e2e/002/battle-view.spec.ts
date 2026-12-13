// PHASE 002 (app) — THE BATTLE'S FIELD OF VIEW, on the canvas.
//
// `[exe]` `library/projection.md` (the disasm repo, read for
// senyaak/pigs-disasm#36): the battle is projected by `Data/_d3d.dll` itself,
// with a focal length equal to the screen's height on a 4:3 screen at rest —
// the models' `⌊2·cy/15⌋·live` with `live` 15 (dll 0x10006709..0x10006731), the
// ground's factors (dll 0x100076A5..0x100076C7) — so the view is 2·atan(1/2) =
// 53.13° tall. The figure itself is unit/fieldOfView.spec.ts; this is what the
// canvas shows.
//
// Two PAINT checks (docs/testing.md), both the pixels with the acting pig's
// model drawn against the same look with it taken off:
//
// 1. At the start of a turn the turn's opening view has the acting pig wholly
//    in frame, and LOW in it. The turn opens in camera mode 4 on its blade row
//    (`weapons/fire/empty-hand-camera.md`: `NextTurn` stamps the row, 0x48FB2E,
//    and calls `SetMode(4, 1)`, 0x48FB51), and mode 4 looks 0xAC, 15.1°, above
//    its subject (`weapons/fire/targeting-camera.md` item 5, 0x49FCED), where
//    the remake's old chase drew the pig across the middle.
// 2. The focal length MEASURED on the canvas is the canvas's height. From the
//    opening view's own eye, the look is tilted 8° up and then 8° down; how far
//    the pig's drawn rows move, against where the view's own look draws them,
//    gives `f` in pixels. At 53.13° that `f` is the height, at the old 45° it
//    was 1.21 heights.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'

type Rgb = [number, number, number]
interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow.debug`. */
interface ViewDebug {
  view(): string
  camera(): Spot
  facing(): Spot
  currentPig(): { x: number; z: number }
  currentNodeY(): number
  lensFrom(eye: Spot, at: Spot): { projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  paintActing(live: boolean): void
}

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn. */
const SAME = 24

/** How far the lens is turned above and below the pig, degrees. Mode 4's look
 * draws the pig's soles about 15° under the axis, so 8° more keeps them inside
 * the 26.6° half-height and the pig is drawn whole in all three looks. */
const TURN = 8

interface Frame {
  width: number
  height: number
  /** The projection's y factor: `1 / tan(fov/2)`. */
  yFactor: number
  /** Where the pig is drawn in the view's own look: the spots of a grid over
   * the whole canvas that change with the pig taken off. */
  drawn: [number, number][]
  /** The mean row of the pig's drawn pixels in the view's own look… */
  level: number | null
  /** …the look turned up… */
  below: number | null
  /** …and turned down. */
  above: number | null
}

const frame = (page: Page, turn: number, same: number): Promise<Frame> =>
  page.evaluate(
    ({ turn, same }) => {
      const { debug } = (window as unknown as { pow: { debug: ViewDebug } }).pow
      const eye = debug.camera()
      const facing = debug.facing()
      const ahead = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
      const { width, height, projection } = debug.lensFrom(eye, ahead)
      const differs = (a: Rgb, b: Rgb): boolean =>
        Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > same
      /** The spots that change with the acting pig taken off, in this look. */
      const changed = (at: Spot, spots: [number, number][]): [number, number][] => {
        const shown = debug.pixelsFrom(eye, at, spots)
        debug.paintActing(false)
        const hidden = debug.pixelsFrom(eye, at, spots)
        debug.paintActing(true)
        return spots.filter((_, index) => differs(shown[index], hidden[index]))
      }

      // 1. The view's own look, a 64 × 48 grid over the whole canvas.
      const grid: [number, number][] = []
      for (let across = 0; across < 64; across++) {
        for (let down = 0; down < 48; down++) {
          grid.push([Math.floor(((across + 0.5) * width) / 64), Math.floor(((down + 0.5) * height) / 48)])
        }
      }
      const drawn = changed(ahead, grid)

      // 2. The same eye, its look tilted `turn` degrees up and then down with
      // no roll, and the view's own look between them. Every row of a band
      // of columns round where the pig is drawn in the view's look.
      const heading = Math.atan2(facing.x, facing.z)
      const pitch = Math.asin(facing.y)
      const look = (tilt: number): Spot => ({
        x: eye.x + Math.sin(heading) * Math.cos(tilt) * 1000,
        y: eye.y + Math.sin(tilt) * 1000,
        z: eye.z + Math.cos(heading) * Math.cos(tilt) * 1000
      })
      const column =
        drawn.length === 0 ? Math.floor(width / 2) : Math.round(drawn.reduce((sum, [x]) => sum + x, 0) / drawn.length)
      const step = Math.max(1, Math.round(height / 200))
      const band: [number, number][] = []
      for (let across = -10; across <= 10; across++) {
        for (let row = 0; row < height; row++) band.push([column + across * step, row])
      }
      const meanRow = (spots: [number, number][]): number | null =>
        spots.length === 0 ? null : spots.reduce((sum, [, row]) => sum + row, 0) / spots.length
      const radians = (turn * Math.PI) / 180
      const level = meanRow(changed(look(pitch), band))
      const below = meanRow(changed(look(pitch + radians), band))
      const above = meanRow(changed(look(pitch - radians), band))
      return { width, height, yFactor: projection[5], drawn, level, below, above }
    },
    { turn, same }
  )

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('the battle is drawn 53.13° tall, and the turn opens on mode 4 framing the acting pig low', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)

  // The look is taken once the opening view, mode 4 on the blade row
  // (`blade`, three/chase.ts), has come to rest.
  let before: Spot | null = null
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => {
          const { debug } = (window as unknown as { pow: { debug: ViewDebug } }).pow
          return debug.view() === 'blade' ? debug.camera() : null
        })
        const last = before
        before = now
        if (now === null || last === null) return false
        return Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z) < 2
      },
      { timeout: 5000, intervals: [100], message: 'the opening view, mode 4 on the blade row, to come to rest' }
    )
    .toBe(true)

  const seen = await frame(page, TURN, SAME)

  // 1. The acting pig is drawn, and nowhere near an edge of the picture.
  expect(seen.drawn.length, 'the acting pig is not drawn in the opening view').toBeGreaterThan(1)
  for (const [x, y] of seen.drawn) {
    expect(x, 'the pig against the left edge').toBeGreaterThan(seen.width * 0.05)
    expect(x, 'the pig against the right edge').toBeLessThan(seen.width * 0.95)
    expect(y, 'the pig against the top edge').toBeGreaterThan(seen.height * 0.05)
    expect(y, 'the pig against the bottom edge').toBeLessThan(seen.height * 0.95)
  }

  // 2. The focal length on the canvas. exe: library/projection.md, dll
  // 0x10006709..0x10006731 — the focal is the screen's height at rest. A point
  // `a` below the axis is drawn `f·tan a` below the middle; tilting the look up
  // and down by 8° puts it at `a + 8°` and `a − 8°`. The view's look gives
  // `a` for a given `f`, the two tilts give `f` for a given `a`: a few rounds of
  // each settle both.
  if (seen.level === null || seen.below === null || seen.above === null) {
    throw new Error('the pig is not drawn in one of the three looks')
  }
  const middle = seen.height / 2
  // 1b. …and LOW: mode 4 aims 0xAC above the pig (0x49FCED), so on flat ground
  // his soles are drawn about f·tan 15.1°, 0.27 of the height, under the middle
  // and his head a few degrees under it; the old chase, looking at him, drew
  // him across the middle.
  expect((seen.level - middle) / seen.height, 'the pig sits low: the view looks above him').toBeGreaterThan(0.08)
  const turn = (TURN * Math.PI) / 180
  let focal = seen.height
  for (let round = 0; round < 20; round++) {
    const a = Math.atan((seen.level - middle) / focal)
    focal = (seen.below - seen.above) / (Math.tan(a + turn) - Math.tan(a - turn))
  }
  console.log(
    `canvas ${seen.width}x${seen.height}; pig rows ${seen.above.toFixed(1)} / ${seen.level.toFixed(1)} / ${seen.below.toFixed(1)}; focal ${focal.toFixed(1)} = ${(focal / seen.height).toFixed(3)} heights`
  )
  expect(focal / seen.height, 'the focal length over the canvas height').toBeGreaterThan(0.94)
  expect(focal / seen.height, 'the focal length over the canvas height').toBeLessThan(1.06)
  // …which is the lens the battle draws with: 1/tan(53.13°/2) = 2 (library/projection.md).
  expect(seen.yFactor).toBeCloseTo(2, 3)
})
