// PHASE 001 — THE PREGAME CARD'S CAMERA over a real generated level (#1825): the
// swing out of the map's middle as the card comes up, and the still picture from
// there when PLAY THIS LEVEL is taken while the flight looks at the opening pig.
//
// The steps are pinned headless (unit/mapFlight.spec.ts, unit/openingView.spec.ts).
// The source is `turns/pregame-card.md` in the disasm repo.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { hud, tap } from '../controller'
import { advance, holdClock } from '../heldClock'
import { openGenerated } from '../load'
import { EXE_FRAME_MS, viewOf } from '../view'

interface Eye {
  x: number
  y: number
  z: number
}

const cameraOf = (page: Page): Promise<{ at: Eye; along: Eye }> =>
  page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle scene is up')
    return { at: debug.camera(), along: debug.facing() }
  })

/** The upper left of the screen as it is painted, where nothing of the dashboard
 * is. Kept whole under `name` for whoever looks at it. */
const world = async (page: Page, name: string): Promise<Buffer> => {
  await page.screenshot({ path: `test-results/${name}.png` })
  const box = await page.locator('#battle-hud').boundingBox()
  if (box === null) throw new Error('the dashboard is not on the screen')
  return page.screenshot({ clip: { x: box.x, y: box.y, width: box.width / 2, height: box.height / 4 } })
}

test('it swings out of the map\'s middle, and PLAY on the opening pig leaves it there for a picture', async ({ app }) => {
  const { page } = app
  // Every picture's eye from the first one of the flight on.
  await page.evaluate(() => {
    const seen: number[] = []
    Object.assign(window, { cardEyes: seen })
    const read = (): void => {
      const debug = window.pow?.debug
      if (debug && debug.view() === 'map') {
        const { x, z } = debug.camera()
        seen.push(Math.hypot(x, z))
      }
      if (seen.length < 5) requestAnimationFrame(read)
    }
    requestAnimationFrame(read)
  })
  await openGenerated(page, 'QWERTYUIOPA')
  await expect.poll(() => page.evaluate(() => (window as unknown as { cardEyes: number[] }).cardEyes.length)).toBe(5)
  const eyes = await page.evaluate(() => (window as unknown as { cardEyes: number[] }).cardEyes)
  await holdClock(page)
  // exe: 0x49FDC7, 0x49FEAA — two steps out of (0, 0, 0) before the first picture,
  // 3361 of the way to the path's 11000. A late frame is a tenth of a second at
  // the most (three/scene.ts), so the picture read here is three steps on or less.
  expect(eyes[0]).toBeGreaterThanOrEqual(3350)
  expect(eyes[0]).toBeLessThan(7000)
  expect(eyes).toEqual([...eyes].sort((a, b) => a - b))
  // Past the first second it is out on the path.
  await advance(page, EXE_FRAME_MS * 20)
  const { at: flown } = await cameraOf(page)
  expect(Math.hypot(flown.x, flown.z)).toBeGreaterThan(9000)
  const flight = await world(page, 'pregame-camera-flight')

  await tap(page, 'fire')
  expect((await hud(page)).pregame).toBeNull()
  // exe: 0x49EC4E, 0x49F86C — this level's first pig is the opening one, and the
  // flight is on it: the camera has no pig. 0x49EB64..0x49EBC2 is where it stands.
  expect(await viewOf(page)).toBe('rest')
  const { at, along } = await cameraOf(page)
  for (const axis of ['x', 'y', 'z'] as const) expect(at[axis]).toBeCloseTo(0, 6)
  expect(along.x).toBeCloseTo(1, 6)
  const still = await world(page, 'pregame-camera-still')
  expect(still.equals(flight)).toBe(false)

  // exe: 0x490CDB..0x490D5A — one of its pictures, and the cut behind the pig.
  await advance(page, EXE_FRAME_MS)
  expect(await viewOf(page)).toBe('blade')
  const { at: behind } = await cameraOf(page)
  expect(Math.hypot(behind.x, behind.z)).toBeGreaterThan(5000)
  expect((await world(page, 'pregame-camera-turn')).equals(still)).toBe(false)
  expect(app.errors()).toEqual([])
})
