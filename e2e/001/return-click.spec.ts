// PHASE 001 — RETURN'S CLICK, screen by screen (#817): which selects of the
// front end are followed by `click3`, and that the pad's never is. The rule and
// its level are `unit/returnClick.spec.ts`; this walks the drawn screens and
// reads what the front end's bank has played.
//
// `[exe]`: the disasm repo's `frontend/return-click.md` § Record by record.

import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { PHASE_ENV, SAVE_DIR } from '../launch'
import { tap } from '../controller'
import {
  FIRST_ARMY,
  TEST_TEAM,
  choose,
  goBack,
  labels,
  leaveSquad,
  lightBar,
  lightRow,
  nudge,
  selection,
  setSlots,
  sideOnScreen,
  squadStands,
  standing,
  values
} from '../menu'
import type { Screen } from '../menu'
import { newArmySettings } from '../../src/lib/game/armySettings'
import { newSquad } from '../../src/lib/game/roster'
import { newGame, serialise } from '../../src/lib/game/save'

test.beforeAll(() => {
  if (!fs.existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** The one bank of the front end, read off MULTI-PLAYER, which has it once it has
 * been opened: every test goes there and back first. */
test.beforeEach(async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await expect.poll(async () => (await heard(page)).length, { message: "the front end's bank never came" }).toBeGreaterThan(0)
  await goBack(page, 'multiPlayer')
  await expect(page.locator('#menu')).toBeVisible()
})

const heard = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { multiPlayer?: { heard(): string[] } } }).pow
    if (!pow?.multiPlayer) throw new Error('window.pow.multiPlayer is missing')
    return pow.multiPlayer.heard()
  })

/** Whether CONTROLLER SETUP's capture waits for a key, and whether it hears one. */
const setup = (page: Page, read: 'armed' | 'listening'): Promise<boolean> =>
  page.evaluate(
    (name) =>
      (window as unknown as { pow: { controllerSetup: Record<'armed' | 'listening', () => boolean> } }).pow.controllerSetup[name](),
    read
  )

/** Whether the pig menu stands over a side's PLAYER screen. */
const sidePigMenu = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as unknown as { pow: { sideScreen: { menu: { open(): boolean } } } }).pow.sideScreen.menu.open())

/** What the front end's bank plays over one press. The click is started before
 * the press's own call comes back, so nothing is waited for. */
async function sounds(page: Page, action: 'menuReturn' | 'menuSelect'): Promise<string[]> {
  const before = (await heard(page)).length
  await tap(page, action)
  return (await heard(page)).slice(before)
}

/** RETURN clicks, once. That the click follows the select's own sounds is the
 * unit spec's: here the screen's next tick can sound after it. */
async function clicks(page: Page, what: string): Promise<string[]> {
  const played = await sounds(page, 'menuReturn')
  expect(played.filter((name) => name === 'CLICK3'), `${what}: ${played.join(', ')}`).toHaveLength(1)
  return played
}

/** RETURN does not click; what it does play comes back. */
async function silent(page: Page, what: string): Promise<string[]> {
  const played = await sounds(page, 'menuReturn')
  expect(played, what).not.toContain('CLICK3')
  return played
}

/** The lit row chosen with RETURN once the screen stands. */
async function lit(page: Page, label: string, screen: Screen): Promise<void> {
  await lightBar(page, label, screen)
  await clicks(page, `${label} on ${screen}`)
}

test('R1 the pad selects without a sound, RETURN clicks: the main menu, OPTIONS and its three screens', async ({ app }) => {
  const { page } = app
  // exe: 0x4183AB..0x4183B3 — the pad's select drops the answer.
  await lightBar(page, 'OPTIONS')
  expect(await sounds(page, 'menuSelect')).not.toContain('CLICK3')
  await expect(page.locator('#options')).toBeVisible()
  await goBack(page, 'options')
  await expect(page.locator('#menu')).toBeVisible()

  // exe: 0x47EC51..0x47EC5D; records 1 and 2.
  await lit(page, 'OPTIONS', 'menu')
  await expect(page.locator('#options')).toBeVisible()

  // exe: record 20 — MODE is action 19, the other three rows 0 (0x42C593).
  await lit(page, 'AUDIO', 'options')
  await standing(page, 'volumeControl')
  await lightRow(page, 0, 'volumeControl')
  for (let step = 0; step < 3; step++) await clicks(page, 'MODE')
  for (const row of [1, 2, 3]) {
    await lightRow(page, row, 'volumeControl')
    await silent(page, `VOLUME CONTROL row ${row}`)
  }
  await page.locator('#options').screenshot({ path: test.info().outputPath('volume-control.png') })
  await goBack(page, 'volumeControl')
  await standing(page, 'options')

  // exe: record 41 — kind 15 answers 0 (0x42CB02..0x42CB15).
  await lit(page, 'CONTROLS', 'options')
  await expect(page.locator('#controls')).toBeVisible()
  await standing(page, 'controllerSetup')
  await silent(page, 'CONTROLLER SETUP')
  // The capture takes a physical key (docs/facts/input.md): FORWARD is given
  // the one it has, and the bindings stand as they were.
  const bound = await values(page, 'controllerSetup')
  expect([await selection(page, 'controllerSetup'), bound[0]]).toEqual([0, 'UP KEY'])
  await expect.poll(() => setup(page, 'listening')).toBe(true)
  await page.keyboard.press('ArrowUp')
  await expect.poll(() => setup(page, 'armed')).toBe(false)
  expect(await values(page, 'controllerSetup')).toEqual(bound)
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()

  // exe: record 45 — back along a navigation answers 1 (0x42DC54..0x42DC61).
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await lit(page, 'CREDITS', 'options')
  await expect(page.locator('#credits')).toBeVisible()
  await clicks(page, 'CREDITS')
  await expect(page.locator('#options')).toBeVisible()
  await goBack(page, 'options')
  await expect(page.locator('#menu')).toBeVisible()

  // exe: records 0, 24 and 43 — NO clicks as YES does.
  await lit(page, 'QUIT APPLICATION', 'menu')
  await expect(page.locator('#quitapp')).toBeVisible()
  await lit(page, 'NO', 'reallyQuitApp')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('R1 NEW GAME to SAVE ARMY: only an accepted name clicks, and a swap is its steam alone', async ({ app }) => {
  const { page } = app
  await lit(page, 'ONE PLAYER', 'menu')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await lit(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  // exe: record 3, action 6 → 1.
  await lit(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await standing(page, 'nameScreen')

  // exe: 0x42B0C2..0x42B0C8 — a letter, and ENTER on nothing, answer 0. The
  // grid opens on OK, a step left of the third row.
  await tap(page, 'menuRight')
  expect(await selection(page, 'nameScreen')).toBe(20)
  await silent(page, 'a letter')
  await page.locator('#name').screenshot({ path: test.info().outputPath('name.png') })
  // The keys' column is a step back; DELETE is the top of its three.
  await tap(page, 'menuLeft')
  await tap(page, 'menuUp')
  await tap(page, 'menuUp')
  expect(await selection(page, 'nameScreen')).toBe(42)
  await silent(page, 'DELETE')
  while ((await selection(page, 'nameScreen')) !== 44) await tap(page, 'menuDown')
  expect(await silent(page, 'ENTER on no name')).toEqual(['CLICK1', 'CRUNCH'])
  await expect(page.locator('#name')).toBeVisible()
  // exe: 0x42B0FE — a name accepted answers 1.
  await page.evaluate((name) => {
    const pow = (window as unknown as { pow: { nameScreen: { type(c: string): void } } }).pow
    for (const character of name) pow.nameScreen.type(character)
  }, TEST_TEAM)
  await clicks(page, 'a name accepted')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)

  // exe: record 12 — a pig row, action 7; record 19 — a GRUNT too poor, 0
  // (0x42BE7A); SWAP POSITION, 0 (0x42C829); the second pick, 7.
  await lightRow(page, 0, 'playerScreen')
  await clicks(page, 'a pig')
  await standing(page, 'pigMenu')
  await page.locator('#player').screenshot({ path: test.info().outputPath('pig-menu.png') })
  expect(await silent(page, 'PROMOTE refused')).toContain('CRUNCH')
  await nudge(page, 'menuDown', 'pigMenu')
  expect(await silent(page, 'SWAP POSITION')).toContain('STEAM1')
  await squadStands(page)
  await nudge(page, 'menuDown', 'playerScreen')
  await clicks(page, 'the second pig of a swap')

  // exe: SAVE TEAM, action 1; record 21, action 25.
  await lit(page, 'SAVE TEAM', 'playerScreen')
  await expect(page.locator('#save')).toBeVisible()
  await standing(page, 'saveScreen')
  await clicks(page, 'a slot of SAVE ARMY')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  await tap(page, 'menuEscape')
  await expect(page.locator('#reallyquit')).toBeVisible()
  await lit(page, 'YES', 'reallyQuit')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('R1 LOAD GAME and CAREER PATH: the career chosen is its Promo alone', async ({ app }) => {
  const { page } = app
  const rich = {
    ...newGame('RICHER', 0, newSquad(['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY'], [0, 1, 2, 3, 4, 5, 6, 7], 0), new Date().toISOString()),
    tokens: 1,
    // No promotion hint: it would move the light (lib/game/promotionHint.ts).
    careerChosen: true
  }
  fs.mkdirSync(SAVE_DIR, { recursive: true })
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy6.json'), serialise(rich, newArmySettings()))

  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await lit(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  // exe: record 10, action 26 → 1.
  await lit(page, 'RICHER', 'loadScreen')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  await lightRow(page, 0, 'playerScreen')
  await clicks(page, 'a pig')
  await standing(page, 'pigMenu')
  // exe: 0x42BE87 — four ways, affordable: the action 3.
  await clicks(page, 'PROMOTE to CAREER PATH')
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: { careerPath: { open(): boolean } } }).pow.careerPath.open()))
    .toBe(true)
  await page.locator('#player').screenshot({ path: test.info().outputPath('career-path.png') })
  // exe: 0x42C631 — Promo at 80; closing an overlay answers 0 (0x42DC47).
  expect(await silent(page, 'a career')).toContain('PROMO')
  await squadStands(page)
  await leaveSquad(page)
  expect(app.errors()).toEqual([])
})

test('R1 MULTI-PLAYER to the sides: a refused DONE is its Crunch alone', async ({ app }) => {
  const { page } = app
  await lit(page, 'MULTI-PLAYER', 'menu')
  await expect(page.locator('#multiplayer')).toBeVisible()
  // exe: record 16 — a TEAM row, 19; DONE refused, 0 (0x42C08D..0x42C0A1).
  await lightRow(page, 0, 'multiPlayer')
  expect((await clicks(page, 'a TEAM row')).slice(0, 3)).toEqual(['INDU006', 'INDU037', 'CLICK3'])
  await setSlots(page, ['PLAYER', 'OFF', 'OFF', 'OFF'])
  await lightRow(page, 4, 'multiPlayer')
  expect(await silent(page, 'DONE refused')).toContain('CRUNCH')
  await page.locator('#multiplayer').screenshot({ path: test.info().outputPath('multi-player.png') })
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await lit(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()

  // exe: record 17, any row 19 (0x42CAD7); record 28, action 24; record 31, 1.
  await lit(page, 'LEVEL SETUP', 'levelSelect')
  await clicks(page, 'a row of FIELD CONDITIONS')
  await tap(page, 'menuBack')
  await lit(page, 'DEATH MATCH', 'levelSelect')
  await lit(page, (await labels(page, 'levelSelect'))[0], 'levelSelect')
  await expect(page.locator('#sides')).toBeVisible()

  // exe: record 34 — CHANGE TEAM 19, CHANGE RANKS 23, NEXT PLAYER 11.
  await standing(page, 'sideScreen')
  await page.locator('#sides').screenshot({ path: test.info().outputPath('side.png') })
  await lit(page, 'CHANGE TEAM', 'sideScreen')
  await lit(page, 'CHANGE RANKS', 'sideScreen')
  // CHANGE RANKS lights the first pig; BACK lights NEXT PLAYER again.
  await clicks(page, "a side's pig")
  await standing(page, 'sideScreen')
  await tap(page, 'menuBack')
  await expect.poll(() => sidePigMenu(page), { message: 'the pig menu never closed' }).toBe(false)
  await tap(page, 'menuBack')
  await lit(page, 'NEXT PLAYER', 'sideScreen')
  await expect.poll(() => sideOnScreen(page)).toBe(1)
  await standing(page, 'sideScreen')
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
