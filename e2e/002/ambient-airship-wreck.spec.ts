// PHASE 002 (app) — A DOWNED AMBIENT AIRSHIP'S WRECK, in the app: its bang, and
// its crate falling out of it to the ground, where it stays.
//
// `[exe]` `objects/airship.md` § The wreck and `objects/airship-crate-fall.md`
// (the disasm repo): the wreck arm plays E_1 (0x49AC56) and, off the training
// ground with fewer than five pickups alive, makes a skill crate of 57, 58 or 59
// under the hull (0x49AD4A..0x49AFE0), which falls straight down under plain
// gravity and stops dead at the ground (0x466200). The numbers are pinned
// headless (unit/ambientWreck.spec.ts); this is what the player sees.
//
// A PAINT check (docs/testing.md): the frozen frame drawn with the crate and
// without it differs where it projects — in the air, where the engine has it
// falling, and then on the ground, where it rests. The proving ground is not the
// training ground, and its crates are fewer than five. A picture of each look is
// written to test-results/ for the reviewer to open; no assertion reads it.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'

type Spot = { x: number; y: number; z: number }
interface Flying {
  id: number
  x: number
  y: number
  z: number
}
interface Falling extends Spot {
  id: number
  sinking: number
}

interface Debug {
  ambientDrawn(): unknown[]
  ambient(): Flying | null
  wreckCrates(): Falling[]
  sounds(): string[]
  looseRound(skill: number, at: Spot, aim: number): boolean
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[], without?: readonly number[]): [number, number, number][]
  props(): { at: { name: string; x: number; y: number; z: number; visible: boolean }[] }
}

/** 7 RIFLE: kind 0x0D, a hull's 0xA00 (0x4C2244). */
const RIFLE = 7
/** The exe's aim straight up (0x400 of 4096). */
const UP = 0x400
/** CRATE1's half-height (`objects/pickup-height.md`). */
const HALF = 96

const drawnShips = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.ambientDrawn().length)

const propsDrawn = (page: Page): Promise<ReturnType<Debug['props']>> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.props())

const flying = (page: Page): Promise<Flying | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.ambient())

const falling = (page: Page): Promise<Falling[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.wreckCrates())

const heardE1 = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.sounds().filter((one) => one === 'E_1').length)

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: { battle: { pause(on: boolean): boolean } } }).pow.battle.pause(wanted)
  }, wanted)

/** Game space (Y-down) to the scene's world: the battle's root is turned half
 * round x (docs/facts/space-and-scale.md). */
const world = (at: Spot): Spot => ({ x: at.x, y: -at.y, z: -at.z })

/** A look at `at` (world space) from 1200 off on x and 500 over. */
const eyeOn = (at: Spot): Spot => ({ x: at.x + 1200, y: at.y + 500, z: at.z })

/** The frozen frame from `eye` at a grid of pixels over where `at` projects,
 * drawn with record `id` and without: how many changed, of how many. */
const withAndWithout = (page: Page, eye: Spot, at: Spot, id: number): Promise<{ spots: number; changed: number }> =>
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
    { eye, at, id, half: HALF }
  )

/** That look drawn once on the canvas and written out as a picture, for the
 * reviewer: a helper, never read back by the spec (docs/testing.md). */
const picture = async (page: Page, eye: Spot, at: Spot, name: string): Promise<void> => {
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
  const folder = join('test-results', 'ambient-airship-wreck')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, name), Buffer.from(data.replace(/^data:image\/png;base64,/, ''), 'base64'))
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** Wait for the ambient airship, shoot it down with a rifle round from under
 * it, and wait for its E_1 (0x49AC56): where it was, and the battle paused on
 * the step the bang was heard on or soon after. */
const downIt = async (page: Page): Promise<Flying> => {
  // exe: 0x4916AD — it comes once a pig is in hand (unit/ambientAirships.spec.ts).
  await expect.poll(() => drawnShips(page), { timeout: 30_000, message: 'the ambient airship drawn' }).toBe(1)
  await pause(page, true)
  const bangs = await heardE1(page)
  let downed: Flying
  try {
    const now = await flying(page)
    if (now === null) throw new Error('no ambient airship in the engine')
    downed = now
    // exe: 0x499ECA, 0x499D5B — a round straight up from 200 under its box.
    const loosed = await page.evaluate(
      ({ skill, at, aim }) => (window as unknown as { pow: { debug: Debug } }).pow.debug.looseRound(skill, at, aim),
      { skill: RIFLE, at: { x: now.x, y: now.y + 1224, z: now.z }, aim: UP }
    )
    expect(loosed).toBe(true)
  } finally {
    await pause(page, false)
  }
  // exe: 0x49AC56 — E_1 at the wreck, the hit's own step.
  await expect.poll(() => heardE1(page), { timeout: 5000, message: 'E_1 at the wreck' }).toBeGreaterThan(bangs)
  await pause(page, true)
  return downed
}

test('#672 R1, R2: a downed ambient airship bangs, and its crate falls out of it to the ground and stays', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // A campaign map, not the training ground, with four pickups on it
  // (TRENCH.POG's records): under the five of 0x49AD7D.
  await openBattle(page, 'TRENCH')
  const downed = await downIt(page)
  let crate: Falling
  try {
    // exe: 0x49AD4A..0x49AFE0 — made on the wreck's step, so there when E_1 is.
    const made = await falling(page)
    expect(made.length, 'the crate out of the wreck').toBe(1)
    ;[crate] = made
    // exe: under the hull, or at it for 57 (0x49AF9F, 0x49AE11), pinned in
    // unit/ambientWreck.spec.ts. Here only roughly: the ship flew on while the
    // round climbed, and the crate has fallen a few frames by the time E_1 is read.
    expect(Math.hypot(crate.x - downed.x, crate.z - downed.z)).toBeLessThan(2048)
    expect(crate.y).toBeGreaterThanOrEqual(downed.y)
    // In the air: drawn where the engine has it.
    const at = world(crate)
    const eye = eyeOn(at)
    const seen = await withAndWithout(page, eye, at, crate.id)
    expect(seen.changed, `pixels the falling crate changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
    await picture(page, eye, at, 'falling.png')
  } finally {
    await pause(page, false)
  }

  // exe: 0x466407, 0x46640E — it stops at its first touch of the ground.
  await expect.poll(async () => (await falling(page)).length, { timeout: 10_000, message: 'the crate down' }).toBe(0)
  // A dry landing leaves it on the map: one CRATE1 drawn on the ground under where it fell.
  await pause(page, true)
  try {
    const props = await propsDrawn(page)
    const down = props.at.filter(
      (one) => one.name === 'CRATE1' && one.visible && Math.hypot(one.x - crate.x, one.z - crate.z) < 1
    )
    expect(down.length, 'the landed crate drawn where it fell').toBe(1)
    const rest = { x: down[0].x, y: down[0].y, z: down[0].z }
    expect(rest.y).toBeGreaterThan(crate.y)
    const at = world(rest)
    const eye = eyeOn(at)
    const seen = await withAndWithout(page, eye, at, crate.id)
    expect(seen.changed, `pixels the landed crate changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
    await picture(page, eye, at, 'landed.png')
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})

test('#672 R3: on a map with five pickups or more the wreck bangs and lets no crate fall', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // The proving ground's row of 48 crates (docs/facts/proving-ground.md): at
  // or over the five of 0x49AD7D.
  await openBattle(page, PROVING_GROUND)
  await downIt(page)
  try {
    // exe: 0x49AD7D — no crate made on the wreck's step, the step E_1 was heard on.
    expect(await falling(page)).toEqual([])
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})
