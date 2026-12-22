// PHASE 001 - THE PROMOTION HINT, end to end: the squad of a team with points
// and no career comes up, the light goes to the first pig, the music stops and
// the sergeant says SGEN2201; then the music is back, the menus no longer puff
// or glint, and a second campaign gets nothing. Whom it is for, and the counts,
// are unit/promotionHint.spec.ts; this is the wiring.
//
// A launch of its own: the hint is given once a launch, and it stops the
// ambient particles other specs of the phase look at.

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { PHASE_ENV, TMP, launchApp } from '../launch'
import { tap } from '../controller'
import { holdClock, letClockGo } from '../heldClock'
import { openBattle } from '../load'
import { choose, leaveSquad, selection } from '../menu'
import { newArmySettings } from '../../src/lib/game/armySettings'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { newGame, serialise } from '../../src/lib/game/save'
import type { SaveGame } from '../../src/lib/game/save'
import { newSquad } from '../../src/lib/game/roster'

const SAVES = path.join(TMP, 'promotion-hint-saves')
const LINE = 'Speech/Sku1/Sarge/SGEN2201.wav'
/** Place 8 of the squad's list: where it opens (ui/playerScreen.ts). */
const START_MISSION = 8

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

interface HintHooks {
  sarge: { saying(): boolean; spoken(): string[]; stop(): void }
  frontMusic: { asked(): number | null; played(): { track: number; level: number }[] }
  frontendParticles: { counts(): { clouds: number; sparkles: number } }
  playerScreen: { flipping(): boolean }
  pigMenu: { open(): boolean }
}

/** What the sergeant, the disc and the squad stand at. */
const read = (
  page: Page
): Promise<{ saying: boolean; spoken: string[]; asked: number | null; played: { track: number; level: number }[]; still: boolean; menu: boolean }> =>
  page.evaluate(() => {
    const { pow } = window as unknown as { pow?: HintHooks }
    if (!pow) throw new Error('window.pow is missing')
    return {
      saying: pow.sarge.saying(),
      spoken: pow.sarge.spoken(),
      asked: pow.frontMusic.asked(),
      played: pow.frontMusic.played(),
      still: !pow.playerScreen.flipping(),
      menu: pow.pigMenu.open()
    }
  })

/** The most clouds and glints on the list over 1.5 s of the held clock with
 * every random number 0, which is a hit on each ambient arm's every tick
 * (`rand % n`, 0x419376, 0x419432). */
async function ambient(page: Page): Promise<{ clouds: number; sparkles: number }> {
  await holdClock(page)
  const most = await page.evaluate(async (tick) => {
    const { pow } = window as unknown as { pow?: HintHooks }
    if (!pow) throw new Error('window.pow is missing')
    if (!window.heldClock) throw new Error('the clock is running: hold it before stepping it')
    const random = Math.random
    const seen = { clouds: 0, sparkles: 0 }
    Math.random = () => 0
    try {
      for (let ms = 0; ms < 1500; ms += tick) {
        await window.heldClock.advance(tick)
        const { clouds, sparkles } = pow.frontendParticles.counts()
        seen.clouds = Math.max(seen.clouds, clouds)
        seen.sparkles = Math.max(seen.sparkles, sparkles)
      }
    } finally {
      Math.random = random
    }
    return seen
  }, FRAME_SECONDS * 1000)
  await letClockGo(page)
  return most
}

/** A campaign two missions in, three points unspent and all grunts. */
const team = (name: string): SaveGame => ({
  ...newGame(
    name,
    0,
    newSquad(['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY'], [0, 1, 2, 3, 4, 5, 6, 7], 0),
    new Date().toISOString()
  ),
  position: 2,
  tokens: 3
})

async function loadTeam(page: Page, name: string): Promise<void> {
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await choose(page, name, 'loadScreen')
  await expect(page.locator('#player')).toBeVisible()
}

test('#91 #698 the squad hints at a promotion once, and the menus are quiet after', async () => {
  test.setTimeout(90_000)
  rmSync(SAVES, { recursive: true, force: true })
  mkdirSync(SAVES, { recursive: true })
  writeFileSync(path.join(SAVES, 'savearmy0.json'), serialise(team('HINTED'), newArmySettings()))
  writeFileSync(path.join(SAVES, 'savearmy1.json'), serialise(team('SECOND'), newArmySettings()))
  const launched = await launchApp({ envFile: PHASE_ENV, saveDir: SAVES })
  const { page } = launched
  try {
    await expect(page.locator('#menu')).toBeVisible()
    await expect.poll(async () => (await read(page)).asked, { message: 'Track02 asked on the menu' }).toBe(2)
    // exe: 0x419630 - before the hint the menu both puffs and glints.
    await expect.poll(async () => (await ambient(page)).clouds, { timeout: 20_000 }).toBeGreaterThan(0)
    expect((await ambient(page)).sparkles).toBeGreaterThan(0)

    // exe: frontend/help-box.md § The hint, 0x42CCF0..0x42CD5E - with no key
    // pressed the light leaves START MISSION for the first pig, the music is
    // stopped and the sergeant speaks file 22's first line.
    await loadTeam(page, 'HINTED')
    await expect.poll(() => selection(page, 'playerScreen'), { message: 'the light on the first pig' }).toBe(0)
    await expect.poll(async () => (await read(page)).still, { message: 'the squad stands' }).toBe(true)
    const hinted = await read(page)
    expect(hinted.spoken).toEqual([LINE])
    expect(hinted.saying).toBe(true)
    expect(hinted.asked, 'the music is stopped under the line').toBeNull()
    await page.locator('#player-screen').screenshot({ path: test.info().outputPath('promotion-hint.png') })
    // The light is really there: SELECT opens the first pig's menu.
    await tap(page, 'menuSelect')
    await expect.poll(async () => (await read(page)).menu).toBe(true)
    await tap(page, 'menuBack')
    await expect.poll(async () => (await read(page)).menu).toBe(false)

    // exe: anim/cd-music.md § The keeper, 0x42753B - the line over (cut here,
    // it runs for half a minute), Track02 is back at 60 within 200 frames.
    await page.evaluate(() => (window as unknown as { pow: HintHooks }).pow.sarge.stop())
    await expect.poll(async () => (await read(page)).asked, { message: 'the music is back', timeout: 10_000 }).toBe(2)
    expect((await read(page)).played.at(-1)).toEqual({ track: 2, level: 60 })

    // exe: 0x419630 - the same menu, and nothing puffs or glints any more. The
    // squad's own pair (0x42D6DE) is let die out first.
    await leaveSquad(page)
    await expect
      .poll(
        () => page.evaluate(() => (window as unknown as { pow: HintHooks }).pow.frontendParticles.counts().clouds),
        { message: 'the squad\'s own steam dies out', timeout: 10_000 }
      )
      .toBe(0)
    expect(await ambient(page)).toEqual({ clouds: 0, sparkles: 0 })

    // exe: 0x42CD3E - once a launch: the next campaign opens on START MISSION.
    await loadTeam(page, 'SECOND')
    await expect.poll(async () => (await read(page)).still, { message: 'the squad stands' }).toBe(true)
    expect(await selection(page, 'playerScreen')).toBe(START_MISSION)
    expect((await read(page)).spoken).toEqual([LINE])

    // exe: 0x426CA0 frees the front end's sounds as it closes, the speech among
    // them (0x439B4D): a line still up is cut by leaving for a battle.
    await page.evaluate(() => {
      const { sarge } = (
        window as unknown as { pow: { sarge: { play(section: number, line: number): string; started(): Promise<void> } } }
      ).pow
      sarge.play(21, 1)
      return sarge.started()
    })
    expect((await read(page)).saying, 'the line is up').toBe(true)
    await openBattle(page, 'CAMP')
    expect((await read(page)).saying, 'the line is cut').toBe(false)
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
    rmSync(SAVES, { recursive: true, force: true })
  }
})
