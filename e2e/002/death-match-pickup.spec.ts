// PHASE 002 (app) — A DEATH MATCH'S CRATE COMES BACK (#1653), on THE LAKE as it ships,
// begun from the menu: one of its crates is walked into, and from ten turns later on comes
// down again under a canopy over the spot it stood on.
//
// `[exe]` `objects/vehicle-touch.md` § Gone, or back in the score game (0x464680), the walk
// that lets it go 0x497353..0x497394. Every rule of it is unit/deathMatchPickups.spec.ts;
// this is what the player sees. Three pictures go to test-results/death-match-pickup/ for
// the reviewer; no assertion reads them.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, leaveBattle, test } from '../app'
import { beginTurn, cutTurnBeat, landed, warp } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { choose, startSkirmish } from '../menu'
import { withAndWithout, world } from '../recordLook'
import type { Spot } from '../recordLook'
import { parsePog } from '../../src/lib/formats/pog'
import { pickupModelOf } from '../../src/lib/game/pickupModel'
import { restingPlaceOf } from '../../src/lib/game/scenery'

/** CRATE1's half-height (`objects/pickup-height.md`). */
const HALF = 96
/** Five rounds of two sides, and the seven turns the roll adds at most (0x4646C9..0x4646FC). */
const SOONEST = 10
const LATEST = 17

interface Sight {
  drawn: boolean
  falling: number
  watching: boolean
}

const sight = (page: Page, id: number): Promise<Sight> =>
  page.evaluate((id) => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle is up')
    return { drawn: debug.propDrawn(id), falling: debug.script().falling, watching: debug.aftermath() }
  }, id)

/** Where the crate drawn over (x, z) is now, game space. */
const drawnAt = async (page: Page, { x, z }: { x: number; z: number }): Promise<Spot> => {
  const found = await page.evaluate(
    (at) => {
      const debug = window.pow?.debug
      if (!debug) throw new Error('no battle is up')
      return debug.props().at.find((one) => one.visible && Math.hypot(one.x - at.x, one.z - at.z) < 2) ?? null
    },
    { x, z }
  )
  if (found === null) throw new Error('the crate is not drawn')
  return { x: found.x, y: found.y, z: found.z }
}

/** Run this turn out on the held clock and stand at the top of the next. */
async function handOver(page: Page): Promise<void> {
  await page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle is up')
    debug.hurryTurn(0.01)
  })
  await cutTurnBeat(page, 9000)
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('#1653 R1, R2: a crate taken in a death match comes down again over its own spot, ten to seventeen turns later', async ({ app }) => {
  const { page } = app
  const records = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'LAKE.POG')))
  // The first of the two that stand there from the start.
  const crate = records.find((one) => pickupModelOf(one.name) !== null && one.fields[12] === 0)
  if (crate === undefined) throw new Error('THE LAKE has no crate from the start')
  const rest = restingPlaceOf(crate)

  await choose(page, 'MULTI-PLAYER')
  await startSkirmish(page, 'DEATH MATCH', 'THE LAKE')
  await landed(page)
  await beginTurn(page)
  await holdClock(page)
  expect((await sight(page, crate.id)).drawn).toBe(true)

  const from = await page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle is up')
    return { ...debug.currentPig(), heading: debug.currentHeading() }
  })
  await warp(page, crate.x, crate.z, 0)
  await advanceUntil(page, 'the crate taken', async () => !(await sight(page, crate.id)).drawn)
  await warp(page, from.x, from.z, from.heading)
  await advance(page, 200)
  await page.screenshot({ path: 'test-results/death-match-pickup/taken.png' })

  let turns = 0
  for (; !(await sight(page, crate.id)).drawn; turns++) {
    expect(turns, 'it is back by the last turn its count allows').toBeLessThan(LATEST)
    // Whatever this turn began with is down first: the map's own counted crates come too.
    await advanceUntil(page, 'the turn to play', async () => !(await sight(page, crate.id)).watching, 30_000)
    await beginTurn(page)
    await handOver(page)
    await advance(page, 200)
  }
  // exe: 0x4646C9..0x4646FC, 0x497353..0x49736B.
  expect(turns).toBeGreaterThanOrEqual(SOONEST)

  await advance(page, 800)
  const falling = await drawnAt(page, crate)
  expect(rest.y - falling.y, 'still high over its own spot').toBeGreaterThan(1000)
  // exe: 0x497376 — the camera on it, and it is there to be seen.
  expect((await sight(page, crate.id)).watching).toBe(true)
  const eye = await page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle is up')
    return debug.camera()
  })
  expect((await withAndWithout(page, eye, world(falling), crate.id, HALF)).changed).toBeGreaterThan(0)
  await advance(page, 40)
  await page.screenshot({ path: 'test-results/death-match-pickup/coming-down.png' })

  await advanceUntil(page, 'the crate down', async () => (await sight(page, crate.id)).falling === 0, 20_000)
  await page.screenshot({ path: 'test-results/death-match-pickup/down.png' })
  const down = await drawnAt(page, crate)
  expect(down.x).toBeCloseTo(rest.x, 3)
  expect(down.y).toBeCloseTo(rest.y, 3)
  expect(down.z).toBeCloseTo(rest.z, 3)
  await letClockGo(page)
  await leaveBattle(page)
  expect(app.errors()).toEqual([])
})
