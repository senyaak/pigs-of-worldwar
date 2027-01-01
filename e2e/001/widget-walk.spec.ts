// PHASE 001 — A WIDGET'S WALK on the real art (#1612): the main menu's needle
// is painted on every frame between two rows, one a tick. Which frames, and
// what waits for a walk on each screen, is unit/widgetWalk.spec.ts.

import { expect, test } from '../app'
import { tap } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { readRegion } from '../ink'
import { standing } from '../menu'

/** The front end's tick, 40 ms. */
const TICK = 40
/** The dial with its needle (LAYOUT.dial in ui/barScreen.ts), short of the rows. */
const DIAL = { x: 105, y: 192, width: 176, height: 160 }

test('#1612 R1 the needle is painted a frame a tick from the first row to the last', async ({ app }) => {
  const { page } = app
  await expect(page.locator('#menu')).toBeVisible()
  await standing(page, 'menu')
  await holdClock(page)
  // Steam and sparkles drift over the dial, so the sweep starts on a clear air.
  await advanceUntil(
    page,
    'the air is clear',
    () =>
      page.evaluate(() => {
        const particles = window.pow?.frontendParticles
        if (!particles) throw new Error('the particle list is not exposed')
        return Object.values(particles.counts()).every((count) => count === 0)
      }),
    20_000
  )
  const picture = async (): Promise<string> => (await readRegion(page, 'menu-screen', DIAL)).join(' ')
  const shown = [await picture()]
  // The tap ends on the next drawn frame, which is the sweep's first tick.
  await tap(page, 'menuUp')
  for (let tick = 1; tick <= 13; tick++) {
    if (tick > 1) await advance(page, TICK)
    shown.push(await picture())
    if (tick === 5) await page.locator('#menu-screen').screenshot({ path: test.info().outputPath('needle-on-its-way.png') })
  }
  // exe: 0x427CC8..0x427CE2 — the last row is frame 11, eleven steps from the
  // first row's 0; 0x41FF5A — one a tick, and there it stays.
  const changed = shown.slice(1).map((now, at) => now !== shown[at])
  expect(changed).toEqual([...Array.from({ length: 11 }, () => true), false, false])
  expect(new Set(shown).size, 'twelve pictures of the dial').toBe(12)
  expect(app.errors()).toEqual([])
})
