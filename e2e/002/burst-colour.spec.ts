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
// puffs are up, and the light on the canvas is held to the fifteen puffs' own, texel times
// colour (e2e/puffLight.ts).

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, holding, swapMap, tap, warp, weaponOut } from '../controller'
import { openBattle } from '../load'
import { picture } from '../picture'
import { drawnColour, shareOffTheArt } from '../puffLight'
import { hitEffectOf } from '../../src/lib/game/effects'
import { DUMMIES_AT } from '../../src/lib/game/provingGround'
import { softBlob } from '../../src/renderer/src/three/softBlob'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

const CATTLE_PROD = 5

/** How far in front of the swinger the dummy stands: inside the blades' reach
 * (e2e/000/proving-bench-blades.spec.ts, `ARMS_LENGTH`). */
const ARMS_LENGTH = 180

/** Every other pixel is read where the puffs should add this much to a channel. */
const PIXEL_STEP = 2
const LEAST = 8
/** A channel may be off by this many of 255, fifteen puffs each rounded to a byte by the
 * card, and this share of them by more: where the dummy or the ground hides a puff. In the
 * one grey the blue would be off by a third. */
const WITHIN = 6
const SHARE = 0.1

interface Spot {
  x: number
  y: number
  z: number
}

/** The puffs of the row's colour up in the frozen frame, world space, as the view has them. */
type Puff = Spot & { age: number; width: number }

/** Start watching in the page for the first frame with the prod's puffs up —
 * polling from the test would miss it — and freeze it. */
const watchThePuffs = (page: Page, colour: Rgb): Promise<void> =>
  page.evaluate((colour) => {
    const { pow } = window
    if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
    const { debug, battle } = pow
    type Puff = { x: number; y: number; z: number; age: number; width: number }
    const ours = (): Puff[] => debug.puffs().filter((one) => one.colour.every((c, k) => c === colour[k]))
    const w = window as unknown as { __puffs?: Promise<Puff[]> }
    w.__puffs = new Promise<Puff[]>((resolve, reject) => {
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
        resolve(ours())
      }
      requestAnimationFrame(sample)
    })
  }, colour)

const puffFrame = (page: Page): Promise<Puff[]> =>
  page.evaluate(() => {
    const w = window as unknown as { __puffs?: Promise<Puff[]> }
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
  const brightness = 15
  expect(hit.bursts).toEqual([{ at: 1, count: 15, colour, out: 0, up: 0, jitter: 50, gravity: 0, step: 6, size: 3, growth: -3, brightness }])

  // The nearest dummy (lib/game/provingGround.ts), the swinger at arm's length
  // behind it, facing it: heading 0 is game +z.
  const [dummy] = DUMMIES_AT
  await warp(page, dummy.x, dummy.z - ARMS_LENGTH, 0)
  await beginTurn(page)
  await weaponOut(page)
  await watchThePuffs(page, colour)
  await tap(page, 'fire')
  const up = await puffFrame(page)
  expect(up, "the prod's fifteen puffs are up").toHaveLength(15)

  // From above the stack and a little behind the swing. World space, Y up.
  const mean = (of: (one: Spot) => number): number => up.reduce((sum, one) => sum + of(one), 0) / up.length
  const at = { x: mean((one) => one.x), y: mean((one) => one.y), z: mean((one) => one.z) }
  const eye = { x: at.x, y: at.y + 900, z: at.z + 360 }
  await picture(page, eye, at, 'prod.png')
  // Each is row 9's (11,7,15) at its brightness and age (exe: 0x489CD7..0x489D90), added
  // (0x489D9D), where it was the one grey whatever the row.
  const art = softBlob()
  const puffs = up.map((one) => ({ ...one, art, colour: drawnColour(colour, brightness, one.age) }))
  const worn = await shareOffTheArt(page, 'paintEffects', puffs, { eye, at }, { step: PIXEL_STEP, least: LEAST, within: WITHIN })
  console.log(`the prod's puffs: ${worn.said}`)
  expect(worn.share, `not row 9's colour, added: ${worn.said}`).toBeLessThanOrEqual(SHARE)

  expect(app.errors()).toEqual([])
})
