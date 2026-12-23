// PHASE 002 — #706: FINAL WON, AND THE SECOND LAP. A campaign planted at
// FINAL wins it with nobody down; the debrief, the paper and FMV 08 lead to
// the squad as MARDY PIGS, Team Lard, with the sergeant's SGEN2207; the army
// saved then is on the second lap at ESTU; and that mission is against the
// former nation, its computer on the lap. Won with three of ours down, FINAL
// stops the campaign instead: FMV 07 and MULTI-PLAYER SELECT LEVEL. The rules
// are pinned pure in
// unit/campaignLap.spec.ts; this is the wiring, from the battle through the
// pages to the squad and into the next battle. `[exe]` the disasm repo's
// `army/campaign-lap.md`.

import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { SAVE_DIR } from '../launch'
import { beginTurn, landed, press, release, tap } from '../controller'
import { passLoadingPig } from '../loadingPig'
import { choose, labels, saveArmy, squadStands } from '../menu'
import { expectPaper } from '../paper'
import { newArmySettings } from '../../src/lib/game/armySettings'
import { CAMPAIGN_LENGTH } from '../../src/lib/game/missions'
import { SECOND_LAP } from '../../src/lib/game/missionStep'
import { LARD, skinOf } from '../../src/lib/game/nations'
import { FRONT_PAGES } from '../../src/lib/game/newspaper'
import { newSquad } from '../../src/lib/game/roster'
import { newGame, parse, serialise } from '../../src/lib/game/save'

const NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']
/** American (lib/game/nations.ts): the nation the first lap was played as. */
const FORMER = 2
const FINAL = CAMPAIGN_LENGTH - 1

/** A campaign at FINAL whose first-lap wins stamped its own nation, as the
 * debrief does (exe: 0x484F2E). */
function atFinal() {
  const planted = newGame('LAPPERS', FORMER, newSquad(NAMES, [0, 1, 2, 3, 4, 5, 6, 7], FORMER), new Date().toISOString())
  return {
    ...planted,
    position: FINAL,
    tokens: 9,
    careerChosen: true,
    squad: planted.squad.map((pig, slot) => ({ ...pig, rank: slot < 5 ? 4 : 0, missions: 24, score: slot })),
    enemies: planted.enemies.map((enemy, position) => (position > 0 && position < FINAL ? FORMER : enemy))
  }
}

type Pow = {
  debug?: {
    squads(): { nation: number; pigs: { id: number }[] }[]
    fell(id: number): void
    secondLap(): boolean
    hurryTurn(seconds: number): void
  }
  map?: () => string
  pigMap?: { phase(): string }
  briefing?: { ready(): boolean }
  film?: { playing(): string | null; shown(): string[] }
  sarge?: { spoken(): string[] }
}

/** The load screen, the world map's three pages and the briefing, up to the
 * squads on the ground. */
async function intoTheMission(page: Page): Promise<void> {
  await passLoadingPig(page)
  for (const phase of ['world', 'zoom', 'region']) {
    await expect.poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.pigMap?.phase())).toBe(phase)
    await tap(page, 'menuSelect')
  }
  await expect(page.locator('#briefing')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.briefing?.ready()), {
      message: 'the briefing is still loading the level',
      timeout: 20_000
    })
    .toBe(true)
  await tap(page, 'menuSelect')
  await expect(page.locator('#battle')).toBeVisible()
  await landed(page)
  await beginTurn(page)
}

/** The planted campaign loaded and FINAL won, with `ourDead` of its fielded
 * slots down, up to the debrief's win page. */
async function winFinal(page: Page, ourDead: readonly number[]): Promise<void> {
  fs.mkdirSync(SAVE_DIR, { recursive: true })
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy5.json'), serialise(atFinal(), newArmySettings()))
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await choose(page, 'LAPPERS', 'loadScreen')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  await choose(page, 'START MISSION', 'playerScreen')
  await intoTheMission(page)
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map?.())).toBe('FINAL')
  // The first lap's computer: the flag is down (exe: 0x430A19, lap byte 0).
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug?.secondLap())).toBe(false)
  await page.evaluate((dead) => {
    const debug = (window as unknown as { pow: Pow }).pow.debug
    if (!debug) throw new Error('no pow.debug')
    const [ours, theirs] = debug.squads()
    for (const slot of dead) debug.fell(ours.pigs[slot].id)
    for (const pig of theirs.pigs) debug.fell(pig.id)
    // The verdict is asked at the handover (lib/game/battle/handover.ts): the
    // turn runs out, and the end of the game's tour runs before the load screen.
    debug.hurryTurn(0.1)
  }, ourDead)
  await expect(page.locator('#loading-pig'), 'the battle did not end').toBeVisible({ timeout: 60_000 })
  await passLoadingPig(page)
  await expect(page.locator('#debrief')).toBeVisible()
}

test('#706 R1 R2: FINAL won with nobody down: MARDY PIGS on the squad, the lap at ESTU against the former nation', async ({ app }) => {
  const { page } = app
  // Two battles, the pig map twice, three load screens and FMV 08's start.
  test.setTimeout(300_000)

  // FINAL, every enemy down and none of ours: a win with nobody fallen.
  const save = atFinal()
  await winFinal(page, [])

  // exe: debrief/notes.md — SPACE is CONTINUE on a win; the paper, then the
  // films the step picks: position 1 on lap 1 is FMV 08 and the empty 09
  // (0x47E747..0x47E752, pigmap/films.md § 2).
  await tap(page, 'menuSelect')
  await expect(page.locator('#paper')).toBeVisible()
  // #887. exe: the round clears the mission's points before the paper reads
  // them (0x450A56, then 0x45C724), so nobody lost is `pic02`, not `pic01`;
  // and FINAL, map 24, has a story of its own, `text26` (0x45C84D).
  await expectPaper(page, FRONT_PAGES[skinOf(FORMER)], { photo: 2, story: 26 })
  await page.screenshot({ path: test.info().outputPath('paper.png') })
  await tap(page, 'menuSelect')
  await expect(page.locator('#film')).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.film?.playing())).toBe('fmv 08')
  await press(page, 'boundControl')
  await passLoadingPig(page)
  await release(page, 'boundControl')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  await page.screenshot({ path: test.info().outputPath('mardy-squad.png') })
  // exe: 0x427067..0x427097 — the sergeant's section 21 line 7, SGEN2207.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.sarge?.spoken() ?? []))
    .toContainEqual(expect.stringContaining('SGEN2207'))

  // What the army is now, through SAVE TEAM: MARDY PIGS, nation 6, lap 1 at
  // position 1, every pig a Grunt, the points 0, the names and scores kept
  // (exe: 0x450A35..0x450A56, 0x427048, 0x42704D..0x42708F).
  await saveArmy(page, 0)
  const lap = parse(fs.readFileSync(path.join(SAVE_DIR, 'savearmy0.json'), 'utf8'))
  if (!lap) throw new Error('savearmy0 holds no army')
  expect([lap.name, lap.nation, lap.lap, lap.position, lap.tokens]).toEqual(['MARDY PIGS', LARD, SECOND_LAP, 1, 0])
  // The five who fought FINAL have it counted among their missions; the
  // bench has not (exe: 0x450996). The scores carry FINAL's kills on top.
  expect(lap.squad.map((pig) => [pig.name, pig.rank, pig.missions])).toEqual(
    save.squad.map((pig, slot) => [pig.name, 0, pig.missions + (slot < 5 ? 1 : 0)])
  )

  // The lap's first mission: ESTU, no boot camp, against the former nation
  // (exe: 0x41A401 reads the stamped table), the computer on the lap
  // (0x430A13..0x430A25).
  await choose(page, 'START MISSION', 'playerScreen')
  await intoTheMission(page)
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map?.())).toBe('ESTU')
  const sides = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug?.squads().map((side) => side.nation))
  expect(sides).toEqual([LARD, FORMER])
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug?.secondLap())).toBe(true)
  await page.screenshot({ path: test.info().outputPath('lap-estu.png') })
})

test('#706 R6: FINAL won with three down stops the campaign: FMV 07, then MULTI-PLAYER SELECT LEVEL', async ({ app }) => {
  const { page } = app
  // One battle, the pig map, two load screens and FMV 07's start.
  test.setTimeout(240_000)
  await winFinal(page, [0, 1, 2])
  // exe: three fallen on the first lap leave the position at 26 (0x450A2E,
  // 0x450A63..0x450A6A); the films pick FMV 07 and nothing after it
  // (0x47E773..0x47E7C1, army/campaign-lap.md § 6).
  await tap(page, 'menuSelect')
  await expect(page.locator('#paper')).toBeVisible()
  await tap(page, 'menuSelect')
  await expect(page.locator('#film')).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.film?.playing())).toBe('fmv 07')
  await press(page, 'boundControl')
  await passLoadingPig(page)
  await release(page, 'boundControl')
  // exe: the side count 0 opens the front end in mode 2, MULTI-PLAYER SELECT
  // LEVEL (0x47E823..0x47E82E, 0x427100..0x42721D), not the squad.
  await expect(page.locator('#levelselect')).toBeVisible()
  await expect(page.locator('#player')).toBeHidden()
  // exe: frontend/menus.js, record 28 — fetext 106..111, the screen standing.
  await expect
    .poll(() => labels(page, 'levelSelect'))
    .toEqual(['SURVIVAL-NOVICE', 'SURVIVAL-EXPERT', 'SURVIVAL-STRATEGY', 'DEATH MATCH', 'GENERATE', 'LEVEL SETUP'])
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: { levelSelect?: { flipping(): boolean } } }).pow.levelSelect?.flipping()))
    .toBe(false)
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.film?.shown())).toEqual(['fmv 07'])
  await page.screenshot({ path: test.info().outputPath('stop-level-select.png') })
})
