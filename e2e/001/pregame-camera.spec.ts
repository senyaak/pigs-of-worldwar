// PHASE 001 — THE PREGAME CARD'S CAMERA over a real generated level (#1825): the
// swing out of the map's middle as the card comes up, and the still picture from
// there when PLAY THIS LEVEL is taken while the flight looks at the opening pig.
//
// The steps are pinned headless (unit/mapFlight.spec.ts, unit/openingView.spec.ts).
// The source is `turns/pregame-card.md` in the disasm repo.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { hud, tap } from '../controller'
import { advance, advanceUntil, clockHeld, holdClock, letClockGo } from '../heldClock'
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
  // Up to half a minute of the battle's time where the opening pig is looked at last.
  test.setTimeout(90_000)
  const { page } = app
  // Every picture's eye from the first one of the flight on, and the clock held at
  // the fifth.
  await holdClock(page)
  await letClockGo(page)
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
      else void window.heldClock?.hold()
    }
    requestAnimationFrame(read)
  })
  let open = false
  const opening = openGenerated(page, 'QWERTYUIOPA').then(() => {
    open = true
  })
  await expect.poll(() => clockHeld(page), { timeout: 20_000 }).toBe(true)
  const eyes = await page.evaluate(() => (window as unknown as { cardEyes: number[] }).cardEyes)
  // exe: 0x49FDC7, 0x49FEAA — two steps out of (0, 0, 0) before the first picture,
  // 3361 of the way to the path's 11000. A late frame is a tenth of a second at
  // the most (three/scene.ts), so the picture read here is three steps on or less.
  expect(eyes[0]).toBeGreaterThanOrEqual(3350)
  expect(eyes[0]).toBeLessThan(7000)
  expect(eyes).toEqual([...eyes].sort((a, b) => a - b))
  // Past the first second it is out on the path.
  await advance(page, EXE_FRAME_MS * 20)
  // The dashboard slides in on the same clock, and then the level is open.
  await advanceUntil(page, 'the level open', () => Promise.resolve(open), 2_000)
  await opening
  const { at: flown } = await cameraOf(page)
  expect(Math.hypot(flown.x, flown.z)).toBeGreaterThan(9000)
  const flight = await world(page, 'pregame-camera-flight')

  // The opening pig is the list's first, but where the pigs come down is off the
  // clock (0x45398A..0x4539A2): one too near the path's start is passed over and
  // looked at when the flight comes round to it.
  await page.evaluate(async () => {
    const { heldClock, pow } = window
    if (!heldClock || !pow?.debug) throw new Error('no battle on a held clock')
    const { debug } = pow
    await heldClock.until('the flight on the opening pig', () => debug.flownOnActing(), 60_000, 40)
  })
  await tap(page, 'fire')
  expect((await hud(page)).pregame).toBeNull()
  // exe: 0x49EC4E, 0x49F86C — the flight is on the pig the camera is to be handed:
  // it has none. 0x49EB64..0x49EBC2 is where it stands.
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
  expect(behind).not.toEqual(at)
  expect((await world(page, 'pregame-camera-turn')).equals(still)).toBe(false)
  expect(app.errors()).toEqual([])
})
