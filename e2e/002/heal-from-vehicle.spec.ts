// PHASE 002 (app) — A MEDICINE BALL OUT OF A TANK: THE GUN IS LIFTED, AND THE PIG
// THROWING IT STAYS HIDDEN (#867).
//
// `[exe]` `weapons/heal-from-vehicle.md`: taking the ball up inside lifts the
// tank's gun to 45° (0x469228..0x469250) and the hidden pig throws it from the
// hull's middle; a pig in a mount is not drawn, its draw byte `[pig+0x30]` clear
// (objects/buildings.md). The numbers are pinned headless
// (unit/healFromVehicle.spec.ts); this is what the scene draws while the camera
// rides the ball. No player is offered 33 in a vehicle, so it is put in the pig's
// hand by the console.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { press, release, swapMap, tap, warp, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { boxOf } from '../../src/lib/game/obstacles'
import { provingGroundObjects } from '../../src/lib/game/provingGround'

type Page = import('@playwright/test').Page

const MEDICINE_BALL = 33
/** 45° in the exe's 4096ths. */
const LIFTED = 0x200

interface SeatDebug {
  shelter(): { inside: number | null; doorway: number | null; drawn: boolean }
  barrel(id: number): { tilt: number } | null
  grenades(): unknown[]
}

/** The seat, the gun as drawn and the balls in the air, read in one go. */
const look = (page: Page, tank: number) =>
  page.evaluate((id) => {
    const { debug } = (window as unknown as { pow: { debug: SeatDebug } }).pow
    const barrel = debug.barrel(id)
    if (barrel === null) throw new Error('the TANK has no barrel drawn')
    return { ...debug.shelter(), tilt: barrel.tilt, balls: debug.grenades().length }
  }, tank)

test.beforeEach(() => {
  test.skip(!existsSync(PHASE_ENV), 'run phase 000 first — it writes GAME_DIR to .env')
})

test('#867 R4: the ball thrown inside a TANK leaves the gun up and the pig unseen', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  const tank = provingGroundObjects().find((one) => one.name === 'TANK')
  if (tank === undefined) throw new Error('the proving ground places no TANK')

  // Round the TANK, facing it, to the first place its door scan takes the pig from.
  await holdClock(page)
  const box = boxOf(tank)
  for (const turn of [0, 1, 2, 3, 4, 5, 6, 7].map((eighth) => (eighth * Math.PI) / 4)) {
    await warp(page, box.x + Math.sin(turn) * 420, box.z + Math.cos(turn) * 420, turn + Math.PI)
    await advance(page, 200)
    if ((await look(page, tank.id)).doorway === tank.id) break
  }
  await tap(page, 'action')
  await advanceUntil(page, 'the pig in the TANK', async () => (await look(page, tank.id)).inside === tank.id)
  expect(await look(page, tank.id)).toMatchObject({ drawn: false, tilt: 0 })

  await page.evaluate((skill) => {
    if (!(window as unknown as { pow: { give(skill: number, amount: number): boolean } }).pow.give(skill, 2))
      throw new Error('the ball was not given')
  }, MEDICINE_BALL)
  await weaponOut(page)
  await advance(page, 100)
  // exe: 0x469228..0x469250.
  expect(await look(page, tank.id)).toMatchObject({ drawn: false, tilt: LIFTED })

  await press(page, 'fire')
  await advance(page, 1200)
  await release(page, 'fire')
  await advanceUntil(page, 'the ball away', async () => (await look(page, tank.id)).balls > 0)
  // The camera is on the ball from the next frame drawn.
  await advance(page, 100)
  // exe: a pig in a mount is not drawn, its throw with it.
  expect(await look(page, tank.id)).toMatchObject({ drawn: false, tilt: LIFTED, balls: 1 })
  expect(app.errors()).toEqual([])
})
