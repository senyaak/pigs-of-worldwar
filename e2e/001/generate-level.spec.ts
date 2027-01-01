// PHASE 001 — GENERATE's RANDOM GENERATED LEVEL, record 29, CUSTOM LEVEL
// OPTIONS, record 46, and ENTER THE LEVEL CODE, record 11, reached the way a
// player comes, and a battle on a generated level (issue #545).
//
// The rules are pinned headless (unit/generateLevel.spec.ts); this is what the
// player sees and where the keys lead. The notes are `frontend/level-code.md`
// and `frontend/custom-generated-level.md` in the disasm repo.

import { existsSync } from 'node:fs'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, leaveBattle, test } from '../app'
import { tap } from '../controller'
import { choose, goBack, labels, lightBar, nameTeam, openGenerate, passSides, selection, sideOnScreen, standing } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

type Pow = {
  levelSelect?: { focus(): string; values(): (string | null)[] }
  map(): string
  debug: { squads(): { name: string; pigs: unknown[] }[] }
}

const focus = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.levelSelect?.focus())
const values = (page: Page): Promise<(string | null)[] | undefined> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.levelSelect?.values())

/** BACK from the first side's PLAYER screen is RANDOM GENERATED LEVEL, the
 * cursor in it on `item`, the one the level was chosen by. */
async function backToSix(page: Page, item: string): Promise<void> {
  await goBack(page, 'sideScreen')
  await expect(page.locator('#levelselect')).toBeVisible()
  // exe: 0x42DA8F..0x42DAD2 — record 29 for a generated level; 0x42A3F1..
  // 0x42A440 — record 28 behind it.
  await expect.poll(() => focus(page)).toBe('generate')
  expect(await labels(page, 'levelSelect')).toEqual(SIX)
  // No row is written on the way back (0x42D790, read whole).
  expect(SIX[await selection(page, 'levelSelect')]).toBe(item)
  await standing(page, 'levelSelect')
}

/** Off the six items to the main menu, where the next test starts. */
async function leaveSix(page: Page): Promise<void> {
  await tap(page, 'menuEscape')
  await expect.poll(() => focus(page)).toBe('items')
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
}

/** exe: frontend/menus.js record 29 — fetext 113..118. */
const SIX = ['SURVIVAL-CUSTOM', 'SURVIVAL-RANDOM', 'SURVIVAL-CODE', 'DEATHMATCH-CUSTOM', 'DEATHMATCH-RANDOM', 'DEATHMATCH-CODE']

test('R1 GENERATE opens RANDOM GENERATED LEVEL\'s six items; R2 RANDOM starts a battle on a generated level', async ({ app }) => {
  const { page } = app
  await openGenerate(page)
  // exe: 0x42C890..0x42C8A9 — SELECT goes into the record beside GENERATE.
  await tap(page, 'menuSelect')
  await expect.poll(() => focus(page)).toBe('generate')
  await expect.poll(() => labels(page, 'levelSelect')).toEqual(SIX)
  await lightBar(page, 'SURVIVAL-RANDOM', 'levelSelect')
  await page.screenshot({ path: 'test-results/generate-six-items.png' })

  // exe: 0x42BEC0..0x42BECD — a fresh code, then the PLAYER screens.
  await tap(page, 'menuSelect')
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 30_000 })
  // exe: 0x41A4F3..0x41A4FD — the map is the set's, 0x35 + ground.
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map())).toMatch(/^GEN(SNOW|DESRT|BRACK|MUD|CHALK|LAVA)$/)
  const squads = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.squads())
  // exe: 0x4A68D0 — every side that was set up, its pigs dropped.
  expect(squads.length).toBe(2)
  for (const squad of squads) expect(squad.pigs.length).toBeGreaterThan(0)
  // The picture waits for nothing: on a generated level the pigs are down
  // where they were dropped by the battle's first step (docs/facts/generated-level.md).
  await page.screenshot({ path: 'test-results/generate-random-battle.png' })
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('R2 CUSTOM opens CUSTOM LEVEL OPTIONS: nine rows, the sides step a value; BACK leaves it beside GENERATE', async ({ app }) => {
  const { page } = app
  await openGenerate(page)
  await tap(page, 'menuSelect')
  await choose(page, 'SURVIVAL-CUSTOM', 'levelSelect')
  // exe: 0x42D2D0..0x42D2D6 — record 46, on its first row.
  await expect.poll(() => focus(page)).toBe('custom')
  await expect.poll(async () => (await labels(page, 'levelSelect')).length).toBe(9)
  // exe: custom-generated-level.md § The rows — fetext 276.. and the cold
  // start's values (0x41A9DF..0x41AA01, 0x41AB1B, 0x41AAB1).
  await lightBar(page, 'LANDMASS', 'levelSelect')
  // THEME is the last code's set once a code's level was played in this app
  // (0x41A756), so it is any of the six.
  const THEME = expect.stringMatching(/^(SNOWY|DESERT|BRACKEN|MUDDY|CHALKY|POISON)$/)
  expect(await values(page)).toEqual(['SOME', THEME, 'SOME', 'HIGH', 'SOME', 'OFF', 'SUNNY', 'SOME', null])
  // exe: 0x42AADF — RIGHT steps the lit row by one: LANDMASS SOME → LOTS (291).
  await tap(page, 'menuRight')
  await expect.poll(async () => (await values(page))?.[0]).toBe('LOTS')
  await page.screenshot({ path: 'test-results/generate-custom-options.png' })
  // exe: [rec46+0x28] = 28 (0x42D9A2) — BACK to the items; SELECT on GENERATE
  // goes back into record 46.
  await goBack(page, 'levelSelect')
  await expect.poll(() => focus(page)).toBe('items')
  await tap(page, 'menuSelect')
  await expect.poll(() => focus(page)).toBe('custom')
  await tap(page, 'menuEscape')
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('R2 CODE opens ENTER THE LEVEL CODE; OK at once is refused, BACK with nothing typed returns to the level select', async ({ app }) => {
  const { page } = app
  await openGenerate(page)
  await tap(page, 'menuSelect')
  await choose(page, 'DEATHMATCH-CODE', 'levelSelect')
  await expect(page.locator('#name')).toBeVisible()
  // exe: record 11's title, fetext 47.
  await expect.poll(() => labels(page, 'nameScreen')).toEqual(['ENTER THE LEVEL CODE'])
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: { nameScreen: { flipping(): boolean } } }).pow.nameScreen.flipping()))
    .toBe(false)
  await page.screenshot({ path: 'test-results/generate-code-entry.png' })
  // exe: 0x42CE8C, 0x42B03B..0x42B050 — a code has no old name to keep, so the
  // OK the cursor opens on is refused.
  expect(await selection(page, 'nameScreen')).toBe(44)
  await tap(page, 'menuSelect')
  await standing(page, 'nameScreen')
  await expect(page.locator('#name')).toBeVisible()
  await goBack(page, 'nameScreen')
  await expect(page.locator('#levelselect')).toBeVisible()
  // exe: frontend/generate-cursor.md § Record 29 — record 29 arrives again,
  // record 28 behind it lit on GENERATE (0x42A3C0..0x42A432).
  await expect.poll(() => focus(page)).toBe('generate')
  await expect.poll(() => labels(page, 'levelSelect')).toEqual(SIX)
  await tap(page, 'menuEscape')
  await expect.poll(() => focus(page)).toBe('items')
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('#925 R1 BACK from the PLAYER screen after RANDOM is RANDOM GENERATED LEVEL, the second side\'s BACK the first side\'s screen', async ({ app }) => {
  const { page } = app
  await openGenerate(page)
  await tap(page, 'menuSelect')

  // RANDOM. The second side's BACK is the first side's screen (0x42DA3A..
  // 0x42DA6C), whose BACK leaves.
  await choose(page, 'DEATHMATCH-RANDOM', 'levelSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await standing(page, 'sideScreen')
  await tap(page, 'menuSelect')
  await expect.poll(() => sideOnScreen(page)).toBe(1)
  await goBack(page, 'sideScreen')
  await expect.poll(() => sideOnScreen(page)).toBe(0)
  await backToSix(page, 'DEATHMATCH-RANDOM')
  await page.screenshot({ path: 'test-results/back-after-random.png' })
  await leaveSix(page)
  expect(app.errors()).toEqual([])
})

test('#925 R1 BACK from the PLAYER screen after CODE is RANDOM GENERATED LEVEL, and the entry opens empty again', async ({ app }) => {
  const { page } = app
  await openGenerate(page)
  await tap(page, 'menuSelect')
  // CODE: the code typed is on none of the screens on the way back, and the
  // entry opens empty again (0x42CE6C..0x42CE9E).
  await choose(page, 'SURVIVAL-CODE', 'levelSelect')
  await expect(page.locator('#name')).toBeVisible()
  await nameTeam(page, 'MUDLEVELCDX')
  await expect(page.locator('#sides')).toBeVisible()
  await backToSix(page, 'SURVIVAL-CODE')
  await page.screenshot({ path: 'test-results/back-after-code.png' })
  await tap(page, 'menuSelect')
  await expect(page.locator('#name')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { pow: { nameScreen: { typed(): string } } }).pow.nameScreen.typed())).toBe('')
  await goBack(page, 'nameScreen')
  await expect.poll(() => focus(page)).toBe('generate')
  await leaveSix(page)
  expect(app.errors()).toEqual([])
})

/** Into CUSTOM LEVEL OPTIONS from the six items. */
async function openOptions(page: Page): Promise<void> {
  await choose(page, 'SURVIVAL-CUSTOM', 'levelSelect')
  await expect.poll(() => focus(page)).toBe('custom')
  await standing(page, 'levelSelect')
}

/** The code of a MUDDY level typed, up to the first side's PLAYER screen. */
async function typeMuddy(page: Page): Promise<void> {
  await choose(page, 'SURVIVAL-CODE', 'levelSelect')
  await expect(page.locator('#name')).toBeVisible()
  await nameTeam(page, 'MUDLEVELCDX')
  await expect(page.locator('#sides')).toBeVisible()
}

/** Off the main menu to the six items, THEME standing on another ground than
 * MUDDY; the options' values. */
async function withoutMuddy(page: Page): ReturnType<typeof values> {
  await openGenerate(page)
  await tap(page, 'menuSelect')
  await openOptions(page)
  // THEME off MUDDY, whatever was played in this app before.
  await lightBar(page, 'THEME', 'levelSelect')
  if ((await values(page))?.[1] === 'MUDDY') await tap(page, 'menuRight')
  await expect.poll(async () => (await values(page))?.[1]).not.toBe('MUDDY')
  const before = await values(page)
  // The way back to the six items is through a level: GENERATE, and BACK.
  await choose(page, 'GENERATE', 'levelSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await backToSix(page, 'SURVIVAL-CUSTOM')
  return before
}

test('#925 THEME is as it stood after BACK from a code\'s level', async ({ app }) => {
  const { page } = app
  const before = await withoutMuddy(page)
  // exe: 0x42731A — the launch is START GAME's: BACK before it writes no row.
  await typeMuddy(page)
  await backToSix(page, 'SURVIVAL-CODE')
  await openOptions(page)
  expect(await values(page)).toEqual(before)
  await choose(page, 'GENERATE', 'levelSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await backToSix(page, 'SURVIVAL-CUSTOM')
  await leaveSix(page)
  expect(app.errors()).toEqual([])
})

test('#925 THEME is the code\'s set once its level was launched', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  const before = await withoutMuddy(page)
  await typeMuddy(page)
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 30_000 })
  await leaveBattle(page)
  await openGenerate(page)
  await tap(page, 'menuSelect')
  await openOptions(page)
  // measured: 'MUDLEVELCDX' is set 3. exe: 0x41A756 — written into THEME's
  // state; the other rows stand.
  expect(await values(page)).toEqual(before?.map((value, row) => (row === 1 ? 'MUDDY' : value)))
  await leaveSix(page)
  expect(app.errors()).toEqual([])
})

test('#925 R1 BACK from the PLAYER screen after CUSTOM\'s GENERATE is RANDOM GENERATED LEVEL, the options\' rows kept', async ({ app }) => {
  const { page } = app
  await openGenerate(page)
  await tap(page, 'menuSelect')
  // CUSTOM's GENERATE: the six items too, not CUSTOM LEVEL OPTIONS, whose rows
  // stand when it is opened again.
  await choose(page, 'SURVIVAL-CUSTOM', 'levelSelect')
  await expect.poll(() => focus(page)).toBe('custom')
  await lightBar(page, 'HEIGHT', 'levelSelect')
  const height = (await values(page))?.[3]
  await tap(page, 'menuRight')
  await expect.poll(async () => (await values(page))?.[3]).not.toBe(height)
  const rows = await values(page)
  await choose(page, 'GENERATE', 'levelSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await backToSix(page, 'SURVIVAL-CUSTOM')
  await page.screenshot({ path: 'test-results/back-after-custom.png' })
  await tap(page, 'menuSelect')
  await expect.poll(() => focus(page)).toBe('custom')
  // exe: 0x42D2D0..0x42D2D6 — on its first row.
  expect(await selection(page, 'levelSelect')).toBe(0)
  expect(await values(page)).toEqual(rows)
  await choose(page, 'GENERATE', 'levelSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await backToSix(page, 'SURVIVAL-CUSTOM')
  await leaveSix(page)
  expect(app.errors()).toEqual([])
})

test('#925 R1 a listed level picked after BACK from a generated one plays as listed', async ({ app }) => {
  const { page } = app
  await openGenerate(page)
  await tap(page, 'menuSelect')
  await choose(page, 'SURVIVAL-RANDOM', 'levelSelect')
  await expect(page.locator('#sides')).toBeVisible()
  await backToSix(page, 'SURVIVAL-RANDOM')

  // exe: 0x42D107 — the level source is 0 again: BACK to the items, lit on
  // GENERATE, and a level off a list is that level.
  await goBack(page, 'levelSelect')
  await expect.poll(() => focus(page)).toBe('items')
  expect((await labels(page, 'levelSelect'))[await selection(page, 'levelSelect')]).toBe('GENERATE')
  await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
  await choose(page, 'PLAY PEN', 'levelSelect')
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 30_000 })
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map())).toBe('PLAY1')
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
