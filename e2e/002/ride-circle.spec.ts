// PHASE 002 (app) — the ride round a thrown weapon widens as the shot leaves the
// pig that fired it (camera mode 0x0D, weapons/fire/shot-camera-modes.md
// § Mode 0x0D, 0x4A3CCB..0x4A3D65).
//
// The rule itself is asserted frame by frame in `unit/rideCircle.spec.ts`. This
// is the battle's own camera on the battle's own rocket: that the ride is given
// the acting pig, whose distance is what widens it.

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { beginTurn, hold, warp, weaponOut } from '../controller'
import { chargeAndFire } from '../gauge'
import { holdClock, letClockGo } from '../heldClock'
import { parsePog } from '../../src/lib/formats/pog'
import { GAUGE_STEP } from '../../src/lib/game/gauge'
import { DUMMY_MODEL, targetsOf } from '../../src/lib/game/targets'
import { openBattle } from '../load'
import { linesOver } from '../sound'

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
const BAZOOKA = 29
const FIRST = targetsOf(CAMP.filter((object) => object.name.toUpperCase() === DUMMY_MODEL))[0]
/** Where the pig fires from, facing game +z. */
const PIG = { x: FIRST.x, z: FIRST.z - 2200 }

type Page = import('@playwright/test').Page

/** One drawn frame of the flight: how far the rocket is, on the flat, from the
 * pig and from the camera. */
interface Sample {
  pig: number
  camera: number
}

interface Flight {
  seen: Sample[]
  /** The flight's last frame, as a data URL: a helper for `## Play`, never
   * judged. */
  picture: string
}

/** Step the held clock through the rocket's whole flight. */
const watchFlight = (page: Page): Promise<Flight> =>
  page.evaluate(async (pig) => {
    const { pow, heldClock } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
    const { debug } = pow
    const seen: Sample[] = []
    let picture = ''
    const over = (): boolean => {
      const [shot] = debug.grenades()
      if (shot === undefined) return true
      const eye = debug.camera()
      seen.push({
        pig: Math.hypot(shot.x - pig.x, shot.z - pig.z),
        // The camera is three's: z the game's negated.
        camera: Math.hypot(shot.x - eye.x, shot.z + eye.z)
      })
      const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
      if (canvas === null) throw new Error('no battle canvas')
      picture = canvas.toDataURL('image/png')
      return false
    }
    await heldClock.until('the rocket out of the tube', () => debug.grenades().length > 0, 5_000)
    await heldClock.until('the rocket to go off', over, 15_000)
    return { seen, picture }
  }, PIG)

test('the camera falls back from a rocket as the rocket leaves the pig', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await warp(page, PIG.x, PIG.z, 0)
  await beginTurn(page)
  expect(
    await page.evaluate((s) => {
      if (!window.pow || !window.pow.give) throw new Error('no battle is up')
      return window.pow.give(s)
    }, BAZOOKA)
  ).toBe(true)
  await weaponOut(page)

  await holdClock(page)
  await hold(page, 'aimUp', 700)
  await chargeAndFire(page, 30 * GAUGE_STEP)
  await linesOver(page)
  const { seen, picture } = await watchFlight(page)
  await letClockGo(page)
  writeFileSync(test.info().outputPath('ride-circle.png'), Buffer.from(picture.split(',')[1], 'base64'))

  expect(seen.length, 'the sampler saw the rocket in the air').toBeGreaterThan(10)
  const [first] = seen
  const last = seen[seen.length - 1]
  console.log(
    `ride: the rocket ${first.pig.toFixed(0)} from the pig and ${first.camera.toFixed(0)} from the camera, ` +
      `then ${last.pig.toFixed(0)} and ${last.camera.toFixed(0)}`
  )
  // Far enough for two thirds of the pig's distance to be well past the distance
  // the ride began at.
  expect((last.pig * 2) / 3, 'the rocket did not go far enough').toBeGreaterThan(first.camera * 1.5)
  // exe: weapons/fire/shot-camera-modes.md, 0x4A3CD8, 0x4A3D65 — the camera's
  // circle has widened toward two thirds of the pig's distance. It closes on it a
  // third a frame, so it is held here only to be past where the ride began.
  expect(last.camera, 'the camera kept its distance from the rocket').toBeGreaterThan(first.camera * 1.5)
})
