// A BATTLE AGAINST TEAM LARD, a whole side of them standing in the open: the campaign's
// own on a position whose enemy the planted save names as Lard. The exe meets them on the
// campaign's last map alone, where the one Lard-skinned pig sits inside a pillbox.

import fs from 'node:fs'
import path from 'node:path'

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { newArmySettings } from '../src/lib/game/armySettings'
import { LARD } from '../src/lib/game/nations'
import { newSquad } from '../src/lib/game/roster'
import { newGame, serialise } from '../src/lib/game/save'
import { beginTurn, landed, tap } from './controller'
import { SAVE_DIR } from './launch'
import { passLoadingPig } from './loadingPig'
import { choose } from './menu'

/** EMPLACE, whose eight enemy markers are the most any map places. */
const POSITION = 20
const TEAM = 'GLUTTONS'

/** The campaign at `POSITION` with Team Lard its enemy, up to the first turn. */
export async function fightLard(page: Page): Promise<void> {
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
