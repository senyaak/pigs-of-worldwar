// PHASE 001 — A WIDGET'S WALK on the real art (#1612): the main menu's needle
// is painted on every frame between two rows, one a tick. Which frames, and
// what waits for a walk on each screen, is unit/widgetWalk.spec.ts.

import { expect, test } from '../app'
import { advance, FRAME_MS, holdClock } from '../heldClock'
import { readRegion } from '../ink'
import { standing } from '../menu'

/** The front end's tick, 40 ms (0x48F02B). */
const TICK = 40
/** The dial with its needle (LAYOUT.dial in ui/barScreen.ts), short of the rows. */
const DIAL = { x: 105, y: 192, width: 176, height: 160 }
/** The sweep is eleven ticks; the rest shows that it stays where it stopped. */
const WATCHED = 16 * TICK

test('#1612 R1 the needle is painted a frame a tick from the first row to the last', async ({ app }) => {
  const { page } = app
  await expect(page.locator('#menu')).toBeVisible()
  await standing(page, 'menu')
  await holdClock(page)
  // Steam and sparkles are born by chance, one of them on the dial itself. A
  // draw of 1 bears none, and those already out live their time first.
  const putRandomBack = await page.evaluateHandle(() => {
    const random = Math.random
    Math.random = () => 1 / 32768
    return () => {
      Math.random = random
    }
  })
  try {
    await page.evaluate(async () => {
      if (!window.heldClock) throw new Error('the clock is not held')
      await window.heldClock.until(
        'the air is clear',
        () => {
          const particles = window.pow?.frontendParticles
          if (!particles) throw new Error('the particle list is not exposed')
          return Object.values(particles.counts()).every((count) => count === 0)
        },
        20_000
      )
    })
    const picture = async (): Promise<string> => (await readRegion(page, 'menu-screen', DIAL)).join(' ')
    const shown = [await picture()]
    /** When each new picture was first drawn. */
    const at: number[] = []
    // Not `tap` of e2e/controller.ts: it draws two frames before it answers,
    // and two ticks can fall in them.
    await page.evaluate(() => {
      if (!window.pow) throw new Error('window.pow is missing')
      window.pow.controller.tap('menuUp')
    })
    // Every drawn frame is read: a tick is more than two of them long, so no
    // two ticks share one.
    for (let time = FRAME_MS; time <= WATCHED; time += FRAME_MS) {
      await advance(page, FRAME_MS)
      const now = await picture()
      if (now === shown[shown.length - 1]) continue
      shown.push(now)
      at.push(time)
      if (at.length === 5) await page.locator('#menu-screen').screenshot({ path: test.info().outputPath('needle-on-its-way.png') })
    }
    // exe: 0x427CC8..0x427CE2 — the last row is frame 11, eleven steps from
    // the first row's 0; 0x41FF5A — one a tick, and there it stays. A tick is
    // drawn on the first frame after it, less than half a tick late.
    expect(at.map((time) => Math.round((time - at[0]) / TICK))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(new Set(shown).size, 'twelve pictures of the dial').toBe(12)
  } finally {
    await putRandomBack.evaluate((putBack) => putBack())
    await putRandomBack.dispose()
  }
  expect(app.errors()).toEqual([])
})
