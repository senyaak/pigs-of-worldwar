// THE POWER GAUGE, let go at a value and not after a time: how hard a charging
// weapon fires is where its gauge stood, so a spec names that (lib/game/gauge.ts,
// docs/testing.md § The held clock).

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { GAUGE_FULL, GAUGE_STEP } from '../src/lib/game/gauge'
import type { Gauge } from '../src/lib/game/gauge'
import { press, release } from './controller'
import { advanceUntil, clockHeld, holdClock, letClockGo } from './heldClock'

/**
 * Where the gauge of the weapon in hand stands, on the exe's own scale. An
 * empty gauge reads 0 whether FIRE is down or not, so 0 says nothing of a
 * charge begun.
 */
const gaugeOf = (page: Page): Promise<Gauge['power']> =>
  page.evaluate((full) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const filled = pow.debug.charging()
    if (filled === null) throw new Error('the weapon in hand has no gauge')
    return Math.round(filled * full)
  }, GAUGE_FULL)

/**
 * Charge the weapon in hand, out already (`weaponOut`), and let go on the step
 * its gauge reaches `power`: a whole number of the exe frames' `GAUGE_STEP`,
 * short of the top, where a gauge fires by itself.
 *
 * The clock is held for the charge. Whoever had it running gets it back
 * running, with the shot in its fuse: when it leaves is the pig's line's to
 * say, and the sound runs on the machine's time.
 */
export async function chargeAndFire(page: Page, power: Gauge['power']): Promise<void> {
  if (!Number.isInteger(power / GAUGE_STEP) || power <= 0 || power >= GAUGE_FULL) {
    throw new Error(`the gauge never stands at ${power}: it fills by ${GAUGE_STEP}, to ${GAUGE_FULL}`)
  }
  const running = !(await clockHeld(page))
  if (running) await holdClock(page)
  await press(page, 'fire')
  try {
    await advanceUntil(page, `the gauge at ${power}`, async () => (await gaugeOf(page)) >= power)
    expect(await gaugeOf(page), 'the gauge FIRE is let go at').toBe(power)
  } finally {
    await release(page, 'fire')
  }
  if (running) await letClockGo(page)
}
