// PHASE 002 (app) — THE SQUAD LANDS ON ITS CAREERS' MARKERS (#705).
//
// `[exe]` `turns/notes.md` § Who acts FIRST, in the disasm repo: in a game of
// one, `Map::Load`'s pass at 0x4A64E5..0x4A6802 moves each of the player's
// pigs onto a marker of its career. The rule is pinned pure in
// unit/careerMarkers.spec.ts; this is the campaign's own launch, from a saved
// squad through the briefing to the squad on the ground, on TRENCH.

import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { GAME_DIR, PHASE_ENV, SAVE_DIR } from '../launch'
import { expect, test } from '../app'
import { passLoadingPig } from '../loadingPig'
import { beginTurn, landed, tap } from '../controller'
import { choose } from '../menu'
import { parsePog } from '../../src/lib/formats/pog'
import { fielded } from '../../src/lib/game/muster'
import { CAMPAIGN, MAP_NAMES, fieldedAt } from '../../src/lib/game/missions'
import { newSquad } from '../../src/lib/game/roster'
import { newGame, serialise } from '../../src/lib/game/save'
import { spawnTeams } from '../../src/lib/game/spawns'
import { newArmySettings } from '../../src/lib/game/armySettings'

const MAP = 'TRENCH'
const POSITION = CAMPAIGN.findIndex((id) => MAP_NAMES[id] === MAP)
const TEAM = 'CAREERS'
/** The five the mission fields, by roster slot: a GUNNER, a SURGEON, two
 * GRUNTs and a HERO (lib/game/ranks.ts). */
const RANKS = [1, 13, 0, 0, 14]

test.beforeAll(() => {
  if (!fs.existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** The campaign at TRENCH with the squad above, up to the first turn. */
async function intoTrench(page: Page): Promise<void> {
  const squad = newSquad(
    ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY'],
    [0, 1, 2, 3, 4, 5, 6, 7],
    0
  ).map((pig, slot) => ({ ...pig, rank: RANKS[slot] ?? 0 }))
  const save = { ...newGame(TEAM, 0, squad, new Date().toISOString()), position: POSITION, tutorial: true }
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

test('R1..R4: on TRENCH the squad lands on its careers\' markers, in 0x4D9648\'s order', async ({ app }) => {
  test.setTimeout(150_000)
  const { page } = app
  expect(fieldedAt(POSITION)).toBe(RANKS.length)

  // TRENCH's squad markers, file order: HV_ME 1, ME_ME 11, GR_ME, GR_ME, GR_ME
  // (the map's own POG).
  const [markers] = spawnTeams(fielded(parsePog(fs.readFileSync(path.join(GAME_DIR, 'Maps', `${MAP}.POG`)))))
  expect(markers.map((at) => at.marker)).toEqual(['HV_ME', 'ME_ME', 'GR_ME', 'GR_ME', 'GR_ME'])

  await intoTrench(page)
  const pigs = await page.evaluate(() => window.pow!.debug!.squads()[0].pigs.map(({ name, pigClass, x, z }) => ({ name, pigClass, x, z })))
  expect(pigs.map((pig) => pig.pigClass)).toEqual(RANKS)
  // Which marker each pig came down on: the nearest, the markers being
  // thousands of units apart and a canopy dropping straight down.
  const on = pigs.map((pig) => {
    const far = markers.map((at) => Math.hypot(at.x - pig.x, at.z - pig.z))
    return far.indexOf(Math.min(...far))
  })
  // exe 0x4D9648: the medic key 13 first — the SURGEON on the ME_ME. The heavy
  // key 3 asks for 3, 4, 5 (`inc edi`, 0x4A65DD): nobody, so the GUNNER is
  // not the HV_ME's (R3). The grunt key 0 for each GR_ME, walking 0x4D9600
  // forward: the two GRUNTs, then the GUNNER (R2). The HERO is left over and
  // takes the HV_ME (0x4A66B1, R4).
  expect(on).toEqual([4, 1, 2, 3, 0])
  await page.screenshot({ path: test.info().outputPath('trench-opening.png') })
  expect(app.errors()).toEqual([])
})
