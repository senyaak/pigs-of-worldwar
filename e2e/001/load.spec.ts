// PHASE 001 — LOAD GAME, record 10: an army that went to disk comes back.
//
// The write half is SAVE ARMY's (`saveArmy.spec.ts`); this drives the read
// half: the slot list is the real folder (`POW_SAVE_DIR`, e2e/launch.ts), the
// chosen slot becomes the campaign, and the squad stands up on it.

import fs from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { SAVE_DIR } from '../launch'
import { tap } from '../controller'
import { TEST_TEAM, choose, goBack, labels, leaveSquad, lightBar, raiseCampaign, saveArmy, values } from '../menu'
import { inkOf, layoutOf, modeOf, readQuiet } from '../slotScreen'
import type { Region } from '../slotScreen'
import { newGame, serialise } from '../../src/lib/game/save'
import { newArmySettings } from '../../src/lib/game/armySettings'
import { newSquad } from '../../src/lib/game/roster'

test('a saved campaign is listed and loads back to its squad', async ({ app }) => {
  const { page } = app

  // Raise a campaign and save it into the third slot…
  await raiseCampaign(page, TEST_TEAM)
  await saveArmy(page, 2)

  // …walk out to the MAIN MENU, through REALLY QUIT? (`leaveSquad`), and
  // come round to ONE PLAYER again…
  await leaveSquad(page)
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()

  // …and LOAD GAME lists it: the team's name on the bar, the campaign's
  // progress on the right. A fresh campaign stands at 0 of 26.
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await expect.poll(() => labels(page, 'loadScreen')).toContain(TEST_TEAM)
  expect((await labels(page, 'loadScreen'))[2]).toBe(TEST_TEAM)
  expect((await values(page, 'loadScreen'))[2]).toBe('0/26')

  // Choosing it stands the squad up again, eight pigs and START MISSION.
  await choose(page, TEST_TEAM, 'loadScreen')
  await expect(page.locator('#player')).toBeVisible()
  await expect.poll(() => labels(page, 'playerScreen')).toContain('START MISSION')

  // Off the squad to the MAIN MENU, through REALLY QUIT? (`leaveSquad`).
  await leaveSquad(page)
  expect(app.errors()).toEqual([])
})

/** Two campaigns planted as save files, the way `missions.spec.ts` plants its
 * veteran: one whose name is the title's own word, and one to move the light
 * to. */
const plant = (): void => {
  const squad = newSquad(
    ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY'],
    [0, 1, 2, 3, 4, 5, 6, 7],
    0
  )
  fs.mkdirSync(SAVE_DIR, { recursive: true })
  const now = new Date().toISOString()
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy4.json'), serialise(newGame('LOAD', 0, squad, now), newArmySettings()))
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy5.json'), serialise(newGame('ALPHA', 0, squad, now), newArmySettings()))
}

const openLoad = async (page: Page): Promise<void> => {
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await expect.poll(() => labels(page, 'loadScreen')).toContain('ALPHA')
}

const backToMenu = async (page: Page): Promise<void> => {
  await goBack(page, 'loadScreen')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await goBack(page, 'onePlayer')
  await expect(page.locator('#menu')).toBeVisible()
}

test('every label and the title are painted in the one plain shade, lit or not', async ({ app }) => {
  const { page } = app
  plant()
  await openLoad(page)
  const layout = await layoutOf(page, 'load')
  const slot = (await labels(page, 'loadScreen')).indexOf('LOAD')
  const row: Region = {
    left: layout.rows.x,
    top: layout.rows.y[slot],
    width: layout.rows.width,
    height: (layout.rows.y[slot + 1] ?? layout.rows.y[slot] + 22) - layout.rows.y[slot]
  }
  const titleBand: Region = {
    left: layout.text.title.x,
    top: layout.text.title.y,
    width: layout.text.title.width,
    height: 24
  }

  // The slot named LOAD, lit and then unlit.
  await lightBar(page, 'LOAD', 'loadScreen')
  const [litOn, litOff] = await readQuiet(page, 'load', row, [[], ['rows']], 'the lit label')
  await lightBar(page, 'ALPHA', 'loadScreen')
  const [unlitOn, unlitOff] = await readQuiet(page, 'load', row, [[], ['rows']], 'the unlit label')
  const lit = inkOf(litOn, litOff)
  const unlit = inkOf(unlitOn, unlitOff)
  expect(lit.length).toBeGreaterThan(20)

  // exe: frontend/load-save.md — kinds 8 and 9 print a label in an arm of
  // their own, 0x429664..0x4296C5, which never reads the lit flag and never
  // sets a colour, so every label wears the items' (70, 70, 50)
  // (0x427B2D..0x427B49): mean 63, the plain shade (0x431807..0x43181A). The
  // lit slot's letters are the unlit slot's, pixel for pixel.
  expect(lit).toEqual(unlit)

  // exe: the title is printed in (100, 100, 60), set by the generic enter
  // (0x41B35E..0x41B379): mean 86, the plain shade too. Its word is fetext
  // 45, LOAD — the same letters as the slot's label, so the colour most of
  // the title is painted in is the unlit label's.
  const [titleOn, titleOff] = await readQuiet(page, 'load', titleBand, [[], ['title']], 'the title')
  const title = inkOf(titleOn, titleOff)
  expect(title.length).toBeGreaterThan(20)
  expect(modeOf(title)).toBe(modeOf(unlit))

  await backToMenu(page)
  expect(app.errors()).toEqual([])
})

test('the frame lies over the info panel, the way the exe lays its queue', async ({ app }) => {
  const { page } = app
  plant()
  await openLoad(page)
  await lightBar(page, 'ALPHA', 'loadScreen')
  const layout = await layoutOf(page, 'load')
  // The open panel, `pcsvinf4`, 130 × 336 at the panel's place.
  const panel: Region = { left: layout.panel.x, top: layout.panel.y, width: 130, height: 336 }
  const [all, noPanel, noFrame, neither] = await readQuiet(
    page,
    'load',
    panel,
    [[], ['panel'], ['frame'], ['panel', 'frame']],
    'the panel and the frame'
  )

  // Where BOTH paint: the frame changes the canvas with the panel gone, and
  // the panel changes it with the frame gone.
  const both = all.flatMap((_, i) =>
    noPanel[i] !== neither[i] && noFrame[i] !== neither[i] ? [i] : []
  )
  // [measured] over FEBMP.MAD: `pcsav` at (0, 43) and `pcsvinf4` at
  // (474, 73) are both opaque on 75 pixels of the frame's right edge.
  expect(both.length).toBeGreaterThanOrEqual(70)

  // exe: frontend/load-save.md — the draw arm queues the plates, then the
  // frame, then the panel (0x41E273..0x41E338), and the flush lays the queue
  // from its last entry down (0x41887F..0x418884): the panel first, the frame
  // over it. So where both paint, the canvas is the frame's — taking the
  // panel away changes none of it, taking the frame away changes it.
  expect(both.filter((i) => all[i] !== noPanel[i])).toEqual([])
  expect(both.filter((i) => all[i] !== noFrame[i]).length).toBeGreaterThan(0)

  await backToMenu(page)
  expect(app.errors()).toEqual([])
})
