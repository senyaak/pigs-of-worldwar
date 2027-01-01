// PHASE 002 — THE LAST MISSION'S ENEMY off the install (#704): FINAL's own
// markers and fetext's own names, the five uniforms on one side in the running
// app, and a RETRY that meets the same six pigs. The rules are pinned on
// fixtures in unit/finalArmy.spec.ts; `[exe]` `army/final-army.md`.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { expect, test } from '../app'
import { cutTurnBeat, landed, beginTurn, hud, tap } from '../controller'
import { CROSSING_MS, passLoadingPig } from '../loadingPig'
import { choose, nudge, raiseCampaign, selection } from '../menu'
import { loadGameText } from '../../src/main/assets'
import { parsePog } from '../../src/lib/formats/pog'
import { FINAL_MAP, finalNames } from '../../src/lib/game/finalArmy'
import { CAMPAIGN, MAP_NAMES } from '../../src/lib/game/missions'
import { fielded, mapSquads } from '../../src/lib/game/muster'
import type { CrossingDraw } from '../../src/lib/game/loadingPig/crossing'
import { LARD } from '../../src/lib/game/nations'
import { isSpawnMarker, isPlayerSpawn, spawnTeam } from '../../src/lib/game/spawns'
import { nations } from '../../src/lib/game/teams'

const pog = (name: string): ReturnType<typeof parsePog> =>
  parsePog(readFileSync(path.join(GAME_DIR, 'Maps', `${name}.POG`)))

/** FINAL's place in the campaign (army/final-army.md: position 25, its last). */
const POSITION = CAMPAIGN.findIndex((id) => MAP_NAMES[id] === FINAL_MAP)

test('FINAL off the disc: IZZY and the five ACEs, for every nation a player can be', async () => {
  const strings = await loadGameText(GAME_DIR, 'fetext')
  // `[measured]` army/final-markers.py prints this table for each player nation.
  const ACES: [string, number, number][][] = [
    [['LE RENARD', 9920, 8320], ['BIG-MAT', -8192, 9088], ['YAKOBSKI', -7808, -9024], ['TAPAZUKI', 8704, -8832], ['HERR GUERIN', 1152, 6400]],
    [['SAINT NICK', 9920, 8320], ['BIG-MAT', -8192, 9088], ['YAKOBSKI', -7808, -9024], ['TAPAZUKI', 8704, -8832], ['HERR GUERIN', 1152, 6400]],
    [['SAINT NICK', 9920, 8320], ['LE RENARD', -8192, 9088], ['YAKOBSKI', -7808, -9024], ['TAPAZUKI', 8704, -8832], ['HERR GUERIN', 1152, 6400]],
    [['SAINT NICK', 9920, 8320], ['LE RENARD', -8192, 9088], ['BIG-MAT', -7808, -9024], ['TAPAZUKI', 8704, -8832], ['HERR GUERIN', 1152, 6400]],
    [['SAINT NICK', 9920, 8320], ['LE RENARD', -8192, 9088], ['BIG-MAT', -7808, -9024], ['YAKOBSKI', 8704, -8832], ['HERR GUERIN', 1152, 6400]],
    [['SAINT NICK', 9920, 8320], ['LE RENARD', -8192, 9088], ['BIG-MAT', -7808, -9024], ['YAKOBSKI', 8704, -8832], ['TAPAZUKI', 1152, 6400]]
  ]
  for (const [own, aces] of ACES.entries()) {
    const [, theirs] = mapSquads(fielded(pog(FINAL_MAP)), nations(strings), [own, LARD], undefined, 1, undefined, finalNames(FINAL_MAP, strings))
    expect(theirs.pigNames.map((name, at) => [name, theirs.spawns[at].x, theirs.spawns[at].z])).toEqual([
      ['IZZY', 7424, -320],
      ...aces
    ])
    // exe: field 29 of each AC_ME is 3 (0x4A6150..0x4A6159); IZZY stands.
    expect(theirs.spawns.map((at) => at.offField?.arrives)).toEqual([undefined, 3, 3, 3, 3, 3])
  }
})

test('UNCHANGED: FINAL alone spreads the computer\'s markers over several side bits', () => {
  // The computer's side is every marker of its own whatever the bit
  // (0x4A6052..0x4A6110); on every other map that is the one side it always was.
  const spread = MAP_NAMES.filter((name) => {
    const bits = fielded(pog(name)).filter((one) => isSpawnMarker(one) && !isPlayerSpawn(one)).map(spawnTeam)
    return new Set(bits).size > 1
  })
  expect(spread).toEqual([FINAL_MAP])
})

interface Fielded {
  name: string
  wears: number | null
  voice: number
  origin: number
  art: string
  hat: boolean
}

const enemy = (page: Page): Promise<Fielded[]> =>
  page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle is up')
    return debug.squads()[1].pigs.map(({ name, wears, voice, origin, art, hat }) => ({ name, wears, voice, origin, art, hat }))
  })

/** The last frame the load screen's grunt drew. */
const lastCrossed = (page: Page): Promise<CrossingDraw> =>
  page.evaluate(() => {
    const drawn = window.pow?.loadingPig?.drawn()
    if (!drawn) throw new Error('no load screen has run')
    return drawn
  })

/** The world map's three pages and the briefing, up to the squads on the
 * ground. */
async function intoTheMission(page: Page): Promise<void> {
  for (const phase of ['world', 'zoom', 'region']) {
    await expect.poll(() => page.evaluate(() => window.pow?.pigMap?.phase())).toBe(phase)
    await tap(page, 'menuSelect')
  }
  await expect(page.locator('#briefing')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => window.pow?.briefing?.ready()), { message: 'the briefing is still loading the level', timeout: 20_000 })
    .toBe(true)
  await tap(page, 'menuSelect')
  await expect(page.locator('#battle')).toBeVisible()
  await landed(page)
  await beginTurn(page)
}

/** Run this turn out and hand over, whoever has it, and let whoever is coming
 * down land. */
async function handOver(page: Page): Promise<void> {
  await page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle is up')
    debug.hurryTurn(0.01)
  })
  await cutTurnBeat(page, 9000)
}

test('the last mission as it is played: IZZY, then five uniforms, and RETRY meets the same six', async ({ app }) => {
  const { page } = app
  // Two walks through the map and the briefing, and the load screens before the
  // first and after the battle (CROSSING_MS each, e2e/loadingPig.ts).
  test.setTimeout(180_000)

  // A team named NAUGHTY PIGS picks its mission (exe: 0x42B1F0, 0x42C12A).
  await raiseCampaign(page, 'NAUGHTY PIGS')
  await expect.poll(() => page.evaluate(() => window.pow?.playerScreen?.flipping())).toBe(false)
  await tap(page, 'menuSelect')
  await expect(page.locator('#cheat')).toBeVisible()
  while ((await selection(page, 'cheatLevelSelect')) < POSITION) await nudge(page, 'menuDown', 'cheatLevelSelect')
  await expect.poll(() => page.evaluate(() => window.pow?.cheatLevelSelect?.flipping())).toBe(false)
  await tap(page, 'menuSelect')
  await passLoadingPig(page)
  await intoTheMission(page)
  expect(await page.evaluate(() => window.pow?.map?.())).toBe(FINAL_MAP)

  // exe: army/final-army.md § 4 — a British player's: IZZY in Lard's skin and
  // Lard's hat, the five speaking for their own nations and not on the field.
  const army = await enemy(page)
  expect(army.map((pig) => pig.name)).toEqual(['IZZY', 'LE RENARD', 'BIG-MAT', 'YAKOBSKI', 'TAPAZUKI', 'HERR GUERIN'])
  expect(army[0]).toMatchObject({ wears: LARD, art: 'pchvy_me', hat: true })
  expect(army.slice(1).map((pig) => pig.origin)).toEqual([1, 2, 3, 4, 5])
  expect(army.slice(1).map((pig) => pig.wears)).toEqual([null, null, null, null, null])

  // exe: § 5 — handover 1 is IZZY's and nobody comes; handover 3 is IZZY's
  // again, and the five come down together.
  const coming = (): Promise<string[]> =>
    page.evaluate(() => {
      const debug = window.pow?.debug
      if (!debug) throw new Error('no battle is up')
      return debug.dropIn().pigs.map((pig) => pig.name)
    })
  await handOver(page)
  await expect.poll(async () => (await hud(page)).pig).toBe('IZZY')
  expect(await coming()).toEqual([])
  await beginTurn(page)
  await page.screenshot({ path: 'test-results/final-izzy.png' })
  await handOver(page)
  await expect.poll(async () => (await hud(page)).pig).not.toBe('IZZY')
  await beginTurn(page)
  await handOver(page)
  await expect.poll(coming).toEqual(['LE RENARD', 'BIG-MAT', 'YAKOBSKI', 'TAPAZUKI', 'HERR GUERIN'])
  expect((await hud(page)).pig).toBe('IZZY')
  await landed(page)
  // exe: 0x4A60E1 — each ACE is drawn in its own nation's uniform.
  expect((await enemy(page)).slice(1).map(({ wears, art, hat }) => ({ wears, art, hat }))).toEqual(
    [1, 2, 3, 4, 5].map((nation) => ({ wears: nation, art: 'pcace_me', hat: false }))
  )
  // …and handover 5 is the first ACE's.
  await beginTurn(page)
  await page.screenshot({ path: 'test-results/final-arrived.png' })
  await handOver(page)
  await beginTurn(page)
  await handOver(page)
  await expect.poll(async () => (await hud(page)).pig).toBe('LE RENARD')
  await beginTurn(page)
  await page.screenshot({ path: 'test-results/final-ace.png' })
  await handOver(page)
  await beginTurn(page)

  // Out through the pause menu's ABORT, a loss, whose debrief's SPACE is RETRY.
  await tap(page, 'pause')
  for (let row = 0; row < 4; row++) await tap(page, 'walkBack')
  await tap(page, 'fire')
  await tap(page, 'turnLeft')
  await tap(page, 'fire')
  // Asked on every frame: the look-around is 585 ms.
  await page.waitForFunction(() => window.pow?.loadingPig?.phase() === 'lookHere', undefined, { timeout: CROSSING_MS })
  await page.screenshot({ path: 'test-results/final-load-screen.png' })
  await passLoadingPig(page)
  await expect(page.locator('#debrief')).toBeVisible()
  const crossed = await lastCrossed(page)
  await tap(page, 'menuSelect')
  await expect.poll(() => page.evaluate(() => window.pow?.pigMap?.phase())).toBe('world')
  // exe: 0x47E8AC..0x47E8DA — RETRY passes by the load screen: the last
  // frame its grunt drew is still the one after the battle.
  expect(await lastCrossed(page)).toEqual(crossed)
  await intoTheMission(page)
  // exe: § RETRY — the launch 0x41A320 is not run again, so the same names,
  // voices and origins stand there.
  expect(await enemy(page)).toEqual(army)
  expect(app.errors()).toEqual([])
})
