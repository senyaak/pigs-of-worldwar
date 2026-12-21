// PHASE 001 (frame) — the load screen's grunt, read off the CANVAS.
//
// One frame is painted over black with the pig and without, on a 640×480
// screen, and what changed is where the pig was drawn. Its rows are held to
// the exe's: the overlay stands the model's own origin at (x, y, z) and the
// debrief token's camera sees it — 50 up, looking along +z, focal length the
// screen's height (0x4808C0, 0x481BB0; `frontend/display-overlay.md` § Where
// the pig stands, `debrief/token.md` § The camera).

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { Bearing, CrossingClip, Under } from '../../src/lib/game/loadingPig/crossing'
import type { CrossingDraw } from '../../src/lib/game/loadingPig/crossing'

type Box = { left: number; top: number; right: number; bottom: number }
/** The load screen's debug surface, as far as this spec reaches into it. */
type Pow = {
  loadingPig?: {
    paint(skin: number, draw: CrossingDraw, pig: boolean): Promise<void>
    paintDim(frame: number): void
    close(): void
  }
}

/** The look-around at z 1000, side-on, alone in the middle. */
const LOOKING = (y: number, bearing = Bearing.Right): CrossingDraw => ({
  x: 0,
  y,
  z: 1000,
  bearing,
  clip: CrossingClip.LookingAround,
  phase: 0,
  alpha: 255,
  veil: 0,
  under: Under.Copy
})
const RUNNING = (y: number, bearing = Bearing.Right): CrossingDraw => ({
  ...LOOKING(y, bearing),
  clip: CrossingClip.Run
})

const BRITISH = 0
const RUSSIAN = 4

// The painted screen runs no crossing, so nothing ends it but the menu.
test.afterEach(async ({ app }) => {
  await app.page.evaluate(() => {
    const surface = (window as unknown as { pow: Pow }).pow.loadingPig
    if (!surface) throw new Error('no pow.loadingPig')
    surface.close()
  })
})

/**
 * Paint `draw` in `skin` without the pig and with it; the box of the pixels
 * that changed, how many changed, and the summed brightness of the pig.
 */
async function painted(
  page: Page,
  skin: number,
  draw: CrossingDraw
): Promise<{ box: Box | null; count: number; light: number; pixels: number[] }> {
  const read = (): Promise<number[]> =>
    page.evaluate(() => {
      const canvas = document.getElementById('loading-pig-screen') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no 2d context')
      return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data)
    })
  const paint = (pig: boolean): Promise<void> =>
    page.evaluate(
      ({ skin, draw, pig }) => {
        const surface = (window as unknown as { pow: Pow }).pow.loadingPig
        if (!surface) throw new Error('no pow.loadingPig')
        return surface.paint(skin, draw, pig)
      },
      { skin, draw, pig }
    )
  await paint(false)
  const under = await read()
  await paint(true)
  const over = await read()
  let box: Box | null = null
  let count = 0
  let light = 0
  for (let at = 0; at < over.length; at += 4) {
    if (over[at] === under[at] && over[at + 1] === under[at + 1] && over[at + 2] === under[at + 2]) continue
    const x = (at / 4) % 640
    const y = Math.floor(at / 4 / 640)
    count++
    light += over[at] + over[at + 1] + over[at + 2]
    box = box
      ? {
          left: Math.min(box.left, x),
          top: Math.min(box.top, y),
          right: Math.max(box.right, x + 1),
          bottom: Math.max(box.bottom, y + 1)
        }
      : { left: x, top: y, right: x + 1, bottom: y + 1 }
  }
  return { box, count, light, pixels: over }
}

test("the load screen's grunt stands where the exe stands it, its feet on row 307..309", async ({ app }) => {
  const { page } = app
  // Eight paints, each loading the grunt's art and laying five frames.
  test.setTimeout(120_000)
  // exe: frontend/display-overlay.md § Where the pig stands — on 640×480 at
  // z 1000, frame 0: looking around at y −20 the soles on 308.7 and the crown
  // on 161.4; running at y −20, 306.7 and 170.5; looking around at y −60,
  // 327.9 and 180.6; running at y −60, 325.9 and 189.7 (`display-overlay.py`).
  // Each is drawn side-on, as the zero branch runs in and looks round
  // (0x480327..0x4805F4): the depth its parts lie at is then across the pig.
  // Turned away, its head leans off into the distance and stands rows lower.
  const cases: [CrossingDraw, number, number][] = [
    [LOOKING(-20), 308.7, 161.4],
    [RUNNING(-20), 306.7, 170.5],
    [LOOKING(-60), 327.9, 180.6],
    [RUNNING(-60), 325.9, 189.7]
  ]
  for (const [draw, soles, crown] of cases) {
    const { box } = await painted(page, BRITISH, draw)
    expect(box, `clip ${draw.clip} at y ${draw.y} is painted`).not.toBeNull()
    if (!box) continue
    // The note's rows project the pig's height at the placed depth alone; the
    // pig is drawn in perspective, every corner at its own depth, so a foot or
    // a head lying d nearer or farther lands |row − 240|·d/(1000 − d) off.
    // The bound is d 60, within which the head and the feet lie of the
    // pig's middle across it (the arms reach farther, but are neither its top
    // nor its bottom), plus the pixel's half (a row is painted when its centre is inside). A
    // camera 50 off in height would be 24 rows off; a focal length a tenth
    // off, 7 or more.
    const slack = (row: number): number => (Math.abs(row - 240) * 60) / 940 + 0.5
    const seen = `clip ${draw.clip} at y ${draw.y}, bearing ${draw.bearing}: ${JSON.stringify(box)}`
    expect.soft(Math.abs(box.bottom - soles), `soles, ${seen}`).toBeLessThanOrEqual(slack(soles))
    expect.soft(Math.abs(box.top - crown), `crown, ${seen}`).toBeLessThanOrEqual(slack(crown))
    // …and it stands in the middle (x 0, the screen's centre column 320).
    expect.soft(box.left, seen).toBeLessThan(320)
    expect.soft(box.right, seen).toBeGreaterThan(320)
  }
  await page.locator('#loading-pig-screen').screenshot({ path: test.info().outputPath('loading-pig.png') })
})

test("the grunt wears its nation's own uniform, and fades as one by its alpha", async ({ app }) => {
  const { page } = app
  test.setTimeout(120_000)
  // exe: display-overlay.md § Which skin — the skin slot `[g+0x46A + 2·nation]`
  // (0x480A99..0x480AAB): another nation is another `.mtd` on the same model.
  const british = await painted(page, BRITISH, LOOKING(-20))
  const russian = await painted(page, RUSSIAN, LOOKING(-20))
  expect(russian.box).toEqual(british.box)
  let differ = 0
  for (let at = 0; at < british.pixels.length; at += 4) {
    if (british.pixels[at] !== russian.pixels[at] || british.pixels[at + 1] !== russian.pixels[at + 1]) differ++
  }
  expect(differ, 'the Russian uniform is not the British one').toBeGreaterThan(british.count / 10)

  // exe: load-screen.md § The two branches, 0x47FF53..0x47FF6D — the ramp is
  // the model's own alpha `[obj+0x35C]`: at 128 the whole pig is drawn at
  // half over the black, not cut and not part of it. Where two of its faces
  // lie one over the other each blends on its own, so the sum is above a half
  // by however much of the pig is drawn twice; the library's order of the
  // faces is not read, so that share is not held to a number.
  const half = await painted(page, BRITISH, { ...LOOKING(-20), alpha: 128 })
  expect(half.box).toEqual(british.box)
  expect(half.light / british.light).toBeGreaterThan(0.45)
  expect(half.light / british.light).toBeLessThan(0.8)
})

test('the dim lays black over the whole screen, 4 more a frame, to 80 of 255 on the twentieth', async ({ app }) => {
  const { page } = app
  // One frame of the dim laid over white; every pixel read back.
  const dimmed = (frame: number): Promise<{ min: number; max: number }> =>
    page.evaluate((frame) => {
      const surface = (window as unknown as { pow: Pow }).pow.loadingPig
      if (!surface) throw new Error('no pow.loadingPig')
      surface.paintDim(frame)
      const canvas = document.getElementById('loading-pig-screen') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no 2d context')
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data
      let min = 255
      let max = 0
      for (let at = 0; at < data.length; at += 4) {
        for (const channel of [data[at], data[at + 1], data[at + 2]]) {
          min = Math.min(min, channel)
          max = Math.max(max, channel)
        }
      }
      return { min, max }
    }, frame)
  // exe: pigmap/load-screen.md § Where it is called, 0x48213C..0x48217A —
  // frame n lays black at alpha 4·n over the copy, W × H from (0, 0): white
  // under it reads 255 − 4·n everywhere, give or take the canvas's rounding.
  for (const frame of [1, 10, 20]) {
    const { min, max } = await dimmed(frame)
    expect.soft(min, `frame ${frame}`).toBeGreaterThanOrEqual(255 - 4 * frame - 1)
    expect.soft(max, `frame ${frame}`).toBeLessThanOrEqual(255 - 4 * frame + 1)
  }
  await page.locator('#loading-pig-screen').screenshot({ path: test.info().outputPath('dim-20.png') })
})
