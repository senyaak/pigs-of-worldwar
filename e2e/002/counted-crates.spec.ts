// PHASE 002 (app) — A CRATE WITH A NUMBER COMES DOWN ON ITS HANDOVER (#1666), on
// EYRIE as it ships: four crates, for handovers 2, 4, 6 and 8 (`objects/pickup-turn.py`
// in the disasm repo prints them).
//
// `[exe]` `objects/pickup-turn.md`: held out of sight 0x46450D..0x464559, let go
// 0x497353..0x497394 with the camera on it (0x497376). Who waits for what, and every
// other rule of it, is unit/countedCrates.spec.ts; this is what the player sees. Two
// pictures go to test-results/counted-crates/ for the reviewer; no assertion reads them.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, cutTurnBeat } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { withAndWithout, world } from '../recordLook'
import type { Spot } from '../recordLook'
import { parsePog } from '../../src/lib/formats/pog'
import { pickupModelOf } from '../../src/lib/game/pickupModel'
import { restingPlaceOf } from '../../src/lib/game/scenery'

const MAP = 'EYRIE'
/** CRATE1's half-height (`objects/pickup-height.md`). */
const HALF = 96
/** How near a mark of the map's is to be a record's own. */
const NEAR = 2

interface Sight {
  drawn: number[]
  marked: number[]
  falling: number
  /** The game is looking at something of its own. */
  watching: boolean
}

/** What the player has of these records: the art, the map's marks, the canopies. */
const sight = (page: Page, crates: readonly { id: number; x: number; z: number }[]): Promise<Sight> =>
  page.evaluate(
    ({ crates, near }) => {
      const debug = window.pow?.debug
      if (!debug) throw new Error('no battle is up')
      const { blips } = debug.map()
      return {
        drawn: crates.filter(({ id }) => debug.propDrawn(id)).map(({ id }) => id),
        marked: crates.filter(({ x, z }) => blips.some((at) => Math.hypot(at.x - x, at.z - z) < near)).map(({ id }) => id),
        falling: debug.script().falling,
        watching: debug.aftermath()
      }
    },
    { crates, near: NEAR }
  )

/** Where record `at` is drawn now, game space. */
const drawnAt = async (page: Page, at: { x: number; z: number }): Promise<Spot> => {
  const found = await page.evaluate(
    ({ at, near }) => {
      const debug = window.pow?.debug
      if (!debug) throw new Error('no battle is up')
      return debug.props().at.find((one) => one.visible && Math.hypot(one.x - at.x, one.z - at.z) < near) ?? null
    },
    { at, near: NEAR }
  )
  if (found === null) throw new Error('the crate is not drawn')
  return { x: found.x, y: found.y, z: found.z }
}

/** How far off the middle of the picture `at` is, degrees. */
const offCentre = (page: Page, at: Spot): Promise<number> =>
  page.evaluate((at) => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle is up')
    const eye = debug.camera()
    const facing = debug.facing()
    const to = { x: at.x - eye.x, y: at.y - eye.y, z: at.z - eye.z }
    const along = (to.x * facing.x + to.y * facing.y + to.z * facing.z) / Math.hypot(to.x, to.y, to.z)
    return (Math.acos(Math.min(1, along)) * 180) / Math.PI
  }, world(at))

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

test('#1666 R1, R2: EYRIE opens with none of its four crates, and the first comes down as the third turn starts', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  const records = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', `${MAP}.POG`)))
  const crates = records
    .filter((one) => pickupModelOf(one.name) !== null && one.fields[12] !== 0)
    .map((one) => ({ id: one.id, x: one.x, z: one.z, handover: one.fields[12], rest: restingPlaceOf(one) }))
  expect(crates.map(({ handover }) => handover)).toEqual([2, 4, 6, 8])
  const [first] = crates

  await openBattle(page, MAP)
  await holdClock(page)
  expect(await sight(page, crates)).toMatchObject({ drawn: [], marked: [], falling: 0 })
  await page.screenshot({ path: 'test-results/counted-crates/opening.png' })

  // Handover 1: still none.
  await handOver(page)
  await beginTurn(page)
  await advance(page, 200)
  expect(await sight(page, crates)).toMatchObject({ drawn: [], marked: [], falling: 0 })

  // exe: 0x497353..0x497394 — handover 2, the third turn: the first of the four.
  await handOver(page)
  await advanceUntil(page, 'the first crate let go', async () => (await sight(page, crates)).falling === 1, 10_000)
  await advance(page, 1000)
  expect(await sight(page, crates)).toEqual({ drawn: [first.id], marked: [first.id], falling: 1, watching: true })
  const falling = await drawnAt(page, first)
  expect(first.rest.y - falling.y, 'still high over its own spot').toBeGreaterThan(1000)
  // exe: 0x497376 — the camera on it, and it is there to be seen.
  expect(await offCentre(page, falling)).toBeLessThan(15)
  const eye = await page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle is up')
    return debug.camera()
  })
  expect((await withAndWithout(page, eye, world(falling), first.id, HALF)).changed).toBeGreaterThan(0)
  await advance(page, 40)
  await page.screenshot({ path: 'test-results/counted-crates/coming-down.png' })

  // …the turn waits until it lies, then the pig has the camera back.
  await advanceUntil(page, 'the crate down', async () => (await sight(page, crates)).falling === 0, 20_000)
  await advanceUntil(page, 'the turn past its wait', async () => !(await sight(page, crates)).watching, 5_000)
  const down = await drawnAt(page, first)
  expect(Math.abs(down.y - first.rest.y), 'on its own spot').toBeLessThan(HALF)
  expect((await sight(page, crates)).drawn).toEqual([first.id])
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
