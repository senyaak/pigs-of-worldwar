// THE HELD CLOCK: a spec stops the app's time and steps it by hand, so "let the
// battle run a second" is a second of the battle's, not of the machine's
// (docs/testing.md § The held clock).
//
//   await holdClock(page)             // nothing moves from here on
//   await press(page, 'walkForward')
//   await advance(page, 1000)         // one second, drawn frame by drawn frame
//   await release(page, 'walkForward')
//   await letClockGo(page)            // …and it runs on
//
// It is the PAGE's time and nothing else's: the sound's, the brain's process
// and the main process run on. What holds it is e2e/heldClockPage.ts.

import type { Page } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import { installHeldClock } from './heldClockPage'

/** A stepped frame is one step of the engine, so a state read after each frame
 * is read on every step. */
export const FRAME_MS = STEP_SECONDS * 1000

/**
 * Stop the app's time where it stands, on a frame drawn at that time.
 *
 * It stays held until `letClockGo`; the shared app's fixture lets it go after
 * every spec, one that failed too (e2e/app.ts).
 */
export async function holdClock(page: Page): Promise<void> {
  await page.evaluate(installHeldClock, FRAME_MS)
  await page.evaluate(() => {
    if (!window.heldClock) throw new Error('window.heldClock is missing right after it was put there')
    return window.heldClock.hold()
  })
}

/** Run `ms` of the held time. Resolves once the last frame of it is drawn. */
export const advance = (page: Page, ms: number): Promise<void> =>
  page.evaluate((time) => {
    if (!window.heldClock) throw new Error('the clock is running: hold it before stepping it')
    return window.heldClock.advance(time)
  }, ms)

/**
 * Run the held time until `reached`, asked before every frame, says so — an
 * `expect.poll` over the game's time. Past `within` ms of it the wait fails,
 * with `what` for its reason.
 */
export async function advanceUntil(
  page: Page,
  what: string,
  reached: () => Promise<boolean>,
  within = 5_000
): Promise<void> {
  for (let frame = 0; !(await reached()); frame++) {
    if (frame * FRAME_MS >= within) throw new Error(`${what}: not within ${within} ms of the held clock`)
    await advance(page, FRAME_MS)
  }
}

/** Let the app's time run on from where it stands. A running clock is left alone. */
export const letClockGo = (page: Page): Promise<void> => page.evaluate(() => window.heldClock?.letGo())

/** Whether the clock is held now. */
export const clockHeld = (page: Page): Promise<boolean> =>
  page.evaluate(() => window.heldClock !== undefined && window.heldClock.held())

/**
 * Do `work` on the held clock and leave the clock as it was: one that runs is
 * held for it and let go after it, one the spec holds stays held. For a helper
 * whose own time is the matter, whatever the clock of the spec that calls it.
 */
export async function onHeldClock<T>(page: Page, work: () => Promise<T>): Promise<T> {
  if (await clockHeld(page)) return work()
  await holdClock(page)
  try {
    return await work()
  } finally {
    await letClockGo(page)
  }
}
