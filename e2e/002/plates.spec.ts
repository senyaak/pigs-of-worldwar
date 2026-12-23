// PHASE 002 (app) — THE NAME PLATES ON THE CANVAS: a swimming pig's, up while the
// camera moves and every other plate is out, and the pause's, up while its camera
// flies.
//
// The rules are pinned pure (unit/platesUp.spec.ts, unit/plateSpread.spec.ts,
// unit/plates.spec.ts). What is here is what no rule can see: that the scene
// hands the dashboard the swimmer, and the pause its camera. On CAMP, which
// `pow.open` starts as a game of one player, so it is also the one battle whose
// plates carry no heart.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, hud, press, release, tap, warp } from '../controller'
import { GAME_DIR } from '../launch'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { EXE_FRAME_MS } from '../view'
import { parsePmg } from '../../src/lib/formats/pmg'
import { FULLY_IN } from '../../src/lib/game/platesUp'
import { TerrainQuery } from '../../src/lib/game/terrain'

/** The middle of CAMP's pond, off the map's own water flags. */
const pond = (): { x: number; z: number } => {
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))
  const wet: { x: number; z: number }[] = []
  for (let x = -16000; x < 16000; x += 128) {
    for (let z = -16000; z < 16000; z += 128) if (query.isWater(x, z)) wet.push({ x, z })
  }
  if (wet.length === 0) throw new Error('CAMP has no water — the map is not what this spec thinks')
  const mid = {
    x: wet.reduce((sum, one) => sum + one.x, 0) / wet.length,
    z: wet.reduce((sum, one) => sum + one.z, 0) / wet.length
  }
  return wet.reduce((best, one) =>
    Math.hypot(one.x - mid.x, one.z - mid.z) < Math.hypot(best.x - mid.x, best.z - mid.z) ? one : best
  )
}

interface PlateInk {
  /** How far in the plates are as the box was read, 0 to 255. */
  plates: number
  /** Fully opaque pixels in the acting pig's plate's box. */
  solid: number
  /** …and of those, the heart's red. */
  heart: number
}

/** What is painted in the acting pig's plate's box, over it as it is on the
 * screen this very frame (lib/game/plateSpread.ts, home). */
const plateInk = (page: Page): Promise<PlateInk> =>
  page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const debug = window.pow!.debug!
    const said = debug.hud()
    const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
    const plate = debug.plates(canvas.width, canvas.height).find((one) => one.name === said.pig)
    if (!plate) return { plates: said.plates, solid: 0, heart: 0 }
    // exe: 0x459D6D..0x459DCC — 70 × 48 pixels at every Display Mode, its bottom half
    // the pig's square over the centre. The suite runs at 640x480, `scale` 1.
    const scale = canvas.height / 480
    const { data } = canvas
      .getContext('2d')!
      .getImageData(
        Math.round(plate.x - 35 * scale),
        Math.round(plate.y - (0x2c880 / plate.depth / 2 + 48) * scale),
        Math.round(70 * scale),
        Math.round(48 * scale)
      )
    let solid = 0
    let heart = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] !== 255) continue
      solid++
      if (data[i] > 150 && data[i + 1] < 40 && data[i + 2] > 50 && data[i + 2] < 130) heart++
    }
    return { plates: said.plates, solid, heart }
  })

/** A name's letters are hundreds of pixels. */
const A_NAME = 150

test('a swimming pig keeps its plate while the camera moves, and a walking one does not', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await press(page, 'turnLeft')
  await expect.poll(async () => (await hud(page)).plates, { message: 'the turn takes the plates out' }).toBe(0)
  expect((await plateInk(page)).solid, 'on dry land nothing is over it').toBeLessThan(A_NAME)
  await release(page, 'turnLeft')

  const wet = pond()
  await warp(page, wet.x, wet.z, 0)
  await beginTurn(page)
  expect((await hud(page)).swimming, 'the warp put it in the water').toBe(true)
  await press(page, 'turnLeft')
  await expect.poll(async () => (await hud(page)).plates, { message: 'the plates are out again' }).toBe(0)
  const swimming = await plateInk(page)
  await page.screenshot({ path: test.info().outputPath('swimmer.png') })
  await release(page, 'turnLeft')
  // exe: 0x440D50 → 0x45A705..0x45A727 — its own plate every picture, alpha 0xFF.
  expect(swimming, 'read with every other plate out').toMatchObject({ plates: 0 })
  expect(swimming.solid, 'and its name is there').toBeGreaterThan(A_NAME)
  // exe: 0x45A805..0x45A815 — the campaign's first mission: the name alone.
  expect(swimming.heart, 'with no heart').toBe(0)
  expect(app.errors()).toEqual([])
})

test('the pause has the plates up while its camera flies', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await holdClock(page)
  await press(page, 'turnLeft')
  await advanceUntil(page, 'the plates out', async () => (await hud(page)).plates === 0)
  await release(page, 'turnLeft')
  // exe: 0x49205F the pause's camera is mode 7, and 0x4A0E83 holds the plates up
  // in it on every step, flying or not.
  await tap(page, 'pause')
  await advanceUntil(page, 'the plates up under the pause', async () => (await hud(page)).plates === FULLY_IN)
  const eye = (): Promise<{ x: number; z: number }> => page.evaluate(() => window.pow!.debug!.camera())
  const was = await eye()
  // exe: 0x4A4E5E — mode 7's bearing goes up on every frame: ten of them.
  await advance(page, 10 * EXE_FRAME_MS)
  const now = await eye()
  expect(Math.hypot(now.x - was.x, now.z - was.z), 'the camera flies').toBeGreaterThan(10)
  expect((await hud(page)).plates, 'and they stay up').toBe(FULLY_IN)
  await page.screenshot({ path: test.info().outputPath('pause.png') })
  await tap(page, 'pause')
  expect(app.errors()).toEqual([])
})
