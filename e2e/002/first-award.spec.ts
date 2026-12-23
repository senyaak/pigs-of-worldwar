// PHASE 002 - THE FIRST AWARD FLIES IN AS THE SQUAD DOES (#794): ESTU, the
// campaign's first mission that pays, is won, and the squad comes up out of the
// load screen. Its tokens start with the squad's slide-in, not after it, and the
// sergeant's promotion hint comes as the first of them has landed. The chain is
// read in the disasm repo's `frontend/coins.md` and `frontend/particles.md`, the
// hint in `frontend/help-box.md`; what starts the chain is pinned pure in
// unit/settledFlag.spec.ts, whom the hint is for in unit/promotionHint.spec.ts.
//
// A launch of its own: the hint is given once a launch, and it stops the
// ambient particles other specs look at.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { PHASE_ENV, TMP, launchApp } from '../launch'
import { beginTurn, landed, tap } from '../controller'
import { holdClock } from '../heldClock'
import { passLoadingPig } from '../loadingPig'
import { choose, squadStands } from '../menu'
import { expectPaper } from '../paper'
import { newArmySettings } from '../../src/lib/game/armySettings'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { skinOf } from '../../src/lib/game/nations'
import { FRONT_PAGES } from '../../src/lib/game/newspaper'
import { newGame, serialise } from '../../src/lib/game/save'
import { newSquad } from '../../src/lib/game/roster'

const SAVES = path.join(TMP, 'first-award-saves')
const LINE = 'Speech/Sku1/Sarge/SGEN2201.wav'
const NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']
/** The squad's list opens on START MISSION, place 8 (ui/playerScreen.ts). */
const START_MISSION = 8

/** The squad as one drawn frame shows it. */
interface Look {
  /** The app's own time, ms. */
  at: number
  /** Whether the squad is still sliding in. */
  arriving: boolean
  /** The points the board writes. */
  points: string
  /** The place lit. */
  lit: number
  sparkles: number
}

interface Hooks {
  pow: {
    debug: { squads(): { pigs: { id: number }[] }[]; fell(id: number): void; hurryTurn(seconds: number): void }
    pigMap: { phase(): string }
    briefing: { ready(): boolean }
    sarge: { spoken(): string[] }
    playerScreen: { flipping(): boolean; board(): string[]; selected(): number }
    frontendParticles: { sparkles(): unknown[] }
  }
  arrival?: Look[]
  /** The canvas with tokens in the air and the squad not yet home. */
  arrivalPicture?: string
}

/** The load screen, the world map's three pages and the briefing, up to the
 * squads on the ground. */
async function intoTheMission(page: Page): Promise<void> {
  await passLoadingPig(page)
  for (const phase of ['world', 'zoom', 'region']) {
    await expect.poll(() => page.evaluate(() => (window as unknown as Hooks).pow.pigMap.phase())).toBe(phase)
    await tap(page, 'menuSelect')
  }
  await expect(page.locator('#briefing')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Hooks).pow.briefing.ready()), {
      message: 'the briefing is still loading the level',
      timeout: 20_000
    })
    .toBe(true)
  await tap(page, 'menuSelect')
  await expect(page.locator('#battle')).toBeVisible()
  await landed(page)
  await beginTurn(page)
}

test('#794 R2: the first award flies in as the squad arrives, and the hint waits for its first token', async () => {
  // One battle, the pig map, and three load screens.
  test.setTimeout(240_000)
  rmSync(SAVES, { recursive: true, force: true })
  mkdirSync(SAVES, { recursive: true })
  const team = {
    ...newGame('PAIDUP', 0, newSquad(NAMES, [0, 1, 2, 3, 4, 5, 6, 7], 0), new Date().toISOString()),
    position: 1,
    tokens: 0
  }
  writeFileSync(path.join(SAVES, 'savearmy0.json'), serialise(team, newArmySettings()))
  const launched = await launchApp({ envFile: PHASE_ENV, saveDir: SAVES })
  const { page } = launched
  try {
    await expect(page.locator('#menu')).toBeVisible()
    await choose(page, 'ONE PLAYER')
    await expect(page.locator('#oneplayer')).toBeVisible()
    await choose(page, 'LOAD GAME', 'onePlayer')
    await expect(page.locator('#load')).toBeVisible()
    await choose(page, 'PAIDUP', 'loadScreen')
    await expect(page.locator('#player')).toBeVisible()
    await squadStands(page)
    await choose(page, 'START MISSION', 'playerScreen')
    await intoTheMission(page)
    await page.evaluate(() => {
      const { debug } = (window as unknown as Hooks).pow
      for (const pig of debug.squads()[1].pigs) debug.fell(pig.id)
      // The verdict is asked at the handover (lib/game/battle/handover.ts).
      debug.hurryTurn(0.1)
    })
    await expect(page.locator('#loading-pig'), 'the battle did not end').toBeVisible({ timeout: 60_000 })
    await passLoadingPig(page)
    await expect(page.locator('#debrief')).toBeVisible()
    await tap(page, 'menuSelect')
    await expect(page.locator('#paper')).toBeVisible()
    // #887 R1. exe: nobody lost and two points, one for finishing and one for
    // all through (0x4848F1), so `pic01` (0x45C724, 0x45C74E), and story
    // 1 + 2 mod 4 at the position won to (0x45C72D..0x45C74D).
    await expectPaper(page, FRONT_PAGES[skinOf(team.nation)], { photo: 1, story: 3 })
    await page.screenshot({ path: test.info().outputPath('paper-estu.png') })
    // The battle's own lines, which he has said already.
    const said = await page.evaluate(() => (window as unknown as Hooks).pow.sarge.spoken().length)

    // Every drawn frame of the squad from its first, which is the only place
    // its arrival can be seen whole.
    await page.evaluate(() => {
      const hooks = window as unknown as Hooks
      const canvas = document.getElementById('player-screen') as HTMLCanvasElement
      const panel = document.getElementById('player')
      if (!panel) throw new Error('no squad panel')
      const looks: Look[] = []
      hooks.arrival = looks
      const look = (): void => {
        requestAnimationFrame(look)
        if (!panel.checkVisibility()) return
        const { playerScreen, frontendParticles } = hooks.pow
        const now: Look = {
          at: performance.now(),
          arriving: playerScreen.flipping(),
          points: playerScreen.board()[0],
          lit: playerScreen.selected(),
          sparkles: frontendParticles.sparkles().length
        }
        looks.push(now)
        if (now.arriving && now.sparkles >= 6) hooks.arrivalPicture = canvas.toDataURL('image/png')
      }
      requestAnimationFrame(look)
    })
    await tap(page, 'menuSelect')
    await passLoadingPig(page)
    await expect(page.locator('#player')).toBeVisible()
    // The rest on the held clock, a frame at a time, so that no tick of it is
    // drawn together with the next: an award's token is in the air for 14
    // ticks at the least.
    await holdClock(page)
    await page.evaluate(async () => {
      if (!window.heldClock) throw new Error('the clock is running: hold it before stepping it')
      const { playerScreen } = (window as unknown as Hooks).pow
      await window.heldClock.until('the light on the first pig', () => playerScreen.selected() === 0, 10_000)
      await window.heldClock.advance(200)
    })
    const { looks, picture } = await page.evaluate(() => {
      const hooks = window as unknown as Hooks
      return { looks: hooks.arrival ?? [], picture: hooks.arrivalPicture ?? null }
    })
    if (picture !== null) {
      writeFileSync(test.info().outputPath('first-award.png'), Buffer.from(picture.split(',')[1], 'base64'))
    }
    const told = looks.filter((one, i) => i === 0 || JSON.stringify({ ...one, at: 0 }) !== JSON.stringify({ ...looks[i - 1], at: 0 }))
    const story = told.map((one) => `${Math.round(one.at - looks[0].at)} ms ${one.arriving ? 'arriving' : 'home'} ${one.points} lit ${one.lit} glints ${one.sparkles}`).join('\n')

    // exe: 0x4287CB..0x428830 starts the chain on the first tick the squad is
    // walked with the settled flag set, and the walker sets it all through a
    // record's arrival (0x427879); the whole award leaves the number at once
    // (0x419762), and each token in the air leaves a glint a tick (0x4198E1).
    const flying = looks.filter((one) => one.arriving && one.points === '0')
    expect(flying.length, `the tokens did not start while the squad slid in:\n${story}`).toBeGreaterThan(0)
    expect(Math.max(...flying.map((one) => one.sparkles)), `no token's trail while the squad slid in:\n${story}`).toBeGreaterThanOrEqual(4)

    // exe: 0x42CCF0..0x42CD17 asks for a point, so the hint waits for the first
    // token to land (0x4197E2); and it is asked after the walker (0x42775B) and
    // before the pump that lands one (0x42766F), so it comes the tick after.
    const landing = looks.findIndex((one, i) => i > 0 && looks[i - 1].points === '0' && one.points === '1')
    const hint = looks.findIndex((one) => one.lit === 0)
    expect(landing, `no token landed:\n${story}`).toBeGreaterThan(0)
    expect(looks[landing].lit, `the light as the first token lands:\n${story}`).toBe(START_MISSION)
    expect(looks[hint].at - looks[landing].at, `the hint after the landing, ms:\n${story}`).toBeLessThanOrEqual(FRAME_SECONDS * 1000 + 1000 / 60)
    const spoken = await page.evaluate(() => (window as unknown as Hooks).pow.sarge.spoken())
    expect(spoken.slice(said)).toEqual([LINE])
  } finally {
    await launched.app.close()
    rmSync(SAVES, { recursive: true, force: true })
  }
})
