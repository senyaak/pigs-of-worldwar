// What a spec asks of the app's SOUND before it listens to it.
//
// The bank and its files are read by the main process, in the machine's time
// and not the page's, so they are waited for before the clock is held
// (docs/testing.md § The held clock).

import type { Page } from '@playwright/test'

import { BATTLE_SOUNDS } from '../src/renderer/src/audio/battle'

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
