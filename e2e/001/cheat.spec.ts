// PHASE 001 — CHEAT LEVEL SELECT, record 44 (ui/cheatLevelSelect.ts): what
// START MISSION opens for a team named NAUGHTY PIGS, and for no other name; and
// the name's 99 promotion points on the squad's board (#892).
// The list's rules are pinned in unit/cheatLevelSelect.spec.ts; this drives
// the screen the way a player reaches it, reads its words off the canvas, and
// follows SELECT into the mission chain and the save.

import fs, { existsSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { PHASE_ENV, SAVE_DIR } from '../launch'
import { expect, leaveBattle, test } from '../app'
import { passLoadingPig } from '../loadingPig'
import { tap } from '../controller'
import {
  FIRST_ARMY,
  TEST_TEAM,
  choose,
  goBack,
  labels,
  leaveSquad,
  lightRow,
  nameTeam,
  nudge,
  openSaveArmy,
  raiseCampaign,
  saveArmy,
  selection,
  squadStands
} from '../menu'
import { parse } from '../../src/lib/game/save'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** fetext 747, the name 0x42B1F0 compares the team's with. */
const NAUGHTY = 'NAUGHTY PIGS'

/** A new campaign under `name`, onto its squad, and START MISSION. */
async function startAs(page: Page, name: string): Promise<void> {
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await nameTeam(page, name)
  await expect(page.locator('#player')).toBeVisible()
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const pow = (window as unknown as { pow?: { playerScreen?: { flipping(): boolean } } }).pow
          return pow?.playerScreen ? pow.playerScreen.flipping() : true
        }),
      { message: 'the player screen is still driving in' }
    )
    .toBe(false)
  await tap(page, 'menuSelect')
}

/** The list has been built and its reel has come to rest on the pinned box. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const pow = (window as unknown as { pow?: { cheatLevelSelect?: { flipping(): boolean } } }).pow
          return pow?.cheatLevelSelect ? pow.cheatLevelSelect.flipping() : true
        }),
      { message: 'CHEAT LEVEL SELECT is still being built' }
    )
    .toBe(false)
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Kind 2's box `row` as the screen draws in it — cut at x 536 so the lamp's
 * blink (x 537) is never in it, the letters' 16 rows. */
const rowBox = (page: Page, row: number): Promise<Box> =>
  page.evaluate((i) => {
    const layout = (
      window as unknown as {
        pow: { screen: { layout: { cheat: { text: { rows: { x: number; y: number; width: number }[] } } } } }
      }
    ).pow.screen.layout.cheat
    const box = layout.text.rows[i]
    return { x: box.x, y: box.y, width: Math.min(box.width, 536 - box.x), height: 16 }
  }, row)

/** Every pixel of `box` on the cheat's canvas, packed RGB. */
const pixels = (page: Page, box: Box): Promise<number[]> =>
  page.evaluate((at) => {
    const element = document.getElementById('cheat-screen') as HTMLCanvasElement
    const context = element.getContext('2d')
    if (!context) throw new Error('cheat-screen has no 2d context')
    const data = context.getImageData(at.x, at.y, at.width, at.height).data
    const out: number[] = []
    for (let i = 0; i < data.length; i += 4) out.push((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
    return out
  }, box)

const differing = (a: number[], b: number[]): number => a.filter((pixel, i) => pixel !== b[i]).length

/** Where a box's middle is in the window, for the mouse. */
const clientPoint = (page: Page, box: Box): Promise<{ x: number; y: number }> =>
  page.evaluate((b) => {
    const canvas = document.getElementById('cheat-screen') as HTMLCanvasElement
    const rect = canvas.getBoundingClientRect()
    const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height)
    return {
      x: rect.left + (rect.width - canvas.width * scale) / 2 + (b.x + b.width / 2) * scale,
      y: rect.top + (rect.height - canvas.height * scale) / 2 + (b.y + b.height / 2) * scale
    }
  }, box)

/**
 * The position the campaign stands at, off the mission chain the list opened:
 * through the map and the briefing into the battle, out of it by the toolbar
 * to the squad, and the army saved, whose file says it.
 */
async function positionAfter(page: Page): Promise<number> {
  // A key on the pig map skips one phase of its three.
  const map = page.locator('#pigmap')
  for (let phase = 0; phase < 3 && (await map.isVisible()); phase++) await tap(page, 'menuSelect')
  await expect(page.locator('#briefing')).toBeVisible()
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const pow = (window as unknown as { pow?: { briefing?: { ready(): boolean } } }).pow
          return pow?.briefing ? pow.briefing.ready() : false
        }),
      { message: 'the briefing is still loading the level', timeout: 15_000 }
    )
    .toBe(true)
  await tap(page, 'menuSelect')
  await expect(page.locator('#battle')).toBeVisible()
  await leaveBattle(page)
  await expect(page.locator('#player')).toBeVisible()
  await saveArmy(page, 0)
  const army = parse(fs.readFileSync(path.join(SAVE_DIR, 'savearmy0.json'), 'utf-8'))
  if (army?.name !== NAUGHTY) throw new Error(`savearmy0 holds ${army?.name ?? 'no army'}, not ${NAUGHTY}`)
  return army.position
}

test('NAUGHTY PIGS gets the level select, and SELECT plays the lit mission', async ({ app }) => {
  const { page } = app
  await startAs(page, NAUGHTY)
  // exe: 0x42C11D..0x42C12A — the flag 0x42B1F0 raised sends START MISSION to
  // record 44, over PLAY TRAINING MISSION? at position 0.
  await expect(page.locator('#cheat')).toBeVisible()
  await expect(page.locator('#ask')).toBeHidden()

  // exe: 0x42D2AC + 0x427D96 — the list opens on the campaign's position, 0;
  // the lit item sits in box 3 (0x427D9F) and box 3 + item − cursor holds
  // each item within three of it (0x4291D8..0x42920C): nothing above CAMP.
  // The names are the raw map names in campaign order (0x429280, 0x4D17F0).
  await expect.poll(() => labels(page, 'cheatLevelSelect')).toEqual(['', '', '', 'CAMP', 'ESTU', 'ROAD', 'TRENCH'])
  expect(await selection(page, 'cheatLevelSelect')).toBe(0)
  await settled(page)
  const emptyTop = await pixels(page, await rowBox(page, 0))
  const campLit = await pixels(page, await rowBox(page, 3))

  // Three down: the WORDS move and the lit box does not.
  for (let i = 0; i < 3; i++) await nudge(page, 'menuDown', 'cheatLevelSelect')
  expect(await selection(page, 'cheatLevelSelect')).toBe(3)
  expect(await labels(page, 'cheatLevelSelect')).toEqual(['CAMP', 'ESTU', 'ROAD', 'TRENCH', 'DEVI', 'RUMBLE', 'ZULUS'])
  await settled(page)
  // The PAINT: box 0 was empty and now carries CAMP; box 3 carried CAMP and
  // now carries TRENCH. The canvas follows on the screen's next tick.
  await expect
    .poll(async () => differing(await pixels(page, await rowBox(page, 0)), emptyTop), { message: 'box 0 is written' })
    .toBeGreaterThan(20)
  expect(differing(await pixels(page, await rowBox(page, 3)), campLit), 'box 3 is rewritten').toBeGreaterThan(20)

  // exe: 0x42BC0C..0x42BC15, 0x41A2DE..0x41A2F7 — SELECT launches the lit
  // item and writes it into the campaign's position: TRENCH is position 3,
  // past the training ground, so the mission chain opens on the world map,
  // after the load screen (exe: 0x47E8CA).
  await tap(page, 'menuSelect')
  await passLoadingPig(page)
  await expect(page.locator('#pigmap')).toBeVisible()
  expect(await positionAfter(page)).toBe(3)

  expect(app.errors()).toEqual([])
})

test('any other name gets PLAY TRAINING MISSION?, not the list', async ({ app }) => {
  const { page } = app
  await startAs(page, TEST_TEAM)
  // exe: 0x42C10E..0x42C124 — no flag: position 0 asks record 39.
  await expect(page.locator('#ask')).toBeVisible()
  await expect(page.locator('#cheat')).toBeHidden()
  expect(app.errors()).toEqual([])
})

test('ESC on the list asks REALLY QUIT?, and NO comes back to it', async ({ app }) => {
  const { page } = app
  await startAs(page, NAUGHTY)
  await expect(page.locator('#cheat')).toBeVisible()
  await settled(page)
  await nudge(page, 'menuDown', 'cheatLevelSelect')
  // exe: 0x47ECE1 → 0x47ED73 — record 44's ESC opens record 24; its NO is the
  // back routine to the record the ESC left (0x42DE40 back-links it), whose
  // enter seeds the cursor from the position again (0x42D2AC).
  await tap(page, 'menuEscape')
  await expect(page.locator('#reallyquit')).toBeVisible()
  await choose(page, 'NO', 'reallyQuit')
  await expect(page.locator('#cheat')).toBeVisible()
  await expect.poll(() => selection(page, 'cheatLevelSelect')).toBe(0)
  expect(app.errors()).toEqual([])
})

test('the mouse works the list: the wheel scrolls it, a click plays the item', async ({ app }) => {
  const { page } = app
  await startAs(page, NAUGHTY)
  await expect(page.locator('#cheat')).toBeVisible()
  await settled(page)

  // The remake's pointer (docs/facts/menu.md): the wheel is UP and DOWN…
  const lit = await clientPoint(page, await rowBox(page, 3))
  await page.mouse.move(lit.x, lit.y)
  await page.mouse.wheel(0, 100)
  await expect.poll(() => selection(page, 'cheatLevelSelect')).toBe(1)
  await settled(page)

  // …and a click names the item under it — box 4 is ROAD, item 2 — which the
  // list walks to and plays.
  const road = await clientPoint(page, await rowBox(page, 4))
  expect((await labels(page, 'cheatLevelSelect'))[4]).toBe('ROAD')
  await page.mouse.click(road.x, road.y)
  await passLoadingPig(page)
  await expect(page.locator('#pigmap')).toBeVisible()
  await page.mouse.move(0, 0)
  expect(await positionAfter(page)).toBe(2)

  expect(app.errors()).toEqual([])
})

/** The points on the squad's board, once it stands. */
async function points(page: Page): Promise<string> {
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  return page.evaluate(() => {
    const pow = (window as unknown as { pow?: { playerScreen?: { board(): string[] } } }).pow
    if (!pow?.playerScreen) throw new Error('window.pow.playerScreen is missing')
    return pow.playerScreen.board()[0]
  })
}

const overlay = (page: Page, which: 'pigMenu' | 'careerPath'): Promise<boolean> =>
  page.evaluate((name) => {
    const hooks = (window as unknown as { pow?: Record<string, { open(): boolean } | undefined> }).pow?.[name]
    if (!hooks) throw new Error(`window.pow.${name} is missing`)
    return hooks.open()
  }, which)

/** The menu of pig `slot` up over the squad. */
async function openPig(page: Page, slot: number): Promise<void> {
  await lightRow(page, slot, 'playerScreen')
  await tap(page, 'menuSelect')
  await expect.poll(() => overlay(page, 'pigMenu')).toBe(true)
}

/** GRUNT `slot` onto its first career, for one point. */
async function promote(page: Page, slot: number): Promise<void> {
  await openPig(page, slot)
  await tap(page, 'menuSelect')
  await expect.poll(() => overlay(page, 'careerPath')).toBe(true)
  await tap(page, 'menuSelect')
  await expect.poll(() => overlay(page, 'careerPath')).toBe(false)
}

/** RENAME on pig `slot`: its name entry up. */
async function openRename(page: Page, slot: number): Promise<void> {
  await openPig(page, slot)
  await lightRow(page, 2, 'pigMenu')
  await tap(page, 'menuSelect')
  await expect(page.locator('#name')).toBeVisible()
}

test('#892 NAUGHTY PIGS stands on 99 points at every navigation to the squad', async ({ app }) => {
  // Seven ways back to the squad, a screen of slides each.
  test.setTimeout(90_000)
  const { page } = app
  const picture = (name: string): Promise<Buffer> =>
    page.locator('#player-screen').screenshot({ path: test.info().outputPath(`${name}.png`) })
  // exe: 0x42CEAD -> 0x42B24D — the squad's enter action, here after the new
  // team's name (0x42B19F).
  await raiseCampaign(page, NAUGHTY)
  expect(await points(page)).toBe('99')
  await picture('new-team')

  // exe: 0x42DBAA — CAREER PATH closing onto the squad compares nothing.
  await promote(page, 0)
  expect(await points(page)).toBe('98')
  await picture('promoted')

  // exe: 0x42DBB2 — the back routine onto the squad runs its enter action:
  // from the list START MISSION opened, from SAVE ARMY, from REALLY QUIT?'s NO.
  await lightRow(page, 8, 'playerScreen')
  await tap(page, 'menuSelect')
  await expect(page.locator('#cheat')).toBeVisible()
  await goBack(page, 'cheatLevelSelect')
  expect(await points(page), 'back from the list').toBe('99')
  await picture('back')

  await promote(page, 1)
  expect(await points(page)).toBe('98')
  await openSaveArmy(page)
  await goBack(page, 'saveScreen')
  expect(await points(page), 'back from SAVE ARMY').toBe('99')

  await promote(page, 2)
  expect(await points(page)).toBe('98')
  await tap(page, 'menuEscape')
  await expect(page.locator('#reallyquit')).toBeVisible()
  await choose(page, 'NO', 'reallyQuit')
  expect(await points(page), 'NO on REALLY QUIT?').toBe('99')

  // exe: 0x42B190 — a pig's name accepted compares the team's; given up, it is
  // an overlay closing.
  await promote(page, 3)
  await openRename(page, 3)
  await goBack(page, 'nameScreen')
  expect(await points(page), 'RENAME given up').toBe('98')
  await openRename(page, 3)
  await nameTeam(page, 'HAM')
  expect(await points(page), 'RENAME accepted').toBe('99')

  // exe: 0x42C41B, 0x42C420 — SAVE writes the team as it stands and then goes
  // to the squad; LOAD goes there too.
  await promote(page, 4)
  await saveArmy(page, 0)
  expect(parse(fs.readFileSync(path.join(SAVE_DIR, 'savearmy0.json'), 'utf-8'))?.tokens).toBe(98)
  expect(await points(page), 'after SAVE').toBe('99')
  await leaveSquad(page)
  await choose(page, 'ONE PLAYER')
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await choose(page, NAUGHTY, 'loadScreen')
  expect(await points(page), 'after LOAD').toBe('99')
  expect(app.errors()).toEqual([])
})
