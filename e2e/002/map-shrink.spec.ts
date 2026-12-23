// PHASE 002 — THE MAP SHRINKS while the power gauge is up and while the pause's
// map view is, a generated level's card with it: a PAINT CHECK on the dashboard's canvas.
//
// The rule is pinned pure in `unit/scanner.spec.ts`; what this is for is the
// wiring — the gauge and the pause reaching the drawer, and the drawer laying the
// board down at the size it was asked for. The board's two outlines are worked
// out from the library's own numbers (lib/game/scanner.ts), and the dashboard's
// pixels are read in the band that only the RESTING board covers: painted at
// rest, bare when small.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { chooseSkill, holding, takeCard, tap } from '../controller'
import { openBattle, openGenerated } from '../load'
import { PregameItem } from '../../src/lib/game/pregameCard'
import {
  SCANNER_CENTRE,
  SCANNER_REACH,
  SCANNER_SCALE,
  SCANNER_SCALE_SMALL,
  projectScanner,
  scannerShrink
} from '../../src/lib/game/scanner'
import { FRONT_END_MODE } from '../../src/lib/game/launchSettings'

/** 19 GRENADE: its record has the gauge byte (`library/lens.md`, +0x14). */
const GRENADE = 19
/** 65 SKIP TURN: no gauge. */
const SKIP_TURN = 65

type Point = [number, number]

/** The launcher's file the suite starts from says 640x480. */
const HEIGHT = FRONT_END_MODE.height

/** The board's outline on the dashboard, in its pixels, at one size. */
function outline(scale: number, yaw: number): Point[] {
  // exe: scanner/notes.md, 0x454597 / 0x4545AC — the middle 110 in and 75 up;
  // scanner/board.md § The ease, dll 0x10009A98 — slid left by the shrink.
  const cx = SCANNER_CENTRE.left + scannerShrink(scale)
  const cy = HEIGHT - SCANNER_CENTRE.fromBottom
  const corners: Point[] = [
    [-scale, -scale],
    [-scale, scale],
    [scale, scale],
    [scale, -scale]
  ]
  return corners.map(([px, py]) => {
    const at = projectScanner(px, py, yaw)
    return [cx + at.x, cy + at.y]
  })
}

/** How far inside a convex outline a point is: negative outside. */
function inside(poly: readonly Point[], [x, y]: Point): number {
  let area = 0
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]
    const [bx, by] = poly[(i + 1) % poly.length]
    area += ax * by - bx * ay
  }
  const turn = Math.sign(area)
  let least = Infinity
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]
    const [bx, by] = poly[(i + 1) % poly.length]
    const length = Math.hypot(bx - ax, by - ay)
    least = Math.min(least, (turn * ((bx - ax) * (y - ay) - (by - ay) * (x - ax))) / length)
  }
  return least
}

/** Clear of an outline by this much, either way, in pixels: the board's
 * cells are grown a little to close their seams (ui/affine.ts), and the camera may
 * turn a little between the two reads of its yaw. */
const MARGIN = 4
/** A marker is 10×11: a probe this near one is left out. */
const CLEAR = 9
/** The pause menu's panel starts at x 190 on the narrowest view (ui/pauseMenu.ts),
 * so nothing at or right of this is read. */
const RIGHT_LIMIT = 185

interface Paint {
  /** Of the probes only the resting board covers, how many are painted. */
  band: number
  /** Of the probes both sizes cover, how many are painted. */
  core: number
  /** How many of each were read. */
  read: [number, number]
}

/** Read the band and the core off the dashboard's canvas, re-reading until the
 * camera's yaw holds still across the read. */
async function paint(page: Page): Promise<Paint> {
  const map = (): Promise<{ eye: { heading: number }; blips: { x: number; z: number }[] }> =>
    page.evaluate(() => {
      const pow = (window as unknown as { pow?: { debug?: { map(): { eye: { heading: number }; blips: { x: number; z: number }[] } } } }).pow
      if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
      return pow.debug.map()
    })
  for (let attempt = 0; attempt < 200; attempt++) {
    const { eye, blips } = await map()
    const yaw = eye.heading
    const big = outline(SCANNER_SCALE, yaw)
    const small = outline(SCANNER_SCALE_SMALL, yaw)
    // Blips are drawn at the drawn size; a probe near one under EITHER size is
    // left out.
    const markers = [SCANNER_SCALE, SCANNER_SCALE_SMALL].flatMap((scale) =>
      blips.map((blip) => {
        const at = projectScanner((blip.x * scale) / SCANNER_REACH, (blip.z * scale) / SCANNER_REACH, yaw)
        return [
          SCANNER_CENTRE.left + scannerShrink(scale) + at.x,
          HEIGHT - SCANNER_CENTRE.fromBottom + at.y
        ] as Point
      })
    )
    const band: Point[] = []
    const core: Point[] = []
    for (let x = 10; x < RIGHT_LIMIT; x += 3) {
      for (let y = HEIGHT - 160; y < HEIGHT; y += 3) {
        const p: Point = [x, y]
        if (markers.some(([mx, my]) => Math.abs(mx - x) < CLEAR && Math.abs(my - y) < CLEAR)) continue
        const inBig = inside(big, p)
        const inSmall = inside(small, p)
        if (inBig > MARGIN && inSmall < -MARGIN) band.push(p)
        else if (inBig > MARGIN && inSmall > MARGIN) core.push(p)
      }
    }
    const painted = await page.evaluate(
      (spots) => {
        const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
        const context = canvas.getContext('2d')
        if (!context) throw new Error('the dashboard has no 2d context')
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
        return spots.map(([x, y]) => data[(Math.round(y) * canvas.width + Math.round(x)) * 4 + 3] > 200)
      },
      [...band, ...core]
    )
    const after = (await map()).eye.heading
    if (Math.abs(after - yaw) < 0.02) {
      const count = (from: number, to: number): number => painted.slice(from, to).filter(Boolean).length
      return {
        band: count(0, band.length) / Math.max(1, band.length),
        core: count(band.length, painted.length) / Math.max(1, core.length),
        read: [band.length, core.length]
      }
    }
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)))
  }
  throw new Error('the camera never held still long enough to read the map')
}

/** The board as drawn: 'rest', 'small', or neither yet. */
async function size(page: Page): Promise<string> {
  const read = await paint(page)
  if (read.read[0] < 20 || read.read[1] < 100 || read.core < 0.9) return `unread ${JSON.stringify(read)}`
  if (read.band > 0.9) return 'rest'
  if (read.band < 0.1) return 'small'
  return `between ${JSON.stringify(read)}`
}

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

const shot = async (page: Page, name: string): Promise<void> => {
  // A helper for the reviewer's eye, never judged here (docs/testing.md).
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) })
}

test('R1: the map shrinks while a gauge weapon is in hand, and rests again when it goes', async ({ app }) => {
  const { page } = app
  test.setTimeout(90_000)
  await openBattle(page)

  // Empty hands: no gauge, the resting size. exe: dll 0x1000FFA0, 0.151072.
  await expect.poll(() => size(page), { message: 'the map at rest', timeout: 15_000 }).toBe('rest')
  await shot(page, 'map-rest')

  // A GRENADE in hand raises the gauge, and the same branch shrinks the map.
  // exe: scanner/chain.md, 0x493CBD / 0x493CC9 — 0.121060.
  expect(await give(page, GRENADE)).toBe(true)
  await expect.poll(() => holding(page)).toBe(GRENADE)
  await expect.poll(() => size(page), { message: 'the map small with the gauge up', timeout: 5000 }).toBe('small')
  await shot(page, 'map-gauge')

  // Put away for SKIP TURN: the gauge goes, and the map grows back with it.
  // exe: scanner/chain.md, 0x493D67 / 0x493D74.
  expect(await chooseSkill(page, SKIP_TURN)).toBe(true)
  await expect.poll(() => size(page), { message: 'the map back at rest', timeout: 5000 }).toBe('rest')
  expect(app.errors()).toEqual([])
})

test('R2: the map shrinks while the pause flies the map view, and grows back when it closes', async ({ app }) => {
  const { page } = app
  test.setTimeout(90_000)
  await openBattle(page)
  await expect.poll(() => size(page), { message: 'the map at rest', timeout: 15_000 }).toBe('rest')

  // The pause enters camera mode 7, whose SetMode arm shrinks the map — and the
  // ramp plays under the menu, since the pause still draws.
  // exe: frontend/pause-camera.md, 0x49205F; scanner/map-view.md, 0x49FBF0 / 0x49FC16.
  await tap(page, 'pause')
  await expect.poll(() => size(page), { message: 'the map small under the pause', timeout: 5000 }).toBe('small')
  await shot(page, 'map-paused')

  // Closing it leaves mode 7, which grows the map back with no gauge up.
  // exe: frontend/pause-camera.md, 0x49F851..0x49F867.
  await tap(page, 'pause')
  await expect.poll(() => size(page), { message: 'the map back at rest', timeout: 5000 }).toBe('rest')
  expect(app.errors()).toEqual([])
})

test('#890 R2, R6: the map is small under a generated level\'s card, and grows back on PLAY THIS LEVEL', async ({ app }) => {
  const { page } = app
  test.setTimeout(90_000)
  await openGenerated(page, 'ABCDEFGHIJK')
  // The card opens in mode 7 too, and leaving it is what grows the map.
  // exe: turns/pregame-card.md, 0x496C47; 0x49F7BC..0x49F86F.
  await expect.poll(() => size(page), { message: 'the map small under the card', timeout: 15_000 }).toBe('small')
  await takeCard(page, PregameItem.Play)
  await expect.poll(() => size(page), { message: 'the map back at rest', timeout: 5000 }).toBe('rest')
  expect(app.errors()).toEqual([])
})
