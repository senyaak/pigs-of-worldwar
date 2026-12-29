// PHASE 002 (app) — THE PISTOL AT A PIG THAT TOUCHES THE SHOOTER: the flash is at the
// barrel's end, and the round is out on the pig's far side with the pig unhurt (#1583).
//
// exe: weapons/fire/muzzle-in-box.md. Which gun hits is e2e/000/muzzle-in-box.spec.ts and
// unit/muzzleInBox.spec.ts; this is the same press made with the keys, and its picture.

import { expect, test } from '../app'
import { beginTurn, press, release, warp, weaponOut } from '../controller'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { openBattle } from '../load'
import { picture } from '../picture'
import { PIG_AT, PROVING_GROUND } from '../../src/lib/game/provingGround'

const PISTOL = 6
/** Well behind the row of crates (docs/facts/proving-ground.md): nothing near, facing +z. */
const OPEN = { x: PIG_AT.x - 3000, z: PIG_AT.z }
/** Two pigs' halves: the boxes touch with the middles this far apart. */
const TOUCHING = 160

type Page = import('@playwright/test').Page

const healthOf = (page: Page, name: string): Promise<number> =>
  page.evaluate((name) => window.pow!.debug!.health().find((one) => one.name === name)!.health, name)

const flying = (page: Page): Promise<number> => page.evaluate(() => window.pow!.debug!.shots())

test('#1583 WHEN the pistol is fired at a touching pig THEN it flashes at the barrel and the pig is unhurt', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await beginTurn(page)
  await warp(page, OPEN.x, OPEN.z, 0)
  const target = await page.evaluate(
    ({ x, z }) => {
      const { debug } = window.pow!
      const [one] = debug!.squads()[1].pigs
      debug!.standPig(one.id, x, z)
      return one.name
    },
    { x: OPEN.x, z: OPEN.z + TOUCHING }
  )
  await page.evaluate((skill) => void window.pow!.give!(skill), PISTOL)
  await weaponOut(page)
  const before = await healthOf(page, target)
  await holdClock(page)
  await press(page, 'fire')
  await release(page, 'fire')
  await advanceUntil(page, 'the round is in the air', async () => (await flying(page)) > 0)
  const ground = await page.evaluate(() => window.pow!.debug!.currentNodeY())
  // The scene's space is the game's with y and z negated.
  const at = { x: OPEN.x, y: 100 - ground, z: -(OPEN.z + 100) }
  await picture(page, { x: at.x - 900, y: at.y + 100, z: at.z }, at, 'muzzle-in-box.png')
  await advanceUntil(page, 'the round is down', async () => (await flying(page)) === 0, 10_000)
  expect(await healthOf(page, target)).toBe(before)
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
