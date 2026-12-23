// ONE running app for the whole suite (docs/testing.md).
//
// Launching Electron per spec meant a dozen windows flashing up and dying
// during a run, and most of those specs were not testing the launch at all —
// they wanted a menu to click from. This fixture keeps a single app alive for
// the worker and hands each spec a page that is already back on the menu.
//
// Specs that ARE about starting or stopping the app — cold start, warm start,
// fullscreen, Exit, closing the window, the --game-dir CLI — still call
// `launchApp` themselves. They are the reason it stays exported.
//
// The fixture is worker-scoped, so it comes up lazily on the first spec that
// asks for it.

import { test as base, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR, PHASE_ENV, TMP, launchApp, writeLaunch } from './launch'
import type { Launched } from './launch'
import type { LaunchSettings } from '../src/lib/game/launchSettings'
import { tap } from './controller'
import { letClockGo } from './heldClock'
import { CROSSING_MS } from './loadingPig'
import type { Action } from './controller'

/**
 * Every view the app can be showing, and how to leave it. Most have a button;
 * a FRONTEND screen has none — it is drawn on a canvas in the game's own art
 * and is left the way a player leaves it, on ESC.
 */
const EXITS: [string, { click: string } | { fire: string } | { key: Action } | { skip: Action } | { pass: true }][] = [
  // **The BATTLE's is `fire`, not `click`, because the toolbar is not on the
  // screen any more.** `02a36f3` took the frame off the battle — `#battle-toolbar`
  // is `display: none` — and the button behind it stayed, wired, as the remake's
  // own way out. Playwright refuses to click what is not visible, so this table
  // pointed the whole suite at a control nobody could reach: every spec that
  // finished with the battle up timed out in the fixture, and each one after it
  // in the same worker went down with it. The button is CLEANUP and not a
  // subject — nothing asserts it — so the event goes straight to it.
  ['#battle', { fire: '#battle-leave' }],
  ['#viewer', { click: '#viewer-back' }],
  ['#archive-view', { click: '#archive-back' }],
  ['#browser', { click: '#browser-menu' }],
  // The DEBRIEF's keys are painted into its backdrop: SPACE is CONTINUE on a
  // win — which lands on the squad or the paper, both of which the chain
  // below walks. On a LOSS the same key is RETRY and takes the field again,
  // and the chain unwinds that too: the '#battle' row above walks out through
  // the toolbar, which lands on the squad. The suite does reach a loss page
  // now — `e2e/002/pause.spec.ts` aborts a mission — but that spec leaves it
  // on its own key rather than relying on this.
  ['#debrief', { key: 'menuSelect' }],
  // BATTLE RESULTS after a skirmish: SPACE goes over the load screen to the
  // level select, which a row below leaves (ui/battleResults.ts).
  ['#results', { key: 'menuSelect' }],
  // The LOAD SCREEN takes no key: it runs its crossing out and hands on to
  // whatever follows it (src/renderer/src/ui/loadingPig.ts).
  ['#loading-pig', { pass: true }],
  // ESC on PLAY TRAINING MISSION? is the MAIN MENU (0x47ED5F).
  ['#ask', { key: 'menuEscape' }],
  // ESC on CHEAT LEVEL SELECT asks REALLY QUIT? (0x47ECE1), the row below.
  ['#cheat', { key: 'menuEscape' }],
  // ESC on REALLY QUIT? is the MAIN MENU (0x47ED5F). REALLY QUIT APP? has no
  // row: every key out of it but NO quits the app, so a spec leaves it itself.
  ['#reallyquit', { key: 'menuEscape' }],
  // A key on the pig map skips one phase of the three, so it is pressed until
  // the briefing is up; a key on the loaded briefing starts the battle, which
  // the '#battle' row then leaves.
  ['#pigmap', { skip: 'menuSelect' }],
  ['#briefing', { key: 'menuSelect' }],
  ['#paper', { key: 'menuSelect' }],
  // A FILM is left on a bound control (ui/film.ts); a list shows its next.
  ['#film', { key: 'boundControl' }],
  // The TITLE screen too (ui/titleScreen.ts); it is up only on a launch that
  // plays the cold start.
  ['#title', { key: 'boundControl' }],
  ['#load', { key: 'menuEscape' }],
  // ESC on SAVE ARMY asks REALLY QUIT? too (0x47ECEA).
  ['#save', { key: 'menuEscape' }],
  ['#oneplayer', { key: 'menuEscape' }],
  ['#team', { key: 'menuEscape' }],
  ['#name', { key: 'menuEscape' }],
  ['#player', { key: 'menuEscape' }],
  ['#multiplayer', { key: 'menuEscape' }],
  // ESC in the level list is back to the items, and on those the MAIN MENU.
  ['#levelselect', { key: 'menuEscape' }],
  // ESC on a side's PLAYER screen is the MAIN MENU (0x47ED5F); over its pig
  // menu it closes the menu first.
  ['#sides', { key: 'menuEscape' }]
]

/**
 * Walk back to the main menu from wherever the last spec finished. Each spec
 * tidies up after itself so the next one starts from a known screen — the
 * price of not restarting the app.
 */
export async function toMenu(page: Page): Promise<void> {
  for (let step = 0; step < EXITS.length + 1; step++) {
    if (await page.locator('#menu').isVisible()) return
    for (const [view, exit] of EXITS) {
      if (await page.locator(view).isVisible()) {
        if ('click' in exit) await page.locator(exit.click).click()
        else if ('fire' in exit) await page.locator(exit.fire).dispatchEvent('click')
        else if ('key' in exit) await tap(page, exit.key)
        else if ('skip' in exit) {
          for (let phase = 0; phase < 3 && (await page.locator(view).isVisible()); phase++) await tap(page, exit.skip)
        }
        // Several screens LEAVE the way they arrived — springs and launchers,
        // half a second of travel — so wait the exit out before walking on.
        await expect(page.locator(view)).toBeHidden({ timeout: 'pass' in exit ? CROSSING_MS : undefined })
        break
      }
    }
  }
  await expect(page.locator('#menu'), 'the previous spec left a view nothing can exit').toBeVisible()
}

/**
 * WALK OUT OF A BATTLE — the toolbar's own button, reached the only way that is
 * left. `02a36f3` took the frame off the battle (`#battle-toolbar` is
 * `display: none`) and left the button behind it wired, so a real click cannot
 * land on it any more and every spec that walked out this way sat there for
 * thirty seconds. It is the REMAKE's own exit, with no original to be faithful
 * to, and nothing asserts the button itself — so the event goes straight to it.
 */
export const leaveBattle = (page: Page): Promise<void> =>
  page.locator('#battle-leave').dispatchEvent('click')

export interface App {
  page: Page
  /** Renderer errors from THIS spec only — the app outlives the spec, so the
   * shared array is sliced from where the spec started. */
  errors: () => string[]
}

export const test = base.extend<{ app: App }, { launch: LaunchSettings | null; shared: Launched }>({
  /** What the launcher was left on, or null for a first start: 640x480 and High
   * Detail. A spec file that reads the canvas finer than that, or a model High
   * swaps, sets its own (`test.use({ launch })`) and gets an app of its own. */
  launch: [null, { option: true, scope: 'worker' }],
  shared: [
    async ({ launch }, use, worker) => {
      if (!existsSync(PHASE_ENV)) {
        throw new Error(
          `the suite needs a real Hogs of War install — no warhogs_.exe in ${GAME_DIR}` +
            ' (set POW_GAME_DIR if the game lives elsewhere)'
        )
      }
      let launchFile: string | undefined
      if (launch !== null) {
        launchFile = path.join(TMP, `launch-worker-${worker.workerIndex}.bin`)
        writeLaunch(launchFile, launch)
      }
      const launched = await launchApp({ envFile: PHASE_ENV, launchFile })
      await use(launched)
      await launched.app.close()
    },
    { scope: 'worker' }
  ],
  app: async ({ shared }, use) => {
    await toMenu(shared.page)
    const from = shared.errors.length
    await use({ page: shared.page, errors: () => shared.errors.slice(from) })
    // Before anything else: on a held clock no screen leaves (e2e/heldClock.ts).
    await letClockGo(shared.page)
    await toMenu(shared.page)
  }
})

export { expect }
