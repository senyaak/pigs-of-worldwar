// WHICH VIEW HAS THE CAMERA, and the first picture drawn in it, on the held
// clock (e2e/heldClock.ts, docs/testing.md § The held clock).

import type { Page } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleView } from '../src/lib/game/platesUp'
import { advance, advanceUntil } from './heldClock'

/** One frame of the exe's, 40 ms: a step of the battle and the picture of it
 * (`scale/frame-rate.md`, 0x48F02B). */
export const EXE_FRAME_MS = FRAME_SECONDS * 1000

/** The rig's view, as the battle's frame placed the camera (three/debug.ts). */
export const viewOf = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    return debug.view()
  })

/**
 * Step the held clock until `view` has the camera, and on to a frame drawn
 * wholly in it. The scene and the dashboard each draw in a frame callback of
 * their own (three/scene.ts, ui/battle/paint.ts), so on the frame the view
 * changes the dashboard may have been drawn before it did.
 */
export async function drawnIn(page: Page, view: BattleView): Promise<void> {
  await advanceUntil(page, `the view ${view}`, async () => (await viewOf(page)) === view)
  await advance(page, EXE_FRAME_MS)
}

/** The same for a view that is left: step until something else has the camera
 * and is drawn. */
export async function drawnOutOf(page: Page, view: BattleView): Promise<void> {
  await advanceUntil(page, `the view ${view} left`, async () => (await viewOf(page)) !== view)
  await advance(page, EXE_FRAME_MS)
}
