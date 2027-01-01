// PHASE 002 (app) — WHAT A GUN'S ROUND LEAVES WHERE IT ENDS IS ON THE CANVAS (#1017): one
// pale-green ring for a rifle's, three for the 11 SNIPER RIFLE's, red, orange and yellow.
//
// Which round leaves which, where and after which end is unit/roundPuff.spec.ts's. Here two
// rounds are let go on the proving ground (`looseRound`), a rifle's into the ground and a
// sniper's into a dummy, and the canvas is read from under the rings, the one side a ring
// shows (exe: effects/ring.md § Only one side of it is drawn), and from over them.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { swapMap } from '../controller'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { openBattle } from '../load'
import { picture } from '../picture'
import { BEARINGS, Side, litFrom, ringOf } from '../ringLight'
import type { Rgb } from '../ringLight'
import { DUMMIES_AT } from '../../src/lib/game/provingGround'

type Page = import('@playwright/test').Page

const RIFLE = 7
const SNIPER_RIFLE = 11

/** Down at 22.5 degrees, of 4096 a turn. */
const DOWN = -0x100
const LEVEL = 0

/** How far over the ground a round is let go: a standing pig's middle. */
const BREAST = 160

/** Spots of the band that must be lit: nothing stands over the rifle's ring, and the
 * struck dummy, thrown from under the sniper's, can hide some of it. */
const ALL_ROUND = 60
const PAST_THE_DUMMY = 32

/** Every ring up, by its colour. */
const colours = (page: Page): Promise<Rgb[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.ringsAt().map((one) => one.colour)
  })

/** Let a round go at breast height over (x, z), along +z. */
const loose = (page: Page, skill: number, x: number, z: number, aim: number): Promise<boolean> =>
  page.evaluate(
    ({ skill, x, z, aim, breast }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      // The strip is flat: the acting pig's ground is every spot's.
      return pow.debug.looseRound(skill, { x, y: pow.debug.currentNodeY() - breast, z }, aim)
    },
    { skill, x, z, aim, breast: BREAST }
  )

const radiusOf = async (page: Page, colour: Rgb): Promise<number> => (await ringOf(page, colour))?.radius ?? 0

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("#1017: a rifle's round leaves its ring under the ground it hit, and a sniper's three past what it hit", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  const [dummy] = DUMMIES_AT
  await holdClock(page)
  expect(await colours(page), 'no ring before a shot').toEqual([])

  // exe: effects/rows.md § Row 17 — one ring, (16,22,15), growing 25 a frame.
  const green: Rgb = [16, 22, 15]
  expect(await loose(page, RIFLE, dummy.x - 700, -600, DOWN)).toBe(true)
  await advanceUntil(page, "the rifle's ring grown", async () => (await radiusOf(page, green)) >= 125)
  expect(await colours(page)).toEqual([green])
  expect(await litFrom(page, green, Side.Under), "the rifle's ring from below").toBeGreaterThanOrEqual(ALL_ROUND)
  expect(await litFrom(page, green, Side.Over), "the rifle's ring from above").toBe(0)
  await advanceUntil(page, "the rifle's ring gone", async () => (await colours(page)).length === 0)

  // exe: effects/rows.md § Row 18 — three, a red, an orange and a yellow, each growing 40
  // a frame, on frames 1, 3 and 4.
  const three: Rgb[] = [
    [16, 0, 0],
    [17, 8, 0],
    [21, 20, 6]
  ]
  const [, , yellow] = three
  expect(await loose(page, SNIPER_RIFLE, dummy.x, dummy.z - 600, LEVEL)).toBe(true)
  await advanceUntil(page, "the sniper's last ring grown", async () => (await radiusOf(page, yellow)) >= 240)
  expect(await colours(page)).toEqual(three)
  // From the ground beside it, as high as a low eye is: the rings open over it.
  const at = await page.evaluate((colour) => {
    const ring = window.pow?.debug?.ringsAt().find((one) => one.colour.every((c, i) => c === colour[i]))
    if (ring === undefined) throw new Error("the sniper's last ring is gone")
    return { x: ring.x, y: -ring.y, z: -ring.z }
  }, yellow)
  await picture(page, { x: at.x - 750, y: at.y - BREAST + 20, z: at.z + 450 }, { ...at, y: at.y + 60 }, 'sniper-puff.png')
  for (const colour of three) {
    const lit = await litFrom(page, colour, Side.Under)
    console.log(`the sniper's ring ${colour.join(',')}: ${lit} of ${BEARINGS} spots lit`)
    expect(lit, `the sniper's ring ${colour.join(',')} from below`).toBeGreaterThanOrEqual(PAST_THE_DUMMY)
    expect(await litFrom(page, colour, Side.Over), `…and from above`).toBe(0)
  }

  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
