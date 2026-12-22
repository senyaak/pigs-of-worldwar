// PHASE 002 (app) — the thrown weapon's camera does NOT look AT the grenade.
//
// Play, 2026-09-01: "вроде у нас щас 1 граната в центре экрана — а в оригинале
// по другому." It was: `pursue` pointed the lens straight at the flight every
// frame, so the grenade sat dead centre for the whole arc.
//
// The exe does not. Mode 0x0D keeps an AIM POINT of its own at
// `[cam+0x64..0x68]` and hands THAT to the camera (0x4a3ed1 → 0x4A0B50); every
// frame it springs a third of the way toward the flight on the flat and a
// SIXTH of the way toward a height that is itself only a third up from the
// ground beneath it (three/chase.ts, `AIM_CHASE`). So a lob climbs out of the
// middle of the frame while the camera pans up behind it.
//
// **This is a paint check and not a state read**: `pow.debug.facing()` is the
// direction the camera is actually pointed, which is the thing that changed.

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { beginTurn, warp, weaponOut } from '../controller'
import { chargeAndFire } from '../gauge'
import { parsePog } from '../../src/lib/formats/pog'
import { GAUGE_STEP } from '../../src/lib/game/gauge'
import { DUMMY_MODEL, targetsOf } from '../../src/lib/game/targets'
import { openBattle } from '../load'

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
const GRENADE = 19
const DUMMIES = CAMP.filter((object) => object.name.toUpperCase() === DUMMY_MODEL)
const FIRST = targetsOf(DUMMIES)[0]

type Page = import('@playwright/test').Page

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate(
    (s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s),
    skill
  )

interface Sample {
  /** Degrees between where the lens points and where the grenade is. */
  off: number
  /** How far the grenade is ABOVE the aim, in degrees of elevation — positive
   * while it is climbing out of the frame. */
  above: number
}

/**
 * The whole flight, a reading a frame from the first one the grenade exists on
 * to the last: the angle between the camera's own facing and the direction from
 * the camera to the grenade.
 *
 * Taken in the page and armed before the release, because WHEN it leaves the
 * hand is the pig's to say and not the clock's: the throw waits for the line
 * the press started to be over (exe: speech/line-handle.md § How long the shot
 * waits, 0x46DBD6 — 0.33 s to 5.83 s of it).
 *
 * The engine's list is GAME space (Y-down, z as the engine keeps it) and the
 * camera is three space, so the direction is built the way `three/battle.ts`
 * places everything else — x through, y and z negated.
 */
const watchFlight = (page: Page): Promise<Sample[]> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow: Record<string, never> }).pow as unknown as {
      debug: {
        grenades(): { x: number; y: number; z: number }[]
        camera(): { x: number; y: number; z: number }
        facing(): { x: number; y: number; z: number }
      }
    }
    const read = (shot: { x: number; y: number; z: number }): Sample | null => {
      const eye = pow.debug.camera()
      const look = pow.debug.facing()
      const to = { x: shot.x - eye.x, y: -shot.y - eye.y, z: -shot.z - eye.z }
      const len = Math.hypot(to.x, to.y, to.z)
      if (len < 1) return null
      const unit = { x: to.x / len, y: to.y / len, z: to.z / len }
      const dot = Math.min(1, Math.max(-1, unit.x * look.x + unit.y * look.y + unit.z * look.z))
      const degrees = (radians: number): number => (radians * 180) / Math.PI
      return {
        off: degrees(Math.acos(dot)),
        // Elevation of each direction, so "above" is a signed answer rather than
        // a magnitude: the grenade is higher in frame than the lens is aimed.
        above: degrees(Math.asin(unit.y) - Math.asin(look.y))
      }
    }
    return new Promise<Sample[]>((resolve, reject) => {
      const seen: Sample[] = []
      let flown = false
      const deadline = performance.now() + 20_000
      const frame = (): void => {
        const live = pow.debug.grenades()
        if (live.length > 0) {
          flown = true
          const one = read(live[0])
          if (one !== null) seen.push(one)
        } else if (flown) {
          resolve(seen)
          return
        }
        if (performance.now() >= deadline) {
          reject(new Error(flown ? 'the grenade never went off' : 'the grenade never left the hand'))
          return
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
  })

test('a thrown grenade rides ABOVE the middle of the frame, not in it', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await warp(page, FIRST.x, FIRST.z - 900, 0)
  await beginTurn(page)
  expect(await give(page, GRENADE)).toBe(true)
  await weaponOut(page)

  // Not quite half a charge, 0x730: the arc is high enough for the lag to show.
  const flight = watchFlight(page)
  await chargeAndFire(page, 23 * GAUGE_STEP)
  const seen = await flight

  expect(seen.length, 'the sampler actually saw a grenade in the air').toBeGreaterThan(20)
  const worst = Math.max(...seen.map((one) => one.off))
  const highest = Math.max(...seen.map((one) => one.above))
  console.log(
    `grenade aim: off by up to ${worst.toFixed(1)}°, and up to ${highest.toFixed(1)}° above the aim`
  )
  // Pinned as a FLOOR rather than a figure: the exact lag is the arc's, and the
  // arc is a throw. What must never come back is zero — the lens locked on the
  // flight, which is what this replaced.
  expect(worst, `off by ${worst.toFixed(1)}°`).toBeGreaterThan(3)
  // …and the sign is the half that says it is the exe's rule and not a wobble:
  // the vertical lags hardest (a sixth a frame against a third, toward a target
  // only a third of the way up), so the grenade is ABOVE where the lens points.
  expect(highest, `${highest.toFixed(1)}° above`).toBeGreaterThan(2)
})
