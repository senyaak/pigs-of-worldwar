// PHASE 002 (app) — A BLAST THROWS A CRATE, in the app: up into the air, and down
// to lie in its new place (#1075); and the four a land death spills, every second one
// crosswise.
//
// `[exe]` `weapons/fire/phantom-sweep.md` (the disasm repo): a blast wakes every
// pickup with no canopy that it reaches and throws it (0x40A2C8, 0x40A309,
// 0x40A500); the first touch of the ground stops it dead (0x466407, 0x46640E). The
// numbers are pinned headless (unit/sweptPickups.spec.ts, unit/thrownCrate.spec.ts);
// this is what the player sees.
//
// ...and one thrown past the map's line on the z+ side comes in from the opposite edge
// (#813, `objects/pickup-bounds.md`).
//
// The blast is a corpse's own, id 0x56 over 0x400 (0x4688AD): a dummy of the proving
// ground is stood beside a crate far down the row and felled. A PAINT check
// (docs/testing.md): on the held clock, the same frame drawn with the crate and
// without it differs where the engine has it, in the air and at rest, and does not
// where it stood. A picture of each look is written to test-results/ for the
// reviewer to open; no assertion reads it.

import { existsSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { warp } from '../controller'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture, withAndWithout, world } from '../recordLook'
import type { Spot } from '../recordLook'
import { loadMapObjects } from '../../src/main/assets'
import { pickupsOf } from '../../src/lib/game/pickups'
import { crateAt, PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

interface Woken extends Spot {
  id: number
  sinking: number
}

interface Debug {
  squads(): { pigs: { id: number }[] }[]
  standPig(id: number, x: number, z: number): void
  fell(id: number): void
  propDrawn(id: number): boolean
  wokenCrates(): Woken[]
  props(): { at: { name: string; x: number; y: number; z: number; visible: boolean }[] }
}

/** CRATE1's half-height (`objects/pickup-height.md`). */
const HALF = 96
/** The crate of the row looked at: six thousand from the acting pig, out of the
 * blast's reach. */
const ROW = 12
/** The dummy this far to the crate's side, between it and its signpost and clear of
 * both boxes: the crate flies away from the sign, over open ground. The blast throws
 * it up at some 90 a frame there (exe: 0xCB2 over 0x400 and the mass 60, 0x40A500),
 * which gravity's 10 turns some 370 up. */
const BESIDE = 230

const woken = (page: Page, id: number): Promise<Woken | null> =>
  page.evaluate(
    (id) =>
      (window as unknown as { pow: { debug: Debug } }).pow.debug.wokenCrates().find((one) => one.id === id) ?? null,
    id
  )

/** The drawn CRATE1 standing at (x, z), game space, or null. */
const drawnAt = (page: Page, at: { x: number; z: number }): Promise<Spot | null> =>
  page.evaluate((at) => {
    const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
    const found = debug
      .props()
      .at.find((one) => one.name === 'CRATE1' && one.visible && Math.hypot(one.x - at.x, one.z - at.z) < 1)
    return found ? { x: found.x, y: found.y, z: found.z } : null
  }, at)

/** The drawn CRATE1 nearest (x, z), game space. */
const drawnNear = (page: Page, at: { x: number; z: number }): Promise<Spot> =>
  page.evaluate(
    ({ x, z }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const near = debug.props().at.filter((one) => one.name === 'CRATE1' && one.visible)
      const [first] = near.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
      return { x: first.x, y: first.y, z: first.z }
    },
    { x: at.x, z: at.z }
  )

/** Every crate awake, in the order they were made. */
const everyWoken = async (page: Page): Promise<Woken[]> => {
  const all = await page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.wokenCrates())
  return all.sort((a, b) => a.id - b.id)
}

/** Open flat ground behind the acting pig's mark, three thousand from the row. */
const CLEAR = { x: -4096, z: 0 }
/** Four skills no kit of the proving pig's holds, in the order the exe spills them:
 * rising (`damage/remains.md`). */
const TAKEN = [9, 20, SKILL.BAZOOKA, SKILL.TNT]
/** Between CRATE1's half along its own x, 96, and along its own z, 128
 * (`objects/pickup-box.md`, 0x4643AF). */
const PAST_THE_SHORT = 112

/** Whether crate `id` at rest at `at`, game space, is drawn this far off its middle,
 * at the height of its top, seen from over it. */
const coversOff = async (page: Page, at: Spot, id: number, off: { x: number; z: number }): Promise<boolean> => {
  const middle = world(at)
  const eye = { x: middle.x, y: middle.y + 900, z: middle.z + 60 }
  const spot = { x: middle.x + off.x, y: middle.y + HALF, z: middle.z + off.z }
  const seen = await withAndWithout(page, eye, spot, id, 1)
  return seen.changed > seen.spots / 2
}

/** A look at `at`, world space, from the acting pig's side of the row. */
const eyeOn = (at: Spot): Spot => ({ x: at.x - 1200, y: at.y + 500, z: at.z })

/** How much of the frame round `at`, game space, is the crate's. */
const share = async (page: Page, at: Spot, id: number): Promise<number> => {
  const middle = world(at)
  const seen = await withAndWithout(page, eyeOn(middle), middle, id, HALF)
  return seen.changed / seen.spots
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("#1075 R1: a corpse's blast throws the crate beside it, and it lies where it comes down", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  const place = crateAt(ROW)
  const crate = pickupsOf(provingGroundObjects()).find((one) => one.x === place.x && one.z === place.z)
  if (!crate) throw new Error('no crate where the row puts one')
  const stood = await drawnAt(page, place)
  if (stood === null) throw new Error('the crate is not drawn before the blast')

  await holdClock(page)
  await page.evaluate(
    ({ x, z }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const dummy = debug.squads()[1].pigs[0].id
      debug.standPig(dummy, x, z)
      debug.fell(dummy)
    },
    { x: place.x + BESIDE, z: place.z }
  )

  // exe: 0x40A309 — asleep until the blast wakes it; 0x40A500 — up, and away from the
  // blast along x. Looked at once it is its own height clear of where it stood.
  let air: Woken | null = null
  await advanceUntil(
    page,
    'the crate in the air',
    async () => {
      air = (await woken(page, crate.id)) ?? air
      return air !== null && air.y < stood.y - 3 * HALF
    },
    20_000
  )
  if (air === null) throw new Error('the crate was never woken')
  const flying: Woken = air
  expect(flying.x).toBeLessThan(stood.x)
  expect(await share(page, flying, crate.id), 'the flying crate, drawn where the engine has it').toBeGreaterThan(1 / 8)
  expect(await share(page, stood, crate.id), 'no crate drawn where it stood').toBe(0)
  await picture(page, eyeOn(world(flying)), world(flying), 'thrown-crate/flying.png')

  // exe: 0x466407, 0x46640E — it stops where it first touches the ground, and stays.
  let last = flying
  await advanceUntil(page, 'the crate down', async () => {
    const now = await woken(page, crate.id)
    if (now !== null) last = now
    return now === null
  })
  // Its last step is not in `last`: no more than a step of its speed away.
  const rest = await drawnNear(page, last)
  expect(Math.hypot(rest.x - last.x, rest.z - last.z)).toBeLessThan(100)
  expect(rest.x, 'thrown clear of where it stood').toBeLessThan(stood.x - 4 * HALF)
  // The ground is flat here: down on it, its own height over it but the 1 to 2 the
  // box test leaves it sunk (0x40E875).
  expect(Math.abs(rest.y - stood.y)).toBeLessThanOrEqual(2)
  expect(await share(page, rest, crate.id), 'the crate at rest, drawn where it lies').toBeGreaterThan(1 / 8)
  expect(await share(page, stood, crate.id), 'still none where it stood').toBe(0)
  await picture(page, eyeOn(world(rest)), world(rest), 'thrown-crate/at-rest.png')

  await letClockGo(page)
  expect(app.errors()).toEqual([])
})

test('#1075 R4: the four crates a land death spills are thrown out, and lie turned a quarter round from one another', async ({
  app
}) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await holdClock(page)
  for (const skill of TAKEN) {
    const crate = pickupsOf(provingGroundObjects()).find((one) => one.skill === skill)
    if (!crate) throw new Error(`no crate of ${skill} on the proving ground`)
    await warp(page, crate.x, crate.z, 0)
    await advanceUntil(page, `the crate of ${skill} taken`, () =>
      page.evaluate((id) => !(window as unknown as { pow: { debug: Debug } }).pow.debug.propDrawn(id), crate.id)
    )
  }
  await warp(page, CLEAR.x, CLEAR.z, 0)
  await page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
    debug.fell(debug.squads()[0].pigs[0].id)
  })

  let air: Woken[] = []
  await advanceUntil(
    page,
    'the four crates in the air',
    async () => {
      air = await everyWoken(page)
      return air.length === TAKEN.length && air.every((one) => one.y < -5 * HALF)
    },
    20_000
  )
  const over = { x: CLEAR.x, y: air[0].y / 2, z: CLEAR.z }
  await picture(page, { ...world(over), y: 1900, z: 1100 }, world(over), 'thrown-crate/spill-flying.png')

  const last = new Map(air.map((one) => [one.id, one]))
  await advanceUntil(page, 'the four crates down', async () => {
    const now = await everyWoken(page)
    for (const one of now) last.set(one.id, one)
    return now.length === 0
  })
  await picture(page, { x: CLEAR.x, y: 3600, z: 2000 }, { x: CLEAR.x, y: 0, z: 0 }, 'thrown-crate/spill-at-rest.png')
  for (const [made, { id, x, z }] of [...last.values()].entries()) {
    const rest = await drawnNear(page, { x, z })
    // exe: 0x4684DA (damage/remains.md) - turned by its bearing, 0, a quarter, a half
    // and three quarters: the second and the fourth lie with their length along x.
    const crosswise = made % 2 === 1
    expect(await coversOff(page, rest, id, { x: PAST_THE_SHORT, z: 0 }), `crate ${made} reaches along x`).toBe(crosswise)
    expect(await coversOff(page, rest, id, { x: 0, z: -PAST_THE_SHORT }), `crate ${made} reaches along z`).toBe(!crosswise)
  }

  await letClockGo(page)
  expect(app.errors()).toEqual([])
})

/** ROAD's CRATE2, 256 short of the map's line on the z+ side, open ground round it and
 * across the map from it. */
const BY_THE_LINE = { map: 'ROAD', x: -8000, z: 12032 }
/** exe: 0x4651A9, the line an awake pickup's own update tests. */
const MAP_LINE = 0x3000

test('#813 R3: a crate thrown past z +12288 is drawn flying in from the opposite edge', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const { objects } = await loadMapObjects(path.join(GAME_DIR, 'Maps', `${BY_THE_LINE.map}.POG`))
  const crate = pickupsOf(objects).find((one) => one.x === BY_THE_LINE.x && one.z === BY_THE_LINE.z)
  if (!crate) throw new Error('no crate by the line')
  await openBattle(page, BY_THE_LINE.map)
  await holdClock(page)
  await page.evaluate(
    ({ x, z }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const dummy = debug.squads()[1].pigs[0].id
      debug.standPig(dummy, x, z)
      debug.fell(dummy)
    },
    { x: crate.x, z: crate.z - BESIDE }
  )

  const flight: Woken[] = []
  await advanceUntil(
    page,
    'the crate over the line',
    async () => {
      const now = await woken(page, crate.id)
      if (now !== null) flight.push(now)
      return now !== null && now.z < 0
    },
    20_000
  )
  const [before, over] = flight.slice(-2)
  // exe: 0x4651B3..0x4651BF - at the negative bound, its x and its way as they were, a
  // defect of the exe (docs/facts/exe-fixes.md).
  expect(before.z, 'it left by the z+ line').toBeGreaterThan(MAP_LINE - 200)
  expect(before.z).toBeLessThanOrEqual(MAP_LINE)
  expect(over.z).toBeLessThan(-MAP_LINE + 200)
  expect(Math.abs(over.x - before.x)).toBeLessThan(50)
  expect(await share(page, over, crate.id), 'the crate, drawn at the far edge').toBeGreaterThan(1 / 8)
  expect(await share(page, before, crate.id), 'none where it left').toBe(0)
  await picture(page, eyeOn(world(before)), world(before), 'thrown-crate/line-left.png')
  await picture(page, eyeOn(world(over)), world(over), 'thrown-crate/line-far-edge.png')

  let last = over
  await advanceUntil(page, 'the crate down', async () => {
    const now = await woken(page, crate.id)
    if (now !== null) last = now
    return now === null
  })
  expect(last.z, 'it went on the way it was going').toBeGreaterThan(over.z)
  await picture(page, eyeOn(world(last)), world(last), 'thrown-crate/line-at-rest.png')

  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
