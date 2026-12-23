// PHASE 002 (app) — A FULL KIT AND A CRATE, and a crate against a parked vehicle, in the
// app (#814): what the player sees and hears.
//
// `[exe]` `skills/full-kit-crate.md`, `objects/vehicle-touch.md`, `movement/pairing.md`
// (the disasm repo). The rules are pinned headless (unit/cratesMet.spec.ts). A PAINT check
// (docs/testing.md) on the held clock: the same frame drawn with the crate and without it
// differs where the crate is. A picture of each look is written to test-results/ for the
// reviewer to open; no assertion reads it.

import { existsSync } from 'node:fs'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { warp } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture, withAndWithout, world } from '../recordLook'
import type { Spot } from '../recordLook'
import { MAX_SLOTS } from '../../src/lib/game/inventory'
import { pickupsOf } from '../../src/lib/game/pickups'
import type { Pickup } from '../../src/lib/game/pickups'
import { crateAt, PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import { skillFromCrate } from '../../src/lib/game/skills'

interface Debug {
  squads(): { pigs: { id: number }[] }[]
  standPig(id: number, x: number, z: number): void
  fell(id: number): void
  parkHull(id: number, x: number, z: number, turn: number): void
  propDrawn(id: number): boolean
  carrying(): { skill: number; amount: number }[]
  sounds(): string[]
  script(): { falling: number }
  wokenCrates(): { id: number }[]
  props(): { at: { name: string; x: number; y: number; z: number; visible: boolean }[] }
}

/** One exe frame of the held clock (`scale/frame-rate.md`, 0x48F02B). */
const FRAME_MS = 40
/** CRATE1's half-height (`objects/pickup-height.md`). */
const HALF = 96
/** The crate of the proving ground's row looked at, far from the acting pig's mark. */
const ROW = 12
/** The felled dummy this far to the crate's side: 002/thrown-crate.spec.ts. */
const BESIDE = 230
/** BAY's drop point, tile (48, 46), and what its crate holds: 002/objective-arrival.spec.ts. */
const BAY_POINT = { x: 48 * 512 - 0x3f00, z: 46 * 512 - 0x3f00 }
const BAY_CRATE = { skill: skillFromCrate(14) ?? 0, amount: 5 }

const crateOfRow = (): Pickup => {
  const place = crateAt(ROW)
  const crate = pickupsOf(provingGroundObjects()).find((one) => one.x === place.x && one.z === place.z)
  if (!crate) throw new Error('no crate where the row puts one')
  return crate
}

const ask = <K extends 'carrying' | 'sounds' | 'script' | 'wokenCrates'>(page: Page, name: K): Promise<ReturnType<Debug[K]>> =>
  page.evaluate((name) => (window as unknown as { pow: { debug: Debug } }).pow.debug[name]() as never, name)

const drawn = (page: Page, id: number): Promise<boolean> =>
  page.evaluate((id) => (window as unknown as { pow: { debug: Debug } }).pow.debug.propDrawn(id), id)

const crates = (page: Page): Promise<Spot[]> =>
  page.evaluate(() =>
    (window as unknown as { pow: { debug: Debug } }).pow.debug
      .props()
      .at.filter((one) => one.name === 'CRATE1' && one.visible)
      .map(({ x, y, z }) => ({ x, y, z }))
  )

/** The acting pig's kit made fifteen skills, `skill` one of them with a round. */
const fill = async (page: Page, skill: number): Promise<void> => {
  const held = await page.evaluate(
    ({ skill, most }) => {
      const { pow } = window as unknown as { pow: { debug: Debug; give(skill: number, amount: number): boolean } }
      if (!pow.debug.carrying().some((slot) => slot.skill === skill)) pow.give(skill, 1)
      for (let next = 1; pow.debug.carrying().length < most; next++) {
        if (!pow.debug.carrying().some((slot) => slot.skill === next)) pow.give(next, 1)
      }
      return pow.debug.carrying().length
    },
    { skill, most: MAX_SLOTS }
  )
  expect(held).toBe(MAX_SLOTS)
}

const amount = async (page: Page, skill: number): Promise<number> =>
  (await ask(page, 'carrying')).find((slot) => slot.skill === skill)?.amount ?? 0

const eyeOn = (at: Spot): Spot => ({ x: at.x - 1200, y: at.y + 500, z: at.z })

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('#814 R1: a pig with fifteen skills stands in a crate of one of them, and it stays, without a sound', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  const crate = crateOfRow()
  if (crate.skill === null) throw new Error('a health crate in the row')
  await holdClock(page)
  await fill(page, crate.skill)
  const had = await amount(page, crate.skill)
  await warp(page, crate.x, crate.z + 60, 0)
  const from = (await ask(page, 'sounds')).length
  await advance(page, 25 * FRAME_MS)
  // exe: 0x466851..0x466880 — nothing: neither the whoop nor the "oww".
  const heard = (await ask(page, 'sounds')).slice(from)
  expect(heard).not.toContain('P_WHOOPE')
  expect(heard).not.toContain('P_OWW')
  expect(await amount(page, crate.skill)).toBe(had)
  const [stood] = (await crates(page)).filter((one) => Math.hypot(one.x - crate.x, one.z - crate.z) < 1)
  if (stood === undefined) throw new Error('the crate is not drawn')
  const at = world(stood)
  const seen = await withAndWithout(page, { x: at.x - 700, y: at.y + 500, z: at.z }, at, crate.id, HALF)
  expect(seen.changed / seen.spots, 'the crate on the canvas').toBeGreaterThan(1 / 8)
  await picture(page, eyeOn(at), at, 'full-kit-crate/stays.png')
  await advance(page, FRAME_MS)
  await page.screenshot({ path: 'test-results/full-kit-crate/stays-screen.png' })
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})

test('#814 R1b, R3: the crate that comes down on a full pig is its own over its head, with the "oww"', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, 'BAY')
  await holdClock(page)
  await fill(page, BAY_CRATE.skill)
  const had = await amount(page, BAY_CRATE.skill)
  const before = (await crates(page)).length
  await warp(page, BAY_POINT.x, BAY_POINT.z, 0)
  await advanceUntil(page, 'the crate on its way down', async () => (await ask(page, 'script')).falling > 0, 20_000)
  const from = (await ask(page, 'sounds')).length
  let last: Spot | null = null
  await advanceUntil(
    page,
    'the crate gone',
    async () => {
      if ((await ask(page, 'script')).falling === 0) return true
      const near = (await crates(page)).filter((one) => Math.hypot(one.x - BAY_POINT.x, one.z - BAY_POINT.z) < 2)
      last = near[0] ?? last
      return false
    },
    20_000
  )
  if (last === null) throw new Error('the crate was never drawn')
  const node = await page.evaluate(() =>
    (window as unknown as { pow: { debug: { currentNodeY(): number } } }).pow.debug.currentNodeY()
  )
  // exe: 0x466690 — the boxes' touch: a crate's bottom at a pig's height, not its feet.
  expect((last as Spot).y + HALF, 'over its head').toBeLessThan(node)
  expect((await crates(page)).length).toBe(before)
  // exe: 0x465649..0x465675, then 0x46577B → 0x46584A..0x465927 — the rounds are its
  // own, and it is told all the same.
  expect(await amount(page, BAY_CRATE.skill)).toBe(had + BAY_CRATE.amount)
  await advance(page, FRAME_MS)
  expect((await ask(page, 'sounds')).slice(from)).toContain('P_OWW')
  await page.screenshot({ path: 'test-results/full-kit-crate/over-its-head.png' })
  await advance(page, 40 * FRAME_MS)
  await page.screenshot({ path: 'test-results/full-kit-crate/its-name.png' })
  // The bar says one line after the other: the weapon's first.
  await advance(page, 110 * FRAME_MS)
  await page.screenshot({ path: 'test-results/full-kit-crate/too-many-toys.png' })
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})

test('#814 R2: a crate a blast throws at a parked TANK blows up against it', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  const crate = crateOfRow()
  const tank = provingGroundObjects().find((one) => one.name === 'TANK')
  if (!tank) throw new Error('no TANK on the proving ground')
  const hull = { x: crate.x - 900, z: crate.z }
  const [stood] = (await crates(page)).filter((one) => Math.hypot(one.x - crate.x, one.z - crate.z) < 1)
  if (stood === undefined) throw new Error('the crate is not drawn')
  await holdClock(page)
  await page.evaluate(
    ({ id, hull, x, z }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      debug.parkHull(id, hull.x, hull.z, 0)
      const dummy = debug.squads()[1].pigs[0].id
      debug.standPig(dummy, x, z)
      debug.fell(dummy)
    },
    { id: tank.id, hull, x: crate.x + BESIDE, z: crate.z }
  )
  const flying = async (): Promise<boolean> => (await ask(page, 'wokenCrates')).some((one) => one.id === crate.id)
  await advanceUntil(page, 'the crate in the air', flying, 20_000)
  const look = world({ x: hull.x + 400, y: stood.y - 150, z: hull.z })
  const eye = { x: look.x, y: look.y + 500, z: look.z + 1500 }
  await advance(page, 2 * FRAME_MS)
  await picture(page, eye, look, 'full-kit-crate/at-the-tank.png')
  await advanceUntil(page, 'the crate off its flight', async () => !(await flying()))
  // exe: 0x46682F — nobody is aboard: it is gone, not lying by the hull.
  expect(await drawn(page, crate.id)).toBe(false)
  await advance(page, 3 * FRAME_MS)
  await picture(page, eye, look, 'full-kit-crate/burst-on-the-tank.png')
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
