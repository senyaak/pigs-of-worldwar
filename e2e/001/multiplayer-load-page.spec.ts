// PHASE 001 — the loading page of a MULTI-PLAYER battle.
//
// A battle of more than one side loads under the briefing page in mode 1,
// `language\tims\loadmult.bmp`, with the load bar filling over it, and starts
// the moment the load is in, with no PRESS ANY KEY (`pigmap/loading-page.md`
// in the disasm repo: 0x47E0EE, 0x47E981, 0x45CBED, 0x47E2BC).

import { existsSync } from 'node:fs'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, leaveBattle, test } from '../app'
import { choose, passSides, setSlots } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** What the briefing's canvas was given since its page went up: the page's
 * name, the widest bar fill blitted and the load's stages counted
 * (ui/briefing.ts). */
const drawn = (page: Page): Promise<{ page: string | null; fill: number; steps: number }> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { briefing?: { drawn(): { page: string | null; fill: number; steps: number } } } }).pow
    if (!pow?.briefing) throw new Error('window.pow.briefing is missing')
    return pow.briefing.drawn()
  })

test('R1 a MULTI-PLAYER battle loads under loadmult with its bar, and starts with no key', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
  await choose(page, 'PLAY PEN', 'levelSelect')
  await passSides(page)

  // exe: pigmap/loading-page.md, 0x47E0EE — START GAME's battle has two
  // sides, so its level loads under the briefing page in mode 1, whose
  // picture is `loadmult.bmp` (0x45CBED, [0x4CFB18]). The page is up only
  // as long as the load (0x47E2BC: no hold), which can be over before a
  // check of its visibility comes round, so what is read is what the page
  // laid on its canvas, which it keeps once it is put away.
  await expect
    // The same 15 s the battle is given below: the side screens leave first.
    .poll(async () => (await drawn(page)).page, { message: 'the loading page laid no picture', timeout: 15_000 })
    .toBe('loadmult')
  if (await page.locator('#briefing').isVisible()) {
    await page.screenshot({ path: test.info().outputPath('multiplayer-load-page.png') })
  }

  // exe: pigmap/loading-page.md, 0x47E2BC — no hold with more than one side:
  // the battle comes up on its own, and no key is pressed here.
  await expect(page.locator('#battle')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('#briefing')).toBeHidden()

  // exe: 0x45CE2E..0x45CE56 — the bar is blitted over the page while the
  // level loads: some of its 328 was laid on the canvas.
  const laid = await drawn(page)
  expect(laid.page).toBe('loadmult')
  expect(laid.fill, 'the load bar was never blitted').toBeGreaterThan(0)
  expect(laid.fill).toBeLessThanOrEqual(328)
  // exe: pigmap/loading-page.md, 0x45CF90 — the bar steps once per stage of
  // the load and is at 17 when the load is in (0x45CFB0, capped at 17).
  expect(laid.steps).toBe(17)

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
