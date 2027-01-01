// PHASE 001 — #1326 R2: the squad screen with no army made since the launch, come
// to by the one road there is, and that its empty slots are painted. Which row is
// lit and what the slots say is unit/litRow.spec.ts; the links are
// unit/backLinks.spec.ts.
//
// `[exe]` `frontend/squad-without-army.md` and `frontend/confirm-box.md` in the
// disasm repo.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { tap } from '../controller'
import { choose, goBack, labels, lightRow, selection, squadStands, standing } from '../menu'

/** The sharp edges in each slot's box, slot by slot: neighbours on a line a
 * quarter of white apart. The headstone's RIP is full of them; the steam that
 * drifts over the slots is smooth and has none. `across` moves the boxes. */
const edges = (page: Page, across = 0): Promise<number[]> =>
  page.evaluate((by) => {
    const canvas = document.getElementById('player-screen') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('the squad screen has no context')
    const width = 20
    return Array.from({ length: 8 }, (_, slot) => {
      const x = slot < 5 ? 81 : 539
      const y = Math.trunc(((169 + 125 * (slot % 5)) * 480) / 820) - 2
      const { data } = context.getImageData(x + by, y, width, 24)
      const light = (at: number): number => (data[at * 4] + data[at * 4 + 1] + data[at * 4 + 2]) / 3
      let sharp = 0
      for (let at = 1; at < width * 24; at++) if (at % width > 0 && Math.abs(light(at) - light(at - 1)) > 64) sharp++
      return sharp
    })
  }, across)

const heard = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { pow: { multiPlayer: { heard(): string[] } } }).pow.multiPlayer.heard())

test('#1326 R1 R2 LOAD GAME, ESC, BACKSPACE, NO: the squad with no army, a headstone in each slot', async ({ app }) => {
  const { page } = app
  // As after a launch: no army made or loaded.
  await page.reload()
  await expect(page.locator('#menu')).toBeVisible()
  // The front end's bank is read off MULTI-PLAYER once that has been opened.
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await expect.poll(async () => (await heard(page)).length).toBeGreaterThan(0)
  await goBack(page, 'multiPlayer')
  await expect(page.locator('#menu')).toBeVisible()

  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  await goBack(page, 'menu')
  // exe: 0x42DB12..0x42DB5C.
  await expect(page.locator('#reallyquit')).toBeVisible()
  await standing(page, 'reallyQuit')
  await choose(page, 'NO', 'reallyQuit')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  expect(await labels(page, 'playerScreen')).toEqual([...Array(8).fill(''), 'START MISSION', 'SAVE TEAM'])

  await page.screenshot({ path: 'test-results/squad-without-army.png' })

  // exe: 0x42A63B..0x42A66C — the headstone at raw (130 + 733 a column, 169 +
  // 125 a row), two above its line: the screen's x 81 and 539.
  const stones = await edges(page)
  const beside = await edges(page, -20)
  for (const [slot, sharp] of stones.entries()) expect(sharp, `slot ${slot}`).toBeGreaterThan(40)
  for (const [slot, sharp] of beside.entries()) expect(sharp, `beside slot ${slot}`).toBeLessThan(40)

  // exe: 0x42BC83, 0x42BC97..0x42BCA6 — SELECT on an empty slot only clicks.
  await lightRow(page, 0, 'playerScreen')
  const before = (await heard(page)).length
  await tap(page, 'menuReturn')
  expect((await heard(page)).slice(before)).toEqual(['INDU037', 'CLICK3'])
  expect(await selection(page, 'playerScreen')).toBe(0)

  // exe: 0x42DB6D..0x42DB80, and 0x42C10E at position 0.
  await goBack(page, 'playerScreen')
  await expect(page.locator('#surequit')).toBeVisible()
  await standing(page, 'sureQuit')
  await choose(page, 'NO', 'sureQuit')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  expect(await selection(page, 'playerScreen')).toBe(0)
  await choose(page, 'START MISSION', 'playerScreen')
  await expect(page.locator('#ask')).toBeVisible()
  expect(app.errors()).toEqual([])
})
