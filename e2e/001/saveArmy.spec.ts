// PHASE 001 — SAVE ARMY, record 21: SAVE TEAM on the squad opens it, the slot
// chosen is written over, and nothing else in the game writes an army (#696).
//
// The cursor's rules are `unit/saveSlots.spec.ts`, the campaign's one writer
// `unit/campaign.spec.ts`; this drives the screen over a real folder. Each test
// launches an app of its own on a saves folder of its own, so what it plants is
// all the folder holds.
//
// `[exe]`: the disasm repo's `frontend/load-save.md`.

import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, leaveBattle, test } from '../app'
import { PHASE_ENV, TMP, launchApp } from '../launch'
import type { Launched } from '../launch'
import { tap } from '../controller'
import {
  TEST_TEAM,
  choose,
  goBack,
  labels,
  leaveSquad,
  nudge,
  openSaveArmy,
  raiseCampaign,
  saveArmy,
  selection,
  startMission,
  values
} from '../menu'
import { inkOf, layoutOf, readQuiet } from '../slotScreen'
import { armySettings, newArmySettings } from '../../src/lib/game/armySettings'
import { defaultBindings, storeKey } from '../../src/lib/game/controlBindings'
import { newGame, parse, serialise } from '../../src/lib/game/save'
import type { SavedArmy } from '../../src/lib/game/save'
import { newSquad } from '../../src/lib/game/roster'

/** What an empty slot says. exe: the string at 0x4C0E50. */
const EMPTY = '---'
const PIG_NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']

const army = (name: string, settings = newArmySettings()): string =>
  serialise(newGame(name, 0, newSquad(PIG_NAMES, [0, 1, 2, 3, 4, 5, 6, 7], 0), new Date().toISOString()), settings)

/** An app over a saves folder holding `files` and nothing else; gone with it. */
async function withSaves(
  name: string,
  files: Record<string, string>,
  run: (launched: Launched, dir: string) => Promise<void>
): Promise<void> {
  const dir = path.join(TMP, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), text)
  const launched = await launchApp({ envFile: PHASE_ENV, saveDir: dir })
  try {
    await run(launched, dir)
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** Every file in the folder, with its text. */
const folder = (dir: string): Record<string, string> =>
  Object.fromEntries(fs.readdirSync(dir).map((file) => [file, fs.readFileSync(path.join(dir, file), 'utf8')]))

function armyIn(dir: string, slot: number): SavedArmy {
  const read = parse(fs.readFileSync(path.join(dir, `savearmy${slot}.json`), 'utf8'))
  if (!read) throw new Error(`savearmy${slot} holds no army`)
  return read
}

/** From the main menu onto LOAD GAME. */
async function openLoadGame(page: Page): Promise<void> {
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
}

test('SAVE TEAM opens the eight slots, and the one chosen is written over without asking', async () => {
  test.setTimeout(90_000)
  const planted = {
    'savearmy1.json': army('ALPHA'),
    // A file that cannot be read as an army, in a slot of its own.
    'savearmy2.json': 'half a fi',
    'stray.json': army('STRAY')
  }
  await withSaves('saves-save-army', planted, async ({ page }, dir) => {
    await raiseCampaign(page, TEST_TEAM)
    // exe: a new team writes no file.
    expect(folder(dir)).toEqual(planted)

    // exe: SAVE TEAM is action 1 to record 21 (`frontend/player-screen.md`),
    // which reads the eight files as it opens (0x42D2E6): the team's name, or
    // `---` for one that is missing or cannot be read (0x42D3E3).
    await openSaveArmy(page)
    await expect.poll(() => labels(page, 'saveScreen')).toContain('ALPHA')
    expect(await labels(page, 'saveScreen')).toEqual([EMPTY, 'ALPHA', EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY])
    // exe: 0x42DD97, and 0x4277A1 asks for LOAD GAME's kind: the light stands
    // on the first slot, empty as it is.
    expect(await selection(page, 'saveScreen')).toBe(0)

    // PAINTED: the title, fetext 79 SAVE ARMY, and the slot's name.
    const layout = await layoutOf(page, 'save')
    const band = { left: layout.text.title.x, top: layout.text.title.y, width: layout.text.title.width, height: 24 }
    const row = {
      left: layout.rows.x,
      top: layout.rows.y[1],
      width: layout.rows.width,
      height: layout.rows.y[2] - layout.rows.y[1]
    }
    const [titleOn, titleOff] = await readQuiet(page, 'save', band, [[], ['title']], 'the title')
    const [rowOn, rowOff] = await readQuiet(page, 'save', row, [[], ['rows']], "ALPHA's label")
    const title = inkOf(titleOn, titleOff)
    const label = inkOf(rowOn, rowOff)
    expect(label.length).toBeGreaterThan(20)
    expect(title.length).toBeGreaterThan(label.length)
    await page.locator('#save-screen').screenshot({ path: test.info().outputPath('save-army.png') })

    // exe: 0x42A8BD asks for kind 8 as well: down goes through ALPHA and stands
    // on the empty slot under it.
    await nudge(page, 'menuDown', 'saveScreen')
    await nudge(page, 'menuDown', 'saveScreen')
    expect(await selection(page, 'saveScreen')).toBe(2)

    // exe: 0x42C399: SELECT writes the team over the slot and record 12 comes
    // back, on its first row, START MISSION.
    await tap(page, 'menuSelect')
    await expect(page.locator('#player')).toBeVisible()
    expect((await labels(page, 'playerScreen'))[await selection(page, 'playerScreen')]).toBe('START MISSION')
    expect(armyIn(dir, 2).name).toBe(TEST_TEAM)
    expect(armyIn(dir, 2).position).toBe(0)
    expect(folder(dir)).toMatchObject({ 'savearmy1.json': planted['savearmy1.json'], 'stray.json': planted['stray.json'] })
    expect(fs.readdirSync(dir).sort()).toEqual(['savearmy1.json', 'savearmy2.json', 'stray.json'])

    // …and over ALPHA's the same way, with no question between.
    await saveArmy(page, 1)
    expect(armyIn(dir, 1).name).toBe(TEST_TEAM)
    await openSaveArmy(page)
    await expect
      .poll(() => labels(page, 'saveScreen'))
      .toEqual([EMPTY, TEST_TEAM, TEST_TEAM, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY])
  })
})

test('a campaign left without SAVE TEAM is gone', async () => {
  test.setTimeout(90_000)
  await withSaves('saves-nothing-kept', {}, async ({ page }, dir) => {
    await raiseCampaign(page, TEST_TEAM)
    // Into the training ground's battle and out of it by the toolbar.
    await startMission(page)
    await expect(page.locator('#battle')).toBeVisible()
    await leaveBattle(page)
    await expect(page.locator('#player')).toBeVisible()
    // Quitting: REALLY QUIT? and the main menu.
    await leaveSquad(page)
    // exe: no autosave: the one writer of `savearmyN` is 0x42C41B.
    expect(fs.readdirSync(dir)).toEqual([])
    await openLoadGame(page)
    expect(await labels(page, 'loadScreen')).toEqual(Array(8).fill(EMPTY))
  })
})

test('BACKSPACE on SAVE ARMY is the squad; ESC asks REALLY QUIT?, NO the squad and YES the main menu; nothing is saved', async () => {
  test.setTimeout(60_000)
  await withSaves('saves-save-army-esc', {}, async ({ page }, dir) => {
    await raiseCampaign(page, TEST_TEAM)
    // exe: 0x42D790: the back routine follows record 21's link, the squad.
    await openSaveArmy(page)
    await goBack(page, 'saveScreen')
    await expect(page.locator('#player')).toBeVisible()

    await openSaveArmy(page)
    // exe: 0x47ECEA → 0x47ED73: ESC on record 21 opens record 24.
    await tap(page, 'menuEscape')
    await expect(page.locator('#reallyquit')).toBeVisible()
    // exe: 0x42DB17..0x42DB40: the back routine leads the box opened from
    // record 21 to record 12, the squad.
    await choose(page, 'NO', 'reallyQuit')
    await expect(page.locator('#player')).toBeVisible()

    await openSaveArmy(page)
    await tap(page, 'menuEscape')
    await expect(page.locator('#reallyquit')).toBeVisible()
    await choose(page, 'YES', 'reallyQuit')
    await expect(page.locator('#menu')).toBeVisible()
    expect(fs.readdirSync(dir)).toEqual([])
  })
})

test('a loaded army brings its sound and its keys, and takes them along when it is saved', async () => {
  test.setTimeout(90_000)
  // FORWARD on Z (scan code 0x2C), the screen's first row.
  const bindings = defaultBindings()
  storeKey(bindings, 0, 0x2c)
  const settings = armySettings({ mode: 2, master: 4, sfx: 6, voices: 0 }, bindings)
  const engine = (page: Page): Promise<unknown> =>
    page.evaluate(() =>
      (window as unknown as { pow: { volumeControl: { engine(): unknown } } }).pow.volumeControl.engine()
    )
  await withSaves('saves-settings', { 'savearmy0.json': army('QUIET', settings) }, async ({ page }, dir) => {
    await openLoadGame(page)
    await choose(page, 'QUIET', 'loadScreen')
    await expect(page.locator('#player')).toBeVisible()
    await leaveSquad(page)

    // exe: 0x42C4AF..0x42C4D0: the saved bindings are in force, nothing having
    // been rebound.
    await choose(page, 'OPTIONS')
    await expect(page.locator('#options')).toBeVisible()
    await choose(page, 'CONTROLS', 'options')
    await expect(page.locator('#controls')).toBeVisible()
    await expect.poll(async () => (await values(page, 'controllerSetup'))[0]).toBe('Z')
    await tap(page, 'menuEscape')
    await expect(page.locator('#menu')).toBeVisible()

    // exe: LOAD GAME writes the team and nothing of the engine
    // (`army/header-fields.md`): AUDIO shows the army's, the engine plays on.
    await choose(page, 'OPTIONS')
    await expect(page.locator('#options')).toBeVisible()
    await choose(page, 'AUDIO', 'options')
    await expect.poll(() => values(page, 'volumeControl')).toEqual(['SURROUND', '4', '6', 'OFF'])
    // The engine stands at the program's start: 80, 80, STEREO, speech on
    // (0x426E09..0x426E39).
    expect(await engine(page)).toEqual({ master: 80, sfx: 80, speech: true, mode: 1 })
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { pow: { volumeControl: { flipping(): boolean } } }).pow.volumeControl.flipping()
        )
      )
      .toBe(false)
    await tap(page, 'menuEscape')
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { pow: { volumeControl: { open(): boolean } } }).pow.volumeControl.open()
        )
      )
      .toBe(false)
    await tap(page, 'menuEscape')
    await expect(page.locator('#menu')).toBeVisible()

    // exe: 0x4307B0 at 0x47E2B2: the next battle plays at ten times the bytes.
    await openLoadGame(page)
    await choose(page, 'QUIET', 'loadScreen')
    await expect(page.locator('#player')).toBeVisible()
    await startMission(page)
    await expect(page.locator('#battle')).toBeVisible()
    expect(await engine(page)).toEqual({ master: 40, sfx: 60, speech: false, mode: 2 })
    await leaveBattle(page)
    await expect(page.locator('#player')).toBeVisible()
    // exe: 0x426E43..0x426EA3: …and the menus after it at eight times them.
    expect(await engine(page)).toEqual({ master: 32, sfx: 48, speech: false, mode: 2 })

    // exe: 0x42C39F..0x42C41B: the team's sound and the bindings in force go
    // into the file.
    await saveArmy(page, 3)
    expect(armyIn(dir, 3).settings).toEqual(settings)
  })
})
