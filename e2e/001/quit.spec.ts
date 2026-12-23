// PHASE 001 — the two QUIT questions and what ESC and BACKSPACE do on PLAY
// TRAINING MISSION? (record 39), all on the kind-12 confirm box
// (ui/confirmBox.ts): REALLY QUIT APP? (record 43), which QUIT APPLICATION
// and ESC on the main menu open, and REALLY QUIT? (record 24), which ESC on
// the squad opens. Each opens on YES, NO goes back where it came from, and
// YES goes where the record's item says (`frontend/confirm-box.md`,
// `frontend/escape-and-pause.md`). Keys and the mouse both work them.
//
// The two that QUIT run on an app of their own: quitting the shared one
// would take every later spec in the worker down with it.

import { existsSync } from 'node:fs'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { PHASE_ENV, launchApp } from '../launch'
import { test } from '../app'
import { tap } from '../controller'
import { changedCentre, readRegion } from '../ink'
import { FIRST_ARMY, TEST_TEAM, choose, goBack, labels, lightBar, nameTeam, raiseCampaign, selection, squadStands, standing } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

type Box = 'reallyQuit' | 'reallyQuitApp'
/** The view each box is — its panel, its canvas and its layout's key. */
type View = 'reallyquit' | 'quitapp'
const VIEW: Record<Box, View> = { reallyQuit: 'reallyquit', reallyQuitApp: 'quitapp' }

interface ConfirmHooks {
  pow?: {
    screen?: {
      layout: Partial<Record<View, { text: { items: { x: number[]; y: number; width: number } } }>>
    }
  }
}

/** The box has landed and its words are up: the one state it takes a choice
 * in (`lightBar` waits for the same). */
const landed = (page: Page, box: Box): Promise<void> =>
  expect
    .poll(
      () =>
        page.evaluate((which) => {
          const hooks = (window as unknown as { pow?: Partial<Record<Box, { flipping(): boolean }>> }).pow
          const found = hooks?.[which]
          return found ? found.flipping() : true
        }, box),
      { message: `${box} is still arriving` }
    )
    .toBe(false)

/** The middle of answer `item` (0 YES, 1 NO) on the PAGE, for a real pointer:
 * the box's own word boxes, through the canvas's letterbox (ui/mouseRows.ts). */
const answerOnPage = (page: Page, box: Box, item: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    (at) => {
      const layout = (window as unknown as ConfirmHooks).pow?.screen?.layout[at.view]
      if (!layout) throw new Error(`no layout for ${at.view}`)
      const items = layout.text.items
      const canvas = document.getElementById(`${at.view}-screen`) as HTMLCanvasElement
      const rect = canvas.getBoundingClientRect()
      const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height)
      const x = items.x[at.item] + items.width / 2
      // The hit box is the words' row, 4 above it and 24 tall (ui/confirmBox.ts).
      const y = items.y - 4 + 12
      return {
        x: rect.left + (rect.width - canvas.width * scale) / 2 + x * scale,
        y: rect.top + (rect.height - canvas.height * scale) / 2 + y * scale
      }
    },
    { view: VIEW[box], item }
  )

test('QUIT APPLICATION asks REALLY QUIT APP?, on YES; NO by the keys goes back', async ({ app }) => {
  const { page } = app
  // Record 1's item 3 is action 1 to screen 43 (`frontend/menus.js`).
  await choose(page, 'QUIT APPLICATION')
  await expect(page.locator('#quitapp')).toBeVisible()
  await expect(page.locator('#menu')).toBeHidden()

  // exe: fetext 149 and 150, record 43's own two items (`frontend/menus.js`).
  await expect.poll(() => labels(page, 'reallyQuitApp')).toEqual(['YES', 'NO'])
  // exe: 0x42DCA0 zeroes the cursor on every navigation — a confirm box
  // always opens on YES (`frontend/confirm-box.md`).
  expect(await selection(page, 'reallyQuitApp')).toBe(0)

  // Left and right both toggle (the arms wrap over the two items).
  await landed(page, 'reallyQuitApp')
  // The answers' tops, over the dial, which starts at y 393 (ui/confirmBox.ts).
  const yes = { x: 290, y: 385, width: 97, height: 8 }
  const no = { x: 387, y: 385, width: 97, height: 8 }
  const yesLit = await readRegion(page, 'quitapp-screen', yes)
  const noPlain = await readRegion(page, 'quitapp-screen', no)
  await tap(page, 'menuRight')
  expect(await selection(page, 'reallyQuitApp')).toBe(1)
  // exe: 0x42477E — kind 12's items stand 50 pixels left of their boxes: YES
  // centred across 325..381 and NO across 393..449 (unit/itemBox.spec.ts). The
  // move puts each in the other's shade.
  const centres = async (): Promise<[number | null, number | null]> => [
    changedCentre(yesLit, await readRegion(page, 'quitapp-screen', yes), yes),
    changedCentre(noPlain, await readRegion(page, 'quitapp-screen', no), no)
  ]
  await expect.poll(async () => (await centres()).every((at) => at !== null), { message: 'the answers never changed shade' }).toBe(true)
  const [yesAt, noAt] = await centres()
  expect(Math.abs((yesAt ?? 0) - 353), `YES is off its box, at ${yesAt}`).toBeLessThan(3)
  expect(Math.abs((noAt ?? 0) - 421), `NO is off its box, at ${noAt}`).toBeLessThan(3)
  await page.locator('#quitapp-screen').screenshot({ path: test.info().outputPath('confirm-box.png') })
  await tap(page, 'menuLeft')
  expect(await selection(page, 'reallyQuitApp')).toBe(0)

  // exe: NO is action 4, the back routine — to the main menu, its parent.
  await choose(page, 'NO', 'reallyQuitApp')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('ESC on the main menu asks REALLY QUIT APP? too; NO by the mouse goes back', async ({ app }) => {
  const { page } = app
  // The menu takes ESC once it stands (its leave runs from a standstill).
  await lightBar(page, 'ONE PLAYER')
  // exe: 0x47ECFC — ESC on record 1 navigates to record 43.
  await tap(page, 'menuEscape')
  await expect(page.locator('#quitapp')).toBeVisible()
  expect(await selection(page, 'reallyQuitApp')).toBe(0)
  await landed(page, 'reallyQuitApp')

  // The pointer on NO walks the dial there; a click on the lit answer chooses.
  const no = await answerOnPage(page, 'reallyQuitApp', 1)
  await page.mouse.move(no.x, no.y)
  await expect.poll(() => selection(page, 'reallyQuitApp')).toBe(1)
  await page.mouse.click(no.x, no.y)
  await expect(page.locator('#menu')).toBeVisible()
  await page.mouse.move(0, 0)
  expect(app.errors()).toEqual([])
})

test('ESC on the squad asks REALLY QUIT?: NO is the squad again, YES the main menu', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await nameTeam(page, TEST_TEAM)
  await expect(page.locator('#player')).toBeVisible()

  // exe: 0x47ECE1 → 0x47ED73 — ESC on record 12 navigates to record 24.
  await tap(page, 'menuEscape')
  await expect(page.locator('#reallyquit')).toBeVisible()
  // exe: fetext 88 and 89, record 24's two items (`frontend/menus.js`).
  await expect.poll(() => labels(page, 'reallyQuit')).toEqual(['YES', 'NO'])
  expect(await selection(page, 'reallyQuit'), 'it opens on YES').toBe(0)

  // exe: NO is action 4, the back routine — to the squad under it.
  await choose(page, 'NO', 'reallyQuit')
  await expect(page.locator('#player')).toBeVisible()

  // exe: 0x42D790, the same back routine — BACKSPACE on the box is NO.
  await tap(page, 'menuEscape')
  await expect(page.locator('#reallyquit')).toBeVisible()
  await goBack(page, 'reallyQuit')
  await expect(page.locator('#player')).toBeVisible()

  // And again, on YES, by the mouse: record 24's YES is action 1 to record 1,
  // the MAIN MENU (`frontend/confirm-box.md`).
  await tap(page, 'menuEscape')
  await expect(page.locator('#reallyquit')).toBeVisible()
  expect(await selection(page, 'reallyQuit'), 'every visit opens on YES').toBe(0)
  await landed(page, 'reallyQuit')
  const yes = await answerOnPage(page, 'reallyQuit', 0)
  await page.mouse.click(yes.x, yes.y)
  await expect(page.locator('#menu')).toBeVisible()
  await page.mouse.move(0, 0)
  expect(app.errors()).toEqual([])
})

test('ESC on PLAY TRAINING MISSION? is the main menu, BACKSPACE the squad', async ({ app }) => {
  const { page } = app
  await raiseCampaign(page, TEST_TEAM)
  await squadStands(page)
  // The squad opens on START MISSION, its ninth place.
  expect(await selection(page, 'playerScreen')).toBe(8)
  await tap(page, 'menuSelect')
  await expect(page.locator('#ask')).toBeVisible()

  // exe: frontend/confirm-box.md § ESC and BACKSPACE on record 39, 0x42D790 —
  // the back routine: the squad, START MISSION still lit.
  await goBack(page, 'askTraining')
  await expect(page.locator('#ask')).toBeHidden()
  await expect(page.locator('#player')).toBeVisible()
  expect(await selection(page, 'playerScreen')).toBe(8)

  // exe: 0x47ED2B → 0x47ED5F — ESC is the MAIN MENU, no REALLY QUIT? between.
  await squadStands(page)
  await tap(page, 'menuSelect')
  await expect(page.locator('#ask')).toBeVisible()
  await standing(page, 'askTraining')
  await tap(page, 'menuEscape')
  await expect(page.locator('#ask')).toBeHidden()
  await expect(page.locator('#menu')).toBeVisible()
  // exe: 0x42DD97 — a navigation opens the record on its first item.
  expect(await selection(page)).toBe(0)
  await standing(page, 'menu')
  await page.locator('#menu-screen').screenshot({ path: test.info().outputPath('menu-after-esc.png') })

  // exe: 0x42DE60 — the main menu is linked to the question ESC left, so
  // BACKSPACE asks it again, on YES.
  await goBack(page, 'menu')
  await expect(page.locator('#ask')).toBeVisible()
  expect(await selection(page, 'askTraining')).toBe(0)

  // ESC out of it once more, and the menus go on as from any main menu: NEW
  // GAME is SELECT TEAM.
  await standing(page, 'askTraining')
  await tap(page, 'menuEscape')
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  expect(app.errors()).toEqual([])
})

/** Launch an app of its own, bring REALLY QUIT APP? up on the keys, run
 * `last` on it and wait for the app to close. */
async function quitsOn(last: (page: Page) => Promise<void>): Promise<void> {
  const launched = await launchApp({ envFile: PHASE_ENV })
  let closed = false
  const closing = launched.app.waitForEvent('close').then(() => {
    closed = true
  })
  try {
    const { page } = launched
    await expect(page.locator('#menu')).toBeVisible()
    await lightBar(page, 'QUIT APPLICATION')
    await tap(page, 'menuSelect')
    await expect(page.locator('#quitapp')).toBeVisible()
    await landed(page, 'reallyQuitApp')
    await last(page)
    // The app is gone: `window.api.quit` asked the main process to quit
    // (src/main/ipc.ts, `app:quit`), and nothing else closes it.
    await closing
    expect(launched.errors).toEqual([])
  } finally {
    if (!closed) await launched.app.close()
  }
}

test('YES on REALLY QUIT APP? quits the app', async () => {
  // exe: YES is action 1 to record 42, kind 19 — the frontend pump returns
  // the kind as the exit code and the app quits (0x4272F9).
  await quitsOn(async (page) => {
    expect(await selection(page, 'reallyQuitApp')).toBe(0)
    await tap(page, 'menuSelect')
  })
})

test('ESC on REALLY QUIT APP? quits the app too', async () => {
  // exe: 0x47ED11..0x47ED18 — ESC on record 43 navigates to record 42.
  await quitsOn((page) => tap(page, 'menuEscape'))
})
