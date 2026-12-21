// PHASE 002 (app) — A BODY A BLOW THROWS DOES NOT TAKE THE CAMERA.
//
// The remake used to hand the camera to a thrown pig and turn it after the
// body until it settled — a `[play]` watch with no exe behind it (#720). The
// exe's camera code has no such move: a thrown pig is taken only by the follow
// camera, mode 2, where something raises it (`objects/airship-camera.md`
// § Mode 2 with a marker for its subject, 0x4A0250; the callers in
// `turns/crate-turn-camera.md` § What camera mode 2 holds as its subject). A
// throw that raises no mode leaves the camera on the acting pig, in mode 4.
//
// The throw is the debug fling (three/battle/debugSurface.ts `flingOther`): a
// grenade's full knock on a pig other than the acting one, with no blast, so
// nothing raises any camera mode. What is read is where the LIVE camera
// points, every animation frame of the flight, against where it pointed
// before.

import { expect, test } from '../app'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

interface Vector {
  x: number
  y: number
  z: number
}

interface FlingCameraDebug {
  flingOther(): { pig: number; x: number; z: number } | null
  nodeAt(id: number): Vector | null
  camera(): Vector
  facing(): Vector
}

/** Sample, every animation frame for `ms`, how far the camera's facing turned
 * from `from` (radians, the most it reached) and how far the thrown pig's
 * DRAWN node travelled from where it was thrown. */
const watchFlight = (
  page: Page,
  thrown: { pig: number; x: number; z: number },
  from: Vector,
  ms: number
): Promise<{ turned: number; travel: number; moved: number }> =>
  page.evaluate(
    ({ thrown, from, ms }) => {
      const pow = (window as unknown as { pow?: { debug?: FlingCameraDebug } }).pow
      if (!pow?.debug) throw new Error('no battle scene is up')
      const debug = pow.debug
      const stood = debug.camera()
      return new Promise<{ turned: number; travel: number; moved: number }>((resolve) => {
        let turned = 0
        let travel = 0
        let moved = 0
        const start = performance.now()
        const sample = (): void => {
          const facing = debug.facing()
          const dot = facing.x * from.x + facing.y * from.y + facing.z * from.z
          turned = Math.max(turned, Math.acos(Math.min(1, Math.max(-1, dot))))
          const node = debug.nodeAt(thrown.pig)
          if (node !== null) travel = Math.max(travel, Math.hypot(node.x - thrown.x, node.z - thrown.z))
          const at = debug.camera()
          moved = Math.max(moved, Math.hypot(at.x - stood.x, at.y - stood.y, at.z - stood.z))
          if (performance.now() - start < ms) requestAnimationFrame(sample)
          else resolve({ turned, travel, moved })
        }
        requestAnimationFrame(sample)
      })
    },
    { thrown, from, ms }
  )

/** The camera's facing once it has stopped easing into the opening view. */
const settledFacing = async (page: Page): Promise<Vector> => {
  const read = (): Promise<{ at: Vector; facing: Vector }> =>
    page.evaluate(() => {
      const pow = (window as unknown as { pow?: { debug?: FlingCameraDebug } }).pow
      if (!pow?.debug) throw new Error('no battle scene is up')
      return { at: pow.debug.camera(), facing: pow.debug.facing() }
    })
  let last = await read()
  await expect
    .poll(
      async () => {
        const now = await read()
        const drift = Math.hypot(now.at.x - last.at.x, now.at.y - last.at.y, now.at.z - last.at.z)
        last = now
        return drift
      },
      { message: 'the opening camera never came to rest', intervals: [250] }
    )
    .toBeLessThan(0.5)
  return last.facing
}

test('R1: a pig thrown by a blow does not take the camera off the acting pig', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  // LIBERATE fields two full sides, so there is somebody to throw.
  await openBattle(page, 'LIBERATE')
  const from = await settledFacing(page)

  const thrown = await page.evaluate(() => {
    const pow = (window as unknown as { pow?: { debug?: FlingCameraDebug } }).pow
    if (!pow?.debug) throw new Error('no battle scene is up')
    return pow.debug.flingOther()
  })
  expect(thrown, 'somebody other than the acting pig to throw').not.toBeNull()
  if (thrown === null) return

  const seen = await watchFlight(page, thrown, from, 2500)
  // The throw happened, and on screen: a grenade's full knock carries the body
  // well over a thousand on open ground (unit/fling.spec.ts).
  expect(seen.travel, 'the thrown pig was not seen to fly').toBeGreaterThan(400)
  // exe: objects/airship-camera.md, 0x4A0250 — only mode 2 takes a thrown pig,
  // and nothing raised it: the camera stays on the acting pig, neither turning
  // after the body (the old watch turned on it from where it stood)…
  expect(seen.turned, `the camera turned ${((seen.turned * 180) / Math.PI).toFixed(1)}° after the thrown pig`).toBeLessThan(
    (1 * Math.PI) / 180
  )
  // …nor moving.
  expect(seen.moved, 'the camera moved').toBeLessThan(1)

  expect(app.errors()).toEqual([])
})
