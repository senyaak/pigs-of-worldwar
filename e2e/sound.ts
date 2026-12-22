// What a spec asks of the app's SOUND before it listens to it.
//
// The bank and its files are read by the main process, in the machine's time
// and not the page's, so they are waited for before the clock is held
// (docs/testing.md § The held clock).

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { BATTLE_SOUNDS } from '../src/renderer/src/audio/battle'

/** Past the longest a shot waits for its line, 5.83 s (exe:
 * speech/line-handle.md § How long the shot waits, 0x46DBD6), in ms. */
const LONGEST_LINE = 8_000

/**
 * Wait until no pig is talking. A shot leaves once the line its press asked for
 * is over (exe: speech/line-handle.md § How long the shot waits, 0x46DBD6), and
 * the line ends on the sound's own time, which no held clock stops: so a spec
 * that fires on a held clock waits here before it steps on to the shot.
 */
export const linesOver = (page: Page): Promise<void> =>
  expect
    .poll(
      () =>
        page.evaluate(() => {
          const { pow } = window
          if (!pow || !pow.debug) throw new Error('no battle scene is up')
          return pow.debug.speakers().length
        }),
      { message: 'a pig is still talking', timeout: LONGEST_LINE }
    )
    .toBe(0)

/**
 * Whether the battle's bank has arrived. It loads beside the scene, and a
 * sound asked for before it lands is neither played nor heard
 * (audio/battleSound.ts) — so a spec that slices what is heard waits for it
 * first. Not on a turn's own noise: on the player's turn its pig SPEAKS
 * (audio/pigNoise.ts), which is the voice's and not the bank's. Filtered to one
 * name, the computer pig's hum, so the console lists one line, not ninety-nine.
 */
export const bankArrived = (page: Page): Promise<boolean> =>
  page.evaluate((name) => {
    const { pow } = window
    if (!pow || !pow.sfx) throw new Error('no battle has sound yet — window.pow.sfx is missing')
    return pow.sfx.list(name).length > 0
  }, BATTLE_SOUNDS.ready.sound)
