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
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { beginTurn, hold, warp, weaponOut } from '../controller'
import { chargeAndFire } from '../gauge'
import { holdClock, letClockGo } from '../heldClock'
import { parsePog } from '../../src/lib/formats/pog'
import { GAUGE_STEP } from '../../src/lib/game/gauge'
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

interface Climb {
  /** Degrees of elevation the rocket sits ABOVE the lens's own axis, a reading a
   * drawn frame from the first one it exists on to the last. */
  above: number[]
  /** The first frame of it past `top`, as a data URL: a helper for `## Play`,
   * never judged. */
  picture: string | null
}

/** Watch the rocket's whole flight in the page, from before the press: when it
 * leaves is the pig's line's to say (exe: speech/line-handle.md § How long the
 * shot waits, 0x46DBD6). */
const watchClimb = (page: Page, top: number): Promise<Climb> =>
  page.evaluate((top) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const { debug } = pow
    const degreesAbove = (shot: { x: number; y: number; z: number }): number | null => {
      const eye = debug.camera()
      const look = debug.facing()
      const to = { x: shot.x - eye.x, y: -shot.y - eye.y, z: -shot.z - eye.z }
      const len = Math.hypot(to.x, to.y, to.z)
      if (len < 1) return null
      return ((Math.asin(to.y / len) - Math.asin(look.y)) * 180) / Math.PI
    }
    return new Promise<Climb>((resolve, reject) => {
      const above: number[] = []
      let picture: string | null = null
      let flown = false
      const deadline = performance.now() + 20_000
      const frame = (): void => {
        const [shot] = debug.grenades()
        if (shot !== undefined) {
          flown = true
          const one = degreesAbove(shot)
          if (one !== null) above.push(one)
          if (one !== null && one > top && picture === null) {
            const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
            if (canvas === null) return reject(new Error('no battle canvas'))
            picture = canvas.toDataURL('image/png')
          }
        } else if (flown) return resolve({ above, picture })
        if (performance.now() >= deadline) {
          return reject(new Error(flown ? 'the rocket never went off' : 'the rocket never left the tube'))
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
  }, top)

test('a rocket fired high climbs out of the top of the frame', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await warp(page, FIRST.x, FIRST.z - 2200, 0)
  await beginTurn(page)
  expect(await give(page, BAZOOKA)).toBe(true)
  await weaponOut(page)

  // Barrel UP — as far as the aim keys take it in a second and a half — and over
  // half a charge, 0x960, so the rocket climbs hard.
  await holdClock(page)
  await hold(page, 'aimUp', 1500)
  const climb = watchClimb(page, TOP)
  await chargeAndFire(page, 30 * GAUGE_STEP)
  await letClockGo(page)
  const { above: seen, picture } = await climb
  if (picture !== null) {
    writeFileSync(test.info().outputPath('rocket-out-of-frame.png'), Buffer.from(picture.split(',')[1], 'base64'))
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
