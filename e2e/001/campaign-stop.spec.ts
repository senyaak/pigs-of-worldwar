// PHASE 001 — #1396: what the player sees after the campaign's stop, on
// MULTI-PLAYER's screens with no side in play: one lit level in a list, the
// campaign's own army with a lost pig's slot empty, and START GAME's loading
// picture, whose bar stops short before the program ends.
//
// The rules are pinned headless in unit/campaignStop.spec.ts and
// unit/skirmishLevels.spec.ts; the way here from FINAL is
// e2e/002/campaign-lap.spec.ts's. `[exe]` `army/campaign-lap.md` § 7 in the
// disasm repo.

import type { ElectronApplication, Page } from '@playwright/test'

import { expect, test } from '../app'
import { tap } from '../controller'
import { TEST_TEAM, choose, goBack, labels, lightRow, raiseCampaign, selection, setSlots, standing } from '../menu'
import { barFill } from '../../src/lib/game/loadPage'

type Pow = {
  levelSelect: { open(sides: number): void; stop(lost: number[], classes?: number[]): void }
  sideScreen: { board(): string[]; arrows(): boolean; sides(): { pigs: { rank: number }[] }[] }
  briefing: { drawn(): { page: string | null; steps: number; barNow: number } }
}

/** QUIT stood in for: the shared app must outlive the fault. The main process
 * counts the asks; `restoreQuit` gives it its own handler back. */
const countQuits = (app: ElectronApplication): Promise<void> =>
  app.evaluate(({ ipcMain }) => {
    const counter = globalThis as unknown as { quits: number }
    counter.quits = 0
    ipcMain.removeHandler('app:quit')
    ipcMain.handle('app:quit', () => void counter.quits++)
  })
const quits = (app: ElectronApplication): Promise<number> =>
  app.evaluate(() => (globalThis as unknown as { quits: number }).quits)
const restoreQuit = (app: ElectronApplication): Promise<void> =>
  app.evaluate(({ app: electron, ipcMain }) => {
    ipcMain.removeHandler('app:quit')
    ipcMain.handle('app:quit', () => electron.quit())
  })

/** The campaign stopped with pigs 1 and 3 lost, no PLAYER screen seen since
 * MULTI-PLAYER was. */
async function stopCampaign(page: Page): Promise<void> {
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await goBack(page, 'multiPlayer')
  await expect(page.locator('#menu')).toBeVisible()
  await raiseCampaign(page, TEST_TEAM)
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.levelSelect.stop([1, 3]))
  await expect(page.locator('#levelselect')).toBeVisible()
  await standing(page, 'levelSelect')
}

test('#1396 a level picked after the stop: the army alone, START GAME, and the program ends in the load', async ({ app, shared }) => {
  const { page } = app
  await stopCampaign(page)
  await choose(page, 'SURVIVAL-STRATEGY', 'levelSelect')
  // exe: 0x4283C8..0x428412 — BRIDGE THE GAP alone is lit, and the cursor stays.
  expect(await selection(page, 'levelSelect')).toBe(1)
  await tap(page, 'menuDown')
  expect(await selection(page, 'levelSelect')).toBe(1)
  await page.screenshot({ path: 'test-results/campaign-stop-levels.png' })

  await tap(page, 'menuSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await standing(page, 'sideScreen')
  const said = await labels(page, 'sideScreen')
  // exe: 0x428F18..0x428F58 — START GAME at once.
  expect(said[3]).toBe('START GAME')
  // exe: 0x42D130..0x42D216 — dealt anew; the lost pigs' slots stay empty.
  expect(said.slice(4).map((name) => name === '')).toEqual([false, true, false, true, false])
  // The first pig is lit, then the empty slot under it.
  await choose(page, said[2], 'sideScreen')
  expect(await selection(page, 'sideScreen')).toBe(4)
  const board = (): Promise<string[]> => page.evaluate(() => (window as unknown as { pow: Pow }).pow.sideScreen.board())
  expect((await board())[0]).toBe(said[4])
  // exe: 0x427F0E..0x427F1D — no arrows with no team in play.
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.sideScreen.arrows())).toBe(false)
  await lightRow(page, 5, 'sideScreen')
  // exe: 0x428968..0x42896E — nothing on the board for an empty slot.
  expect(await board()).toEqual([])
  await page.screenshot({ path: 'test-results/campaign-stop-army.png' })

  await countQuits(shared.app)
  try {
    // exe: 0x42DA14..0x42DA32 — BACK on a pig is the light on the last action.
    await goBack(page, 'sideScreen')
    expect(await selection(page, 'sideScreen')).toBe(3)
    await tap(page, 'menuSelect')
    await expect(page.locator('#briefing')).toBeVisible()
    await expect.poll(() => quits(shared.app), { message: 'the program never ended' }).toBe(1)
    // exe: 0x47E905..0x47E983, 0x45F26A — `loadmult`, its bar at 15 of 17.
    expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.briefing.drawn())).toMatchObject({
      page: 'loadmult',
      steps: 15,
      barNow: barFill(15)
    })
    await page.screenshot({ path: 'test-results/campaign-stop-load.png' })
  } finally {
    await restoreQuit(shared.app)
  }
  expect(app.errors()).toEqual([])
  // The load never ends and no key leaves it: the shared app is taken to a
  // screen the next spec can leave.
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.levelSelect.open(2))
  await expect(page.locator('#levelselect')).toBeVisible()
})

test('#1396 R2 a PLAYER screen seen before: the army as the campaign left it, each class with its badge', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'SURVIVAL-STRATEGY', 'levelSelect')
  await tap(page, 'menuSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await standing(page, 'sideScreen')
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()

  await raiseCampaign(page, TEST_TEAM)
  // BOMBARDIER, SABOTEUR, a lost one, SPY and HERO.
  const classes = [2, 7, 4, 10, 14, 0, 0, 0]
  await page.evaluate(
    (given) => (window as unknown as { pow: Pow }).pow.levelSelect.stop([2], given),
    classes
  )
  await expect(page.locator('#levelselect')).toBeVisible()
  await standing(page, 'levelSelect')
  await choose(page, 'SURVIVAL-STRATEGY', 'levelSelect')
  await tap(page, 'menuSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await standing(page, 'sideScreen')
  // exe: 0x42D13F, 0x42D20F — neither the classes nor the names are dealt.
  const ranks = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.sideScreen.sides()[0].pigs.map((pig) => pig.rank))
  expect(ranks).toEqual(classes)
  expect((await labels(page, 'sideScreen')).slice(4).map((name) => name === '')).toEqual([false, false, true, false, false])
  // exe: table 0x4D29F8 — heavy's, sapper's, none, sniper's, heavy's.
  await page.screenshot({ path: 'test-results/campaign-stop-kept.png' })
  expect(app.errors()).toEqual([])
})

test('#1396 R4 BACK on that level select asks, YES is the MAIN MENU, and MULTI-PLAYER works again', async ({ app }) => {
  const { page } = app
  await stopCampaign(page)
  await goBack(page, 'levelSelect')
  // exe: 0x42DB68..0x42DB85 — ARE YOU SURE YOU WANT TO QUIT?
  await expect(page.locator('#surequit')).toBeVisible()
  await choose(page, 'YES', 'sureQuit')
  await expect(page.locator('#menu')).toBeVisible()
  // exe: 0x42CE22, 0x42CE2E — and DONE counts its own sides (0x42C061..0x42C086).
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
  // Two sides play every level of this list: the cursor moves off its row, as
  // it did not with none.
  const row = await selection(page, 'levelSelect')
  await tap(page, 'menuDown')
  expect(await selection(page, 'levelSelect')).not.toBe(row)
  await tap(page, 'menuSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await standing(page, 'sideScreen')
  expect((await labels(page, 'sideScreen'))[3]).toBe('NEXT PLAYER')
  expect(app.errors()).toEqual([])
})
