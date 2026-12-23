// PHASE 002 (input) — WHAT IS STILL HELD ONCE THE PAUSE HAS OPENED: AIM // LOOK
// and PAUSE if they were down, and nothing else (`releaseAllBut`, input/controller.ts, which
// ui/battle/pause.ts opens the pause with). That the view and the hidden barrel
// come back by it is `e2e/002/hidden-barrel.spec.ts`.

import { expect, test } from '@playwright/test'

import { KEPT_ACROSS_PAUSE } from '../src/renderer/src/input/actions'
import type { Controller } from '../src/renderer/src/input/controller'

const page = globalThis as unknown as { window?: unknown }

/** A controller of its own: the module hangs the app's on `window` as it loads,
 * so there is one to hang it on for as long as that takes. */
const controllerOf = async (): Promise<Controller> => {
  const had = page.window
  page.window = {}
  try {
    const { createController } = await import('../src/renderer/src/input/controller')
    return createController()
  } finally {
    page.window = had
  }
}

test('R3 WHEN the pause opens under a held aim key THEN the key is still held after it', { tag: '@nodata' }, async () => {
  const controller = await controllerOf()
  controller.press('aimMode')
  controller.releaseAllBut(KEPT_ACROSS_PAUSE)
  // exe: objects/barrel-hidden.md § What the player sees — the held arm is
  // reached again once the pause has closed (0x492E34..0x492E5F).
  expect(controller.isDown('aimMode')).toBe(true)
  // Held on, and not pressed afresh.
  expect(controller.tookPress('aimMode')).toBe(false)
  // Its own key coming up under the pause lets it go: the exe's released arm
  // is the first pass after it (0x4928DC..0x492910).
  controller.release('aimMode')
  expect(controller.isDown('aimMode')).toBe(false)
})

test('…and every other key is let go, with an aim key that was up left up', { tag: '@nodata' }, async () => {
  const controller = await controllerOf()
  controller.press('walkForward')
  controller.press('fire')
  controller.releaseAllBut(KEPT_ACROSS_PAUSE)
  expect(controller.isDown('walkForward')).toBe(false)
  expect(controller.isDown('fire')).toBe(false)
  expect(controller.tookPress('fire'), 'a press from before the pause survived it').toBe(false)
  expect(controller.isDown('aimMode')).toBe(false)
})
