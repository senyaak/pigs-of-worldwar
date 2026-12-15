// PHASE 002 (app) — A BURST'S PUFFS ARE THEIR OWN ROW'S COLOUR, NOT THE ONE GREY.
//
// The K and L spawner 0x48C860 takes its particles' colour out of the row,
// `param(base+6..8)`; only the I and J spawner 0x48C160 hard-codes the grey 0x4210
// (exe: effects/burst.md, 0x48c35d). The remake painted every puff that grey (#411).
// The cattle prod's hit is the cleanest burst on the canvas to read it on: row 9's
// stage K alone, fifteen puffs of (11,7,15) thrown neither up nor out, so they sit
// in one stack on the strike point (exe: effects/melee-and-breaking.md, row 9's K,
// the bytes from 0x4D6760). The row is pinned in unit/effects.spec.ts and the 0x48
// missile's (5,5,5) in unit/missileBursts.spec.ts; a debug read says what the view
// thinks and the canvas says what was laid down (docs/testing.md), so here a dummy
// on the proving ground takes the prod, the battle is frozen on the first frame its
// puffs are up, and the canvas is read with those puffs and with no effect at all.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, holding, swapMap, tap, warp, weaponOut } from '../controller'
import { openBattle } from '../load'
import { cloudChannel } from '../../src/lib/game/cloud'
import { hitEffectOf } from '../../src/lib/game/effects'
import { DUMMIES_AT } from '../../src/lib/game/provingGround'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

const CATTLE_PROD = 5

/** How far in front of the swinger the dummy stands: inside the blades' reach
 * (e2e/000/proving-bench-blades.spec.ts, `ARMS_LENGTH`). */
const ARMS_LENGTH = 180

/** The square of spots read about the stack, in pixels each way, and how far
 * apart. */
const SPREAD = 120
const STEP = 12

/** A spot shows the row's colour when every channel is this near the colour the
 * puff is painted (`puffColour`): fifteen puffs stacked lay it down solid in the
 * middle of the stack, and the one grey (100,100,100) is 57 off on green. */
const NEAR = 12

/** Spots that must show it: the dummy and the swinger stand in the stack. */
const FLOOR = 6

/** What the frozen frame showed. */
interface Frame {
  /** Puffs of the row's colour up, as the view has them. */
  puffs: number
  /** Spots read, and each one's pixel with those puffs and with no effect. */
  lit: Rgb[]
  bare: Rgb[]
}

/** Start watching in the page for the first frame with the prod's puffs up —
 * polling from the test would miss it — freeze it, read the canvas and let it go. */
const watchThePuffs = (page: Page, colour: Rgb): Promise<void> =>
  page.evaluate(
    ({ colour, spread, step }) => {
      const { pow } = window
      if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
      const { debug, battle } = pow
      type Frame = { puffs: number; lit: [number, number, number][]; bare: [number, number, number][] }
      const ours = (): { x: number; y: number; z: number }[] =>
        debug.puffs().filter((one) => one.colour.every((c, k) => c === colour[k]))
      const w = window as unknown as { __puffs?: Promise<Frame> }
      w.__puffs = new Promise<Frame>((resolve, reject) => {
        const deadline = performance.now() + 20_000
        const sample = (): void => {
          if (performance.now() >= deadline) {
            reject(new Error("the prod landed no puff of row 9's colour"))
            return
          }
          if (ours().length === 0) {
            requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          debug.paintEffects(true)
          const puffs = ours()
          // World space, Y up: from above the stack and a little behind the swing,
          // near enough that no map's haze has started.
          const at = {
            x: puffs.reduce((s, one) => s + one.x, 0) / puffs.length,
            y: puffs.reduce((s, one) => s + one.y, 0) / puffs.length,
            z: puffs.reduce((s, one) => s + one.z, 0) / puffs.length
          }
          const eye = { x: at.x, y: at.y + 500, z: at.z + 200 }
          const { view, projection, width, height } = debug.lensFrom(eye, at)
          const through = (m: number[], v: number[]): number[] =>
            [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
          const clip = through(projection, through(view, [at.x, at.y, at.z, 1]))
          const middle = [
            Math.floor(((clip[0] / clip[3] + 1) / 2) * width),
            Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
          ]
          const spots: [number, number][] = []
          for (let dy = -spread; dy <= spread; dy += step) {
            for (let dx = -spread; dx <= spread; dx += step) {
              const x = middle[0] + dx
              const y = middle[1] + dy
              if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
            }
          }
          debug.paintPuffs([colour])
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintPuffs([])
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(true)
          battle.pause(false)
          resolve({ puffs: puffs.length, lit, bare })
        }
        requestAnimationFrame(sample)
      })
    },
    { colour, spread: SPREAD, step: STEP }
  )

const puffFrame = (page: Page): Promise<Frame> =>
  page.evaluate(() => {
    const w = window as unknown as { __puffs?: Promise<Frame> }
    if (!w.__puffs) throw new Error('nobody is watching for the puffs')
    return w.__puffs
  })

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("#411 R1: a cattle prod's burst is drawn in row 9's colour, not the one grey", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  expect(await give(page, CATTLE_PROD)).toBe(true)
  await expect.poll(() => holding(page)).toBe(CATTLE_PROD)

  // exe: effects/melee-and-breaking.md, row 9's K — fifteen on the first frame, up
  // 0, out 0, colour (11,7,15), out of the row through 0x48C860 (effects/burst.md).
  const hit = hitEffectOf(CATTLE_PROD)
  if (hit === null) throw new Error('the cattle prod throws no effect')
  const colour: Rgb = [11, 7, 15]
  expect(hit.bursts).toEqual([{ at: 1, count: 15, colour, out: 0, up: 0, jitter: 50, gravity: 0, step: 6 }])
  // What the puff is painted, through its law (`puffColour`): (68,43,93).
  const painted: Rgb = [cloudChannel(colour[0]), cloudChannel(colour[1]), cloudChannel(colour[2])]
  expect(painted).toEqual([68, 43, 93])

  // The nearest dummy (lib/game/provingGround.ts), the swinger at arm's length
  // behind it, facing it: heading 0 is game +z.
  const [dummy] = DUMMIES_AT
  await warp(page, dummy.x, dummy.z - ARMS_LENGTH, 0)
  await beginTurn(page)
  await weaponOut(page)
  await watchThePuffs(page, colour)
  await tap(page, 'fire')
  const frame = await puffFrame(page)

  const shows = frame.lit.map(
    (pixel, i) =>
      pixel.every((c, k) => Math.abs(c - painted[k]) <= NEAR) &&
      frame.bare[i].some((c, k) => Math.abs(c - painted[k]) > NEAR)
  )
  const count = shows.filter(Boolean).length
  const record = frame.lit
    .map((pixel, i) => (shows[i] ? `${pixel.join(',')}/${frame.bare[i].join(',')}` : ''))
    .filter((one) => one !== '')
    .slice(0, 12)
  console.log(`prod puffs ${frame.puffs}; spots in row 9's colour ${count} of ${frame.lit.length} | ${record.join(' ')}`)

  expect(frame.puffs, "the prod's fifteen puffs are up").toBe(15)
  // The stack is on the canvas in the row's (11,7,15), painted (68,43,93) — where
  // it was the one grey, (100,100,100), whatever the row.
  expect(count, `spots that turned row 9's colour: ${record.join(' ')}`).toBeGreaterThanOrEqual(FLOOR)

  expect(app.errors()).toEqual([])
})
