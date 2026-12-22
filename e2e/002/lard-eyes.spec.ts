// PHASE 002 (app) — A LARD PIG RESTS IN ITS OWN EYES.
//
// Each Team Lard pig's identity and nation come off the name row it was rolled
// (src/lib/game/lardRoll.ts), and its resting eyes off the table over the two
// (`anim/faces.md` § A Lard pig's R, in the disasm repo, 0x472860..0x472922).
// The table and the roll are pinned in unit/; here the eyes are read off the
// pigs' own materials (`pow.debug.faces`) in a battle against Team Lard.
//
// The exe meets Team Lard on the campaign's last map, where the one Lard-
// skinned pig sits inside a pillbox. The battle here is the campaign's own on
// another position whose enemy the planted save names as Lard, so that a whole
// side of them stands in the open.

import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { PHASE_ENV, SAVE_DIR } from '../launch'
import { expect, test } from '../app'
import { passLoadingPig } from '../loadingPig'
import { beginTurn, landed, tap } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { choose } from '../menu'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { BLINK_SHORTEST, BLINK_SPREAD } from '../../src/lib/game/face/roll'
import { newSquad } from '../../src/lib/game/roster'
import { newGame, serialise } from '../../src/lib/game/save'
import { newArmySettings } from '../../src/lib/game/armySettings'

const LARD = 6
/** EMPLACE, whose eight enemy markers are the most any map places. */
const POSITION = 20
const TEAM = 'GLUTTONS'

/** Team Lard's rows, `identity,nation` to the file the resting eyes are drawn
 * in on a Lard pig: anim/faces.md's table, R + 1, and 5 (angry) where R is 0
 * (0x441284). */
const RESTS_IN: Readonly<Record<string, string>> = {
  '4,3': 'eyes005', '8,1': 'eyes004', '2,3': 'eyes002', '5,3': 'eyes004', '0,0': 'eyes004',
  '2,0': 'eyes003', '6,4': 'eyes005', '7,0': 'eyes003', '1,2': 'eyes004', '3,2': 'eyes005',
  '3,0': 'eyes005', '6,2': 'eyes005', '0,2': 'eyes005', '6,5': 'eyes005', '3,4': 'eyes004',
  '8,4': 'eyes005', '4,0': 'eyes005', '8,2': 'eyes004', '8,0': 'eyes002', '0,1': 'eyes005'
}

test.beforeAll(() => {
  if (!fs.existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** The campaign at `POSITION` with Team Lard its enemy, up to the first turn. */
async function fightLard(page: Page): Promise<void> {
  const squad = newSquad(
    ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY'],
    [8, 2, 4, 1, 3, 7, 5, 6],
    0
  )
  const fresh = newGame(TEAM, 0, squad, new Date().toISOString())
  const save = {
    ...fresh,
    position: POSITION,
    tutorial: true,
    enemies: fresh.enemies.map((nation, position) => (position === POSITION ? LARD : nation))
  }
  fs.mkdirSync(SAVE_DIR, { recursive: true })
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy7.json'), serialise(save, newArmySettings()))
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await choose(page, TEAM, 'loadScreen')
  await expect(page.locator('#player')).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.pow!.playerScreen!.flipping())).toBe(false)
  await tap(page, 'menuSelect')
  await passLoadingPig(page)
  await expect(page.locator('#pigmap')).toBeVisible()
  // SELECT skips on through the map's own steps to the briefing.
  await expect(async () => {
    if (await page.locator('#pigmap').isVisible()) await tap(page, 'menuSelect')
    await expect(page.locator('#briefing')).toBeVisible({ timeout: 500 })
  }).toPass({ timeout: 30_000 })
  await expect
    .poll(() => page.evaluate(() => window.pow!.briefing!.ready()), { message: 'the level loads', timeout: 30_000 })
    .toBe(true)
  await tap(page, 'menuSelect')
  await expect(page.locator('#battle')).toBeVisible()
  await landed(page)
  await beginTurn(page)
}

test('R1, R2: every Lard pig rests in its own row of the table', async ({ app }) => {
  test.setTimeout(150_000)
  const { page } = app
  await fightLard(page)
  // Those on the field: the map holds some of the side back, and a pig not
  // drawn has no face. A Commando's mask comes before the skin (0x441240).
  const lard = await page.evaluate(() => {
    const { squads, faces } = window.pow!.debug!
    const drawn = new Set(faces().map((one) => one.id))
    const side = squads()[1]
    const pigs = side.pigs.filter((pig) => pig.pigClass !== 4 && drawn.has(pig.id))
    return { skin: side.skin, pigs: pigs.map(({ id, voice, origin }) => ({ id, voice, origin })) }
  })
  expect(lard.skin).toBe(6)
  expect(lard.pigs.length, 'Lard pigs standing about').toBeGreaterThanOrEqual(3)

  const ids = lard.pigs.map((pig) => pig.id)
  const read = (): Promise<{ id: number; eyes: string[]; gob: string[] }[]> =>
    page.evaluate((wanted) => window.pow!.debug!.faces().filter((one) => wanted.includes(one.id)), ids)
  // Roll 0 starts a blink on every pig (0x46DC6B); pinned high after that, no
  // other starts and the roll the blink ends in is the coin's other half: its
  // own resting eyes over an open mouth (0x472C00). The change is made while
  // every one of them has its eyes shut (eyes002, 0x472DA0): one whose blink had
  // ended on roll 0 would keep the coin's first half. So the blinks already up
  // run out first (0x472DB1..0x472DBA), and the next ones start together.
  await holdClock(page)
  await page.evaluate(() => window.pow!.debug!.pinFaceRolls(0.99))
  await advance(page, (BLINK_SHORTEST + BLINK_SPREAD) * FRAME_SECONDS * 1000)
  await page.evaluate(() => window.pow!.debug!.pinFaceRolls(0))
  await advanceUntil(
    page,
    'every Lard pig in a blink',
    async () => (await read()).every(({ eyes }) => eyes.every((one) => one === 'eyes002')),
    200
  )
  await page.evaluate(() => window.pow!.debug!.pinFaceRolls(0.99))
  await letClockGo(page)
  const wanted = lard.pigs.map(({ id, voice, origin }) => ({ id, eyes: RESTS_IN[`${voice - 1},${origin}`] }))
  await expect
    .poll(async () => (await read()).map(({ id, eyes }) => ({ id, eyes: [...new Set(eyes)].join('/') })), {
      message: `the eyes drawn on ${JSON.stringify(lard.pigs)}`
    })
    .toEqual(wanted)
  await page.evaluate(() => window.pow!.debug!.pinFaceRolls(null))
  expect(app.errors()).toEqual([])
})
