// PHASE 001 — the frontend's SPARKLES: grey glints ADDED to the screen under
// them (ui/particles/list.ts, ui/particles/sparkles.ts; the numbers are held
// in unit/sparkles.spec.ts). What this spec owns is the screen: that the main
// menu glints at its own points, that a glint is really painted, and that a
// flying coin leaves a trail of them on the squad.

import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { SAVE_DIR } from '../launch'
import { tap } from '../controller'
import { holdClock } from '../heldClock'
import { choose } from '../menu'
import { newGame, serialise } from '../../src/lib/game/save'
import { newArmySettings } from '../../src/lib/game/armySettings'
import { newSquad } from '../../src/lib/game/roster'

interface Point {
  x: number
  y: number
  age: number
}

interface SparkleHooks {
  pow?: {
    frontendParticles?: {
      counts(): { clouds: number; sparkles: number }
      sparkles(): Point[]
      sparkle(x: number, y: number): void
    }
    menu?: { flipping(): boolean }
    playerScreen?: { flipping(): boolean }
    careerPath?: { open(): boolean }
    pigMenu?: { open(): boolean }
  }
  /** Every point a sparkle stood on, on any frame since it began. */
  glintWatch?: { seen: string[]; stop: boolean }
  /** The most trail sparkles seen on the list on any frame since it began. */
  trailWatch?: { most: number; stop: boolean }
}

const menuStanding = (page: Page): Promise<void> =>
  expect
    .poll(() => page.evaluate(() => (window as unknown as SparkleHooks).pow?.menu?.flipping() ?? true))
    .toBe(false)

test('the main menu glints, and only at its own five points', async ({ app }) => {
  const { page } = app
  // The fixture's reset and the menu's flip come out of the test's own time.
  test.setTimeout(75_000)
  await menuStanding(page)
  // Watch the list on every painted frame, not by polling it: a glint lives
  // nine ticks, 0.36 s (exe: 0x419620), and a poll a second apart would see
  // about a third of them. Every point any sparkle stood on is kept.
  await page.evaluate(() => {
    const hooks = window as unknown as SparkleHooks
    const particles = hooks.pow?.frontendParticles
    if (!particles) throw new Error('the particle list is not exposed')
    const watch = { seen: [] as string[], stop: false }
    hooks.glintWatch = watch
    const look = (): void => {
      for (const one of particles.sparkles()) {
        const point = `${one.x},${one.y}`
        if (!watch.seen.includes(point)) watch.seen.push(point)
      }
      if (!watch.stop) requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  // exe: frontend/particles.md, 0x419320 — kind 1 glints on a settled tick
  // with chance 1/90, a tick 40 ms (0x48F02B). 50 s is 1250 ticks, and none
  // of them glints with chance (89/90)^1250, about 1 in 1.2 million.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as SparkleHooks).glintWatch?.seen.length ?? 0), {
      message: 'the menu never glinted',
      timeout: 50_000
    })
    .toBeGreaterThan(0)
  const seen = await page.evaluate(() => {
    const watch = (window as unknown as SparkleHooks).glintWatch
    if (!watch) throw new Error('the glint watch is gone')
    watch.stop = true
    return watch.seen
  })
  // exe: table 0x4C0740 — (22,173) (100,76) (189,112) (345,85) (510,114);
  // every point a glint was seen at is one of them.
  const sites = ['22,173', '100,76', '189,112', '345,85', '510,114']
  for (const point of seen) expect(sites).toContain(point)
  expect(app.errors()).toEqual([])
})

test('a sparkle is painted where it is born, adding light, and is gone again', async ({ app }) => {
  const { page } = app
  await menuStanding(page)
  await holdClock(page)
  // Over the title plate (261..469 × 112..176), which stands still once the
  // menu has; the steam enters at x 20 and 620, far from it.
  const seen = await page.evaluate(async () => {
    const hooks = (window as unknown as SparkleHooks).pow?.frontendParticles
    const element = document.getElementById('menu-screen') as HTMLCanvasElement | null
    const context = element?.getContext('2d')
    if (!hooks || !context) throw new Error('no particle list or no menu canvas')
    // A sparkle at (360, 72) is centred on (360, 144) of the screen, 16 px
    // across at its widest.
    const box = { x: 360 - 10, y: 144 - 10, w: 20, h: 20 }
    const light = (): number => {
      const pixels = context.getImageData(box.x, box.y, box.w, box.h).data
      let sum = 0
      for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2]
      return sum
    }
    const { heldClock } = window
    if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
    // Steam let out before this can be over the box by then: from the right it is
    // there 16 ticks after it is let out (vx -12 from x 620, 0x4C0808). What is
    // let out from here on comes too late, a sparkle being gone in ten.
    await heldClock.until('the steam off the screen', () => hooks.counts().clouds === 0, 30_000)
    const before = light()
    hooks.sparkle(360, 72)
    let most = 0
    // This one alone: a glint of the menu's own would draw the wait out.
    const gone = (): boolean => {
      most = Math.max(most, light() - before)
      return !hooks.sparkles().some((one) => one.x === 360 && one.y === 72)
    }
    await heldClock.until('the sparkle gone again', gone, 4000)
    await heldClock.frame()
    return { most, after: light() - before }
  })
  // exe: 0x419650 — the `sparkle` texture on a square of 4..16 px at grey
  // 40..150 of 255, ADDED (flags 0x51): the box only gains, and gains.
  expect(seen.most).toBeGreaterThan(300)
  // exe: 0x419620 — dead on its ninth update, so the box is as it was.
  expect(Math.abs(seen.after)).toBeLessThan(seen.most / 4)
  expect(app.errors()).toEqual([])
})

test('a coin paid out of the pile trails sparkles behind it', async ({ app }) => {
  const { page } = app
  // A campaign with a token in the bank, planted as a save file — the menus
  // never grant one, only a mission does.
  const rich = {
    ...newGame(
      'SHINY',
      0,
      newSquad(
        ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY'],
        [0, 1, 2, 3, 4, 5, 6, 7],
        0
      ),
      new Date().toISOString()
    ),
    tokens: 1,
    // No promotion hint (lib/game/promotionHint.ts): it would move the light
    // and stop the worker's ambient steam and glints for good.
    careerChosen: true
  }
  // The folder holds `<slot>.json` (src/main/saves.ts).
  fs.mkdirSync(SAVE_DIR, { recursive: true })
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy7.json'), serialise(rich, newArmySettings()))

  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await choose(page, 'SHINY', 'loadScreen')
  await expect(page.locator('#player')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as SparkleHooks).pow?.playerScreen?.flipping() ?? true))
    .toBe(false)

  // Two down to the first pig, PROMOTE, and CAREER PATH opens on a GRUNT.
  await tap(page, 'menuDown')
  await tap(page, 'menuDown')
  await tap(page, 'menuSelect')
  await expect.poll(() => page.evaluate(() => (window as unknown as SparkleHooks).pow?.pigMenu?.open())).toBe(true)
  await tap(page, 'menuSelect')
  await expect.poll(() => page.evaluate(() => (window as unknown as SparkleHooks).pow?.careerPath?.open())).toBe(true)

  // Watch the list every painted frame while the token is paid: a trail
  // sparkle stands within a few px of the coin's column (x 323 falling
  // towards 320, `ui/playerScreen.ts`), below the squad's own glint points.
  await page.evaluate(() => {
    const hooks = window as unknown as SparkleHooks
    const particles = hooks.pow?.frontendParticles
    if (!particles) throw new Error('the particle list is not exposed')
    const watch = { most: 0, stop: false }
    hooks.trailWatch = watch
    const look = (): void => {
      const trail = particles.sparkles().filter((one) => Math.abs(one.x - 321) <= 30 && one.y >= 170)
      watch.most = Math.max(watch.most, trail.length)
      if (!watch.stop) requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  // ENGINEER's first step, for the one token: the coin flies off the pile.
  await tap(page, 'menuRight')
  await tap(page, 'menuSelect')
  await expect.poll(() => page.evaluate(() => (window as unknown as SparkleHooks).pow?.careerPath?.open())).toBe(false)
  // exe: 0x4198E1..0x419928 — one sparkle a tick round the coin, each alive
  // nine updates (0x419620): a coin in the air a few ticks has several behind
  // it at once.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as SparkleHooks).trailWatch?.most ?? 0), {
      message: 'the coin left no trail'
    })
    .toBeGreaterThanOrEqual(4)
  await page.evaluate(() => {
    const watch = (window as unknown as SparkleHooks).trailWatch
    if (watch) watch.stop = true
  })
  expect(app.errors()).toEqual([])
})
