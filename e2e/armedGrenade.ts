// A GRENADE IN THE AIR, READY FOR THE PRESS THAT SETS IT OFF: for a spec that wants its
// blast and not its throw.
//
// It flies and rolls for seconds, so the clock is held from the throw (e2e/heldClock.ts) and
// the blast is at one place in every run, whatever the machine is doing.

import type { Page } from '@playwright/test'

import { fromExeFrames } from '../src/lib/game/ballistics'
import { GAUGE_STEP } from '../src/lib/game/gauge'
import { chargeAndFire } from './gauge'
import { advance, holdClock } from './heldClock'

/** The frames it is in the air before a press may set it off: row 24's +0x14. A press in
 * them is turned away (exe: weapons/fire/grenade-state-machine.md, 0x4369E3). */
const ARMING_FRAMES = 3

/** Step the held clock to the step the grenade is born in: as many as it takes, for the
 * throw waits for the pig's line to be over (e2e/002/grenade.spec.ts). */
const stepToBirth = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const { heldClock, pow } = window
    if (!heldClock || !heldClock.held()) throw new Error('the clock is running: hold it before the throw')
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    while (pow.debug.grenades().length === 0) await heldClock.frame()
  })

/** Throw the grenade in hand, out already (`weaponOut`), by the least of a charge, and let
 * it fly `frames` of the exe's past its arming. The clock is held and stays held. */
export async function throwArmed(page: Page, frames = 0): Promise<void> {
  await holdClock(page)
  await chargeAndFire(page, GAUGE_STEP)
  await stepToBirth(page)
  await advance(page, fromExeFrames(ARMING_FRAMES + 1 + frames) * 1000)
}
