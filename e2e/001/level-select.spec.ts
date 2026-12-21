// PHASE 001 — MULTI-PLAYER SELECT LEVEL, record 28, and the level list beside
// it, record 31 (ui/levelSelect.ts), read off the CANVAS.
//
// The rules are pinned headless (unit/levelSelect.spec.ts,
// unit/skirmishLevels.spec.ts); this is what the player sees and where the
// keys lead. The places are `frontend/level-select-drawing.md`'s in the disasm
// repo.

import { existsSync } from 'node:fs'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, leaveBattle, test } from '../app'
import { tap } from '../controller'
import { choose, goBack, labels, lightBar, opens, passSides, selection, setSlots, startSkirmish } from '../menu'
import type { BattleResults } from '../../src/lib/game/battleResults'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

interface Box {
  x: number
  y: number
  width: number
  height: number
}

type Pow = {
  levelSelect?: { open(sides: number): void; focus(): string }
  map(): string
  results?: { open(page: string, results: BattleResults): Promise<void> }
}

/** Every box of `boxes` on the level select's canvas, packed RGB. */
const read = (page: Page, boxes: Box[]): Promise<number[][]> =>
  page.evaluate((wanted) => {
    const canvas = document.getElementById('level-screen') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('level-screen has no 2d context')
    return wanted.map((box) => {
      const data = context.getImageData(box.x, box.y, box.width, box.height).data
      const out: number[] = []
      for (let i = 0; i < data.length; i += 4) out.push((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
      return out
    })
  }, boxes)

const differing = (a: number[], b: number[]): number => a.filter((pixel, i) => pixel !== b[i]).length

/** How bright the brightest letters of a read are: the mean of its hundred
 * highest pixels, 0..255. The three atlases are three brightnesses. */
const brightness = (pixels: number[]): number => {
  const light = pixels.map((rgb) => ((rgb >> 16) + ((rgb >> 8) & 255) + (rgb & 255)) / 3).sort((a, b) => b - a)
  return light.slice(0, 100).reduce((sum, one) => sum + one, 0) / 100
}

/** exe: the item boxes, 0x4C1728 — kind 20's six and kind 21's ten, 16 rows of
 * letters. */
const itemBoxes: Box[] = [141, 187, 234, 280, 324, 389].map((y) => ({ x: 130, y, width: 146, height: 16 }))
const listBoxes: Box[] = [150, 175, 200, 227, 252, 278, 303, 329, 355, 381].map((y) => ({ x: 364, y, width: 146, height: 16 }))
/** exe: 0x41E635..0x41E6A0 — the marker `lselpc2` at x 303, 46 a row from 130,
 * the last 18 lower. */
const markers: Box[] = [0, 1, 2, 3, 4, 5].map((row) => ({ x: 303, y: 130 + 46 * row + (row === 5 ? 18 : 0), width: 25, height: 41 }))

const focus = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.levelSelect?.focus())

/** The way a player comes: MAIN MENU, MULTI-PLAYER, two players' slots, DONE. */
async function openByDone(page: Page): Promise<void> {
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
}

/** The level select up for a game of `sides`, past MULTI-PLAYER. */
async function openFor(page: Page, sides: number): Promise<void> {
  await page.evaluate((n) => (window as unknown as { pow: Pow }).pow.levelSelect?.open(n), sides)
  await expect(page.locator('#levelselect')).toBeVisible()
  await lightBar(page, 'SURVIVAL-NOVICE', 'levelSelect')
}

test('R1 DONE opens the six items, the marker beside the lit one, its list in the dark beside them', async ({ app }) => {
  const { page } = app
  await openByDone(page)
  await expect(page.locator('#multiplayer')).toBeHidden()
  // exe: frontend/menus.js, record 28 — fetext 106..111.
  await expect
    .poll(() => labels(page, 'levelSelect'))
    .toEqual(['SURVIVAL-NOVICE', 'SURVIVAL-EXPERT', 'SURVIVAL-STRATEGY', 'DEATH MATCH', 'GENERATE', 'LEVEL SETUP'])
  await lightBar(page, 'SURVIVAL-NOVICE', 'levelSelect')
  const first = await read(page, [...markers, ...itemBoxes])
  const novice = await read(page, listBoxes)

  await lightBar(page, 'SURVIVAL-EXPERT', 'levelSelect')
  const second = await read(page, [...markers, ...itemBoxes])
  const expert = await read(page, listBoxes)
  // exe: 0x41E579..0x41E726 — the marker stands beside the lit row: moving the
  // light from row 0 to row 1 changes those two places and no other.
  const moved = markers.map((_, row) => differing(first[row], second[row]) > 100)
  expect(moved, 'where the marker moved').toEqual([true, true, false, false, false, false])
  // exe: 0x4298F8..0x429961 — the lit item light, the others plain.
  expect(brightness(first[6])).toBeGreaterThan(brightness(second[6]) + 10)
  expect(brightness(second[7])).toBeGreaterThan(brightness(first[7]) + 10)
  // exe: 0x42823B..0x42826E, 0x428271..0x4282BC — the lit item's list stands
  // beside the items before anything is chosen: ten names after six.
  for (let row = 0; row < 10; row++) {
    expect(differing(novice[row], expert[row]), `list row ${row} changed with the item`).toBeGreaterThan(20)
  }
  expect(await focus(page)).toBe('items')
  await page.screenshot({ path: 'test-results/level-select-items.png' })
  expect(app.errors()).toEqual([])
})

test('R2 SURVIVAL-NOVICE opens its list; the lit level is the battle s map', async ({ app }) => {
  const { page } = app
  await openByDone(page)
  await lightBar(page, 'SURVIVAL-NOVICE', 'levelSelect')
  const before = await read(page, [...itemBoxes, ...listBoxes])
  await tap(page, 'menuSelect')
  expect(await focus(page)).toBe('list')
  // exe: 0x4D2B10 — the six names of list 0, then four blanks (fetext 0x2CF).
  expect((await labels(page, 'levelSelect')).map((name) => name.trim())).toEqual([
    'PLAY PEN', 'DUVET FUN', 'PIGS IN SPACE', 'SKULDUGGERY', "PIGIN' HELL", 'GRAVEYARD SHIFT', '', '', '', ''
  ])
  await lightBar(page, 'DUVET FUN', 'levelSelect')
  const after = await read(page, [...itemBoxes, ...listBoxes])
  // exe: 0x4298F8..0x429961 — every item goes dark while the cursor is in the
  // list; 0x429964..0x4299A8 — there the lit row is light and the rest plain.
  for (let row = 0; row < 6; row++) {
    expect(brightness(before[row]), `item ${row} went dark`).toBeGreaterThan(brightness(after[row]) + 10)
  }
  expect(brightness(after[6 + 1])).toBeGreaterThan(brightness(after[6 + 0]) + 10)
  expect(brightness(after[6 + 0])).toBeGreaterThan(brightness(before[6 + 0]) + 10)
  await page.screenshot({ path: 'test-results/level-select-list.png' })

  // exe: 0x4282FB..0x428469 — up off the first row skips the four blanks.
  await lightBar(page, 'PLAY PEN', 'levelSelect')
  await tap(page, 'menuUp')
  expect(await selection(page, 'levelSelect')).toBe(5)
  await lightBar(page, 'PIGS IN SPACE', 'levelSelect')
  const begun = await opens(page)
  // Two presses: the first leaves the screen, the second finds it leaving.
  await tap(page, 'menuSelect')
  await tap(page, 'menuSelect')
  // The two sides' PLAYER screens, then the battle (frontend/multi-player-setup.md).
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 15_000 })
  expect(await opens(page), 'battles the two presses began').toBe(begun + 1)
  // exe: 0x42CA07..0x42CAB0 — row 2's path, L\LUNAR1.
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map())).toBe('LUNAR1')
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('R3 LEVEL SETUP puts the cursor in FIELD CONDITIONS; ESC leaves a list, then the screen', async ({ app }) => {
  const { page } = app
  await openFor(page, 2)
  // exe: 0x42C890..0x42C8A9 — record 17 beside LEVEL SETUP takes the cursor
  // (e2e/001/field-conditions.spec.ts has its rows); GENERATE's record 29 is
  // e2e/001/generate-level.spec.ts's.
  await choose(page, 'LEVEL SETUP', 'levelSelect')
  await expect.poll(() => focus(page)).toBe('field')
  await tap(page, 'menuEscape')
  await expect.poll(() => focus(page)).toBe('items')
  expect(await selection(page, 'levelSelect')).toBe(5)
  await choose(page, 'DEATH MATCH', 'levelSelect')
  expect(await focus(page)).toBe('list')
  expect((await labels(page, 'levelSelect'))[0]).toBe('ICE-FLOW')
  // exe: 0x42D9A2..0x42D9B1 — out of the list onto the item it belongs to.
  await tap(page, 'menuEscape')
  expect(await focus(page)).toBe('items')
  expect(await selection(page, 'levelSelect')).toBe(3)
  await expect(page.locator('#levelselect')).toBeVisible()
  // exe: 0x47ED2B..0x47ED5F — and on the items ESC is the MAIN MENU.
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('BACKSPACE leaves the list too, then goes back to MULTI-PLAYER, and from there to the menu', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'DEATH MATCH', 'levelSelect')
  expect(await focus(page)).toBe('list')
  // exe: 0x42D9A2..0x42D9B6 — record 31's back hands the cursor to record 28.
  await goBack(page, 'levelSelect')
  expect(await focus(page)).toBe('items')
  // exe: 0x42DB93 — then the back link, the record DONE was pressed on.
  await goBack(page, 'levelSelect')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await goBack(page, 'multiPlayer')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('R4 with three sides the levels for two are dark and the cursor jumps them', async ({ app }) => {
  const { page } = app
  await openFor(page, 3)
  await choose(page, 'SURVIVAL-STRATEGY', 'levelSelect')
  // exe: 0x4282FB..0x428469 — in past FRIENDLY FIRE, BRIDGE THE GAP and DAM
  // BUSTERS onto MOON BUTTES; three levels down the cursor is back on it.
  expect(await selection(page, 'levelSelect')).toBe(3)
  await lightBar(page, 'HEDGE MAZE', 'levelSelect')
  const drawn = (await read(page, listBoxes)).map(brightness)
  // exe: 0x429B05..0x429B39 — (30, 30, 30), the dark atlas, for what three
  // sides cannot play: 0, 1, 2 and DOOMED and DEATH VALLEY, 6 and 7.
  for (const dark of [0, 1, 2, 6, 7]) {
    for (const plain of [3, 5]) expect(drawn[plain], `row ${plain} over row ${dark}`).toBeGreaterThan(drawn[dark] + 10)
  }
  expect(drawn[4]).toBeGreaterThan(drawn[3] + 10)
  await page.screenshot({ path: 'test-results/level-select-three-sides.png' })
  await lightBar(page, 'CRATERMASS', 'levelSelect')
  await tap(page, 'menuDown')
  expect(await selection(page, 'levelSelect')).toBe(3)
  await tap(page, 'menuBack')
  expect(app.errors()).toEqual([])
})

test('the end of a skirmish comes back to the item it was started from', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await startSkirmish(page, 'DEATH MATCH', 'THE LAKE')
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map())).toBe('LAKE')
  await page.evaluate(() =>
    (window as unknown as { pow: Pow }).pow.results?.open('deathMatch', { sides: [], outcome: -2 } as unknown as BattleResults)
  )
  await expect(page.locator('#results')).toBeVisible()
  await tap(page, 'menuSelect')
  await expect(page.locator('#levelselect')).toBeVisible({ timeout: 30_000 })
  // exe: frontend/generate-cursor.md § Back from a skirmish, 0x42721D — record
  // 28 comes back on its own row, DEATH MATCH, and the list's on THE LAKE.
  expect(await focus(page)).toBe('items')
  expect(await selection(page, 'levelSelect')).toBe(3)
  await choose(page, 'DEATH MATCH', 'levelSelect')
  expect(await selection(page, 'levelSelect')).toBe(4)

  // BACKSPACE, with no record behind the level select after a skirmish: out of
  // the list, and then ARE YOU SURE YOU WANT TO QUIT? (exe: 0x42DB6D..0x42DB80),
  // whose YES is the MAIN MENU (`frontend/confirm-box.md`).
  await goBack(page, 'levelSelect')
  expect(await focus(page)).toBe('items')
  await goBack(page, 'levelSelect')
  await expect(page.locator('#surequit')).toBeVisible()
  // ESC does nothing on this one box (exe: 0x47ECDB).
  await tap(page, 'menuEscape')
  await choose(page, 'NO', 'sureQuit')
  await expect(page.locator('#levelselect')).toBeVisible()
  await goBack(page, 'levelSelect')
  await choose(page, 'YES', 'sureQuit')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
