// PHASE 002 (app) — 57 SPECIAL OPS on screen, in the app: the press, the pig
// gone aboard the airship, and the pig let fall over the point aimed at.
//
// `[exe]` `objects/airship.md` and `weapons/fire/airstrike-press.md` (the
// disasm repo): 57 in hand raises the targeting view (0x493C29); one FIRE
// press puts the point down and fires (0x493F93); `Pig::Fire`'s arm for 57
// whistles, `P_WHISTL` (0x469554), and runs on into `Pig::Attack`, whose arm
// 0x469B4C sends the airship with the pig aboard and clears the pig's draw
// byte (0x469B7B); over the target the cargo arm lets it go (0x49B05F), drawn
// again (0x471692), squealing `P_SQUEA1` (0x49B268). The numbers are pinned
// headless (unit/specialOps.spec.ts); this is what the player sees.
//
// A PAINT check (docs/testing.md): while the pig is aboard, the frozen frame
// looking at where it stood is the same with the acting pig's model taken off
// as it is drawn now — and different with the model forced on, which proves
// the lens sees the spot.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { chooseSkill, hold, holding, tap } from '../controller'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { provingGroundBlocks } from '../../src/lib/game/provingTerrain'
import { TerrainQuery } from '../../src/lib/game/terrain'

const SPECIAL_OPS = 57

type Rgb = [number, number, number]
interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow.debug`. */
interface Debug {
  view(): string
  sounds(): string[]
  airshipsDrawn(): Spot[]
  currentPig(): { x: number; z: number }
  shelter(): { drawn: boolean }
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  paintActing(live: boolean): void
}

const view = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.view())

const sounds = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.sounds())

const currentPig = (page: Page): Promise<{ x: number; z: number }> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.currentPig())

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: { battle: { pause(on: boolean): boolean } } }).pow.battle.pause(wanted)
  }, wanted)

/** The frozen frame from `eye`, at a grid of pixels round where `at`
 * projects: as it is drawn now, with the acting pig forced on, and with it
 * taken off. Taken in one go, so nothing moves under it. */
const looks = (page: Page, eye: Spot, at: Spot): Promise<{ now: Rgb[]; on: Rgb[]; off: Rgb[] }> =>
  page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const clip = through(projection, through(view, [at.x, at.y, at.z, 1]))
      const cx = ((clip[0] / clip[3] + 1) / 2) * width
      const cy = ((1 - clip[1] / clip[3]) / 2) * height
      const spots: [number, number][] = []
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) spots.push([Math.round(cx + dx * 3), Math.round(cy + dy * 3)])
      }
      const now = debug.pixelsFrom(eye, at, spots)
      debug.paintActing(true)
      const on = debug.pixelsFrom(eye, at, spots)
      debug.paintActing(false)
      const off = debug.pixelsFrom(eye, at, spots)
      return { now, on, off }
    },
    { eye, at }
  )

/** How far apart two pixels may be, over the three channels, and still be
 * the same thing drawn. */
const SAME = 24

const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length / a.length

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('57: one press whistles, the pig is gone aboard, and it is let fall over the point aimed at', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), SPECIAL_OPS)
  ).toBe(true)
  // Empty the hand, then take 57 out of the menu the way a player does: the
  // taking is what raises the targeting view (0x493C29).
  await tap(page, 'skills')
  await tap(page, 'skills')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, SPECIAL_OPS), '57 is not in the menu').toBe(true)
  await expect.poll(() => view(page), { timeout: 5000, message: 'the targeting view' }).toBe('target')
  // The walk keys are the view's pad: the cursor goes off across the field,
  // so the point aimed at is well away from where the pig stands.
  await hold(page, 'turnRight', 1500)

  const ground = new TerrainQuery(provingGroundBlocks())
  const stood = await currentPig(page)
  // One press: the point is down and fired (0x493F93), the pig whistles
  // (0x469554)…
  await tap(page, 'fire')
  await expect.poll(() => view(page), { timeout: 3000, message: 'the view to close' }).not.toBe('target')
  await expect.poll(async () => (await sounds(page)).includes('P_WHISTL'), { timeout: 5000, message: 'P_WHISTL' }).toBe(true)
  // …and an airship is on its way with the pig aboard (0x469B58).
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.airshipsDrawn().length), {
      timeout: 5000,
      message: 'an airship drawn'
    })
    .toBe(1)

  await pause(page, true)
  try {
    // Where the pig stood, a little over its soles, in world space (the
    // game's with y and z negated), and a lens 900 off and 500 up.
    const at = { x: stood.x, y: -ground.height(stood.x, stood.z) + 120, z: -stood.z }
    const eye = { x: at.x + 900, y: at.y + 500, z: at.z + 0.01 }
    const seen = await looks(page, eye, at)
    // exe: 0x469B7B — aboard, `[pig+0x30] = 0`: not drawn. The picture is the
    // one with the pig's model taken off…
    expect(differing(seen.now, seen.off), 'the pig is drawn where it stood').toBeLessThan(0.05)
    // …and the lens does see the spot: with the model forced on it differs.
    expect(differing(seen.on, seen.off), 'the lens does not see where the pig stood').toBeGreaterThan(0.2)
  } finally {
    await pause(page, false)
  }

  // Over the target the airship lets it go, and it is drawn again (0x471692),
  // squealing as it goes (0x49B268).
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.shelter().drawn), {
      timeout: 40_000,
      message: 'the pig drawn again'
    })
    .toBe(true)
  expect(await sounds(page)).toContain('P_SQUEA1')
  // …and it comes down far from where it stood: at the point aimed at.
  const landed = await currentPig(page)
  expect(Math.hypot(landed.x - stood.x, landed.z - stood.z), 'how far the pig was carried').toBeGreaterThan(1000)
  expect(app.errors()).toEqual([])
})
