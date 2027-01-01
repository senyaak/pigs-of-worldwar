// THE LOAD SCREEN between two screens (src/renderer/src/ui/loadingPig.ts): a
// grunt crossing the screen after every campaign or skirmish battle, before
// every one-player mission but a RETRY's and on the way back to the squad after
// the debrief (`pigmap/load-screen.md`, 0x47FCD0).
//
// It runs its whole course: only the picture branch's look-around takes a key,
// so a spec waits it out. How long that is, is the exe's: over a 640-wide
// screen the picture branch is 255 + 1776 + 585 + 2·(640 + 200) ms, about
// 4.3 s; the zero branch is 2·W + 585 + 1776 ms over a screen W wide — after a
// battle W is the battle picture's own width, the launcher's Display Mode,
// about 4.4 s at the widest, 1024, with the dim's twenty display refreshes
// before it (0x4820E0, 0x47E481). The ceiling below holds that and the grunt's
// art loading on the first one.

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/** The longest a crossing may take, ms — see above. */
export const CROSSING_MS = 20_000

/** Wait for the load screen to come up and run its crossing to the end. */
export async function passLoadingPig(page: Page): Promise<void> {
  await expect(page.locator('#loading-pig'), 'the load screen did not come up').toBeVisible()
  await expect(page.locator('#loading-pig'), 'the load screen never ended').toBeHidden({ timeout: CROSSING_MS })
}
