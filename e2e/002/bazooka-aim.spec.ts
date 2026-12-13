// PHASE 002 (app) — a rocket fired high climbs OUT of the top of the frame.
//
// The exe's flight camera, mode 0x0D, never looks at the flight: it looks at
// an aim point of its own that moves a sixth a frame toward a height a third
// of the way up from the ground under the flight, and nothing bounds that
// point vertically (weapons/fire/shot-camera-modes.md § …and the AIM POINT,
// 0x4a3b69..0x4a3c17, 0x4a3ed1; § Mode 0x0D). So a rocket at 500 a frame,
// fired steep, rises past the top edge while the lens is still pitched down
// after it. No remake rule holds it inside the middle of the frame.
//
// A paint check, the way `grenade-aim.spec.ts` is: `pow.debug.facing()` is
// where the lens actually points. The rule itself is asserted frame by frame
// in `unit/flightAim.spec.ts`.

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { beginTurn, hold, press, release, warp } from '../controller'
import { parsePog } from '../../src/lib/formats/pog'
import { DUMMY_MODEL, targetsOf } from '../../src/lib/game/targets'
import { openBattle } from '../load'

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
const BAZOOKA = 29
const DUMMIES = CAMP.filter((object) => object.name.toUpperCase() === DUMMY_MODEL)
const FIRST = targetsOf(DUMMIES)[0]

/** The top edge of the frame, as degrees above the lens's axis at the middle
 * of the screen: the view is 53.13° tall, its half-height over the focal a
 * half (exe: library/projection.md, dll 0x10006709), so tan⁻¹(½) ≈ 26.6°. */
const TOP = (Math.atan(0.5) * 180) / Math.PI

type Page = import('@playwright/test').Page

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate(
    (s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s),
    skill
  )

/** Degrees of elevation the rocket sits ABOVE the lens's own axis. */
const above = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow: Record<string, never> }).pow as unknown as {
      debug: {
        grenades(): { x: number; y: number; z: number }[]
        camera(): { x: number; y: number; z: number }
        facing(): { x: number; y: number; z: number }
      }
    }
    const shot = pow.debug.grenades()[0]
    if (!shot) return null
    const eye = pow.debug.camera()
    const look = pow.debug.facing()
    const to = { x: shot.x - eye.x, y: -shot.y - eye.y, z: -shot.z - eye.z }
    const len = Math.hypot(to.x, to.y, to.z)
    if (len < 1) return null
    return ((Math.asin(to.y / len) - Math.asin(look.y)) * 180) / Math.PI
  })

test('a rocket fired high climbs out of the top of the frame', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await warp(page, FIRST.x, FIRST.z - 2200, 0)
  await beginTurn(page)
  expect(await give(page, BAZOOKA)).toBe(true)
  await page.waitForTimeout(900) // the getting-it-out clip

  // Barrel UP — as far as the aim keys take it in a second and a half — and a
  // full charge, so the rocket climbs as hard as a rocket can.
  await hold(page, 'aimUp', 1500)
  await press(page, 'fire')
  await page.waitForTimeout(1200)
  await release(page, 'fire')

  const seen: number[] = []
  let pictured = false
  const until = Date.now() + 4000
  while (Date.now() < until) {
    const one = await above(page)
    if (one !== null) seen.push(one)
    else if (seen.length > 0) break
    if (one !== null && one > TOP && !pictured) {
      // A helper for `## Play`, never judged: the frame with the rocket gone.
      pictured = true
      await page.screenshot({ path: test.info().outputPath('rocket-out-of-frame.png') })
    }
    await page.waitForTimeout(16)
  }

  expect(seen.length, 'the sampler actually saw the rocket in the air').toBeGreaterThan(10)
  const highest = Math.max(...seen)
  console.log(
    `rocket against the axis: up to ${highest.toFixed(1)}° over ${seen.length} samples (top edge ${TOP.toFixed(1)}°)`
  )
  // exe: weapons/fire/shot-camera-modes.md § Mode 0x0D — the aim point has no
  // vertical bound, so the rocket passes the top edge of the frame.
  expect(highest, `rose only to ${highest.toFixed(1)}° above the axis`).toBeGreaterThan(TOP)
  expect(app.errors()).toEqual([])
})
