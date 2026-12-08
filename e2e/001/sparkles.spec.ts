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
import { choose } from '../menu'
import { newGame, serialise } from '../../src/lib/game/save'
import { newSquad } from '../../src/lib/game/roster'

interface Point {
  x: number
  y: number
  age: number
}

interface SparkleHooks {
  pow?: {
    frontendParticles?: {
      counts(): { sparkles: number }
      sparkles(): Point[]
      sparkle(x: number, y: number): void
    }
    menu?: { flipping(): boolean }
    playerScreen?: { flipping(): boolean }
    careerPath?: { open(): boolean }
    pigMenu?: { open(): boolean }
  }
  /** The most trail sparkles seen on the list on any frame since it began. */
  trailWatch?: { most: number; stop: boolean }
}

const menuStanding = (page: Page): Promise<void> =>
  expect
    .poll(() => page.evaluate(() => (window as unknown as SparkleHooks).pow?.menu?.flipping() ?? true))
    .toBe(false)

const sparkles = (page: Page): Promise<Point[]> =>
  page.evaluate(() => {
    const hooks = (window as unknown as SparkleHooks).pow?.frontendParticles
    if (!hooks) throw new Error('the particle list is not exposed')
    return hooks.sparkles()
  })

test('the main menu glints, and only at its own five points', async ({ app }) => {
  const { page } = app
  await menuStanding(page)
  // exe: frontend/particles.md, 0x419320 — kind 1 glints one settled tick in
  // 90, 40 ms each: 3.6 s on average, so 30 s misses one once in 4000 runs.
  await expect
    .poll(async () => (await sparkles(page)).length, { message: 'the menu never glinted', timeout: 30_000 })
    .toBeGreaterThan(0)
  // exe: table 0x4C0740 — (22,173) (100,76) (189,112) (345,85) (510,114).
  const sites = ['22,173', '100,76', '189,112', '345,85', '510,114']
  for (const one of await sparkles(page)) expect(sites).toContain(`${one.x},${one.y}`)
  expect(app.errors()).toEqual([])
})

test('a sparkle is painted where it is born, adding light, and is gone again', async ({ app }) => {
  const { page } = app
  await menuStanding(page)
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
    const frame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => done()))
    await frame()
    const before = light()
    hooks.sparkle(360, 72)
    let most = 0
    let frames = 0
    while (hooks.counts().sparkles > 0 && frames < 240) {
      await frame()
      most = Math.max(most, light() - before)
      frames++
    }
    await frame()
    return { most, after: light() - before, gone: hooks.counts().sparkles === 0 }
  })
  // exe: 0x419650 — the `sparkle` texture on a square of 4..16 px at grey
  // 40..150 of 255, ADDED (flags 0x51): the box only gains, and gains.
  expect(seen.gone).toBe(true)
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
        [0, 1, 2, 3, 4, 5, 6, 7]
      ),
      new Date().toISOString()
    ),
    tokens: 1
  }
  // The folder holds `<slot>.json` (src/main/saves.ts).
  fs.mkdirSync(SAVE_DIR, { recursive: true })
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy7.json'), serialise(rich))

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
