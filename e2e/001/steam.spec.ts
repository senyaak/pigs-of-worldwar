// PHASE 001 — the frontend's STEAM: clouds of grey puffs, ADDED to the screen
// under them (ui/particles/list.ts, ui/particles/steam.ts; the numbers are
// held in unit/steamClouds.spec.ts). What this spec owns is the screen: that a
// cloud is really painted on the menu and on the squad, and that the squad
// puffs its pair as it arrives and as it is left.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { tap } from '../controller'
import { FIRST_ARMY, TEST_TEAM, choose, nameTeam } from '../menu'

interface ParticleHooks {
  pow?: {
    frontendParticles?: {
      counts(): { clouds: number; puffs: number }
      steam(x: number, y: number, vx: number, vy: number): void
    }
    menu?: { flipping(): boolean }
    playerScreen?: { flipping(): boolean }
  }
}

const counts = (page: Page): Promise<{ clouds: number; puffs: number }> =>
  page.evaluate(() => {
    const hooks = (window as unknown as ParticleHooks).pow?.frontendParticles
    if (!hooks) throw new Error('the particle list is not exposed')
    return hooks.counts()
  })

/** No cloud on the list — ambient ones die 51 ticks after birth. */
const listEmpty = (page: Page): Promise<void> =>
  expect
    .poll(async () => (await counts(page)).clouds, { message: 'a cloud is still on the list', timeout: 15_000 })
    .toBe(0)

/** The summed channels of a box of a canvas — steam can only ADD to it. */
const light = (page: Page, canvas: string, box: { x: number; y: number; w: number; h: number }): Promise<number> =>
  page.evaluate(
    ({ id, box }) => {
      const element = document.getElementById(id) as HTMLCanvasElement
      const context = element.getContext('2d')
      if (!context) return -1
      const pixels = context.getImageData(box.x, box.y, box.w, box.h).data
      let sum = 0
      for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2]
      return sum
    },
    { id: canvas, box }
  )

/**
 * Spawn a still cloud at a point of the frontend's half-height space and read
 * what it adds to the canvas round it: the box the puffs lie in, before the
 * cloud and once a few puffs are out. The box sits clear of anything the
 * screen animates once it stands.
 */
async function paintedSteam(page: Page, canvas: string, x: number, y: number): Promise<number> {
  const box = { x: x - 20, y: y * 2 - 20, w: 40, h: 40 }
  const before = await light(page, canvas, box)
  await page.evaluate(
    ({ x, y }) => (window as unknown as ParticleHooks).pow?.frontendParticles?.steam(x, y, 0, 0),
    { x, y }
  )
  await expect.poll(async () => (await counts(page)).puffs, { message: 'the cloud breathes' }).toBeGreaterThanOrEqual(4)
  const after = await light(page, canvas, box)
  return (after - before) / (box.w * box.h * 3)
}

test('a steam cloud is painted over the main menu, adding light', async ({ app }) => {
  const { page } = app
  await expect
    .poll(() => page.evaluate(() => (window as unknown as ParticleHooks).pow?.menu?.flipping() ?? true))
    .toBe(false)
  await listEmpty(page)
  // Over the title plate (261..469 × 112..176), which stands still once the
  // menu has: a third of the way across, so no ambient cloud — they enter at
  // x 20 and 620, twelve a tick — reaches it in the few ticks this takes.
  const added = await paintedSteam(page, 'menu-screen', 360, 72)
  // Each puff is the 32×32 `steam` at grey 80 of 255 and up, ADDED: four or
  // more of them lift every channel of the box by tens, never by nothing.
  expect(added).toBeGreaterThan(10)
  expect(app.errors()).toEqual([])
})

test('the squad puffs its pair as it arrives and as it is left', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  // SELECT TEAM and the name entry spawn nothing, so once the menus' ambient
  // clouds are gone the list stays empty until the squad.
  await listEmpty(page)
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await nameTeam(page, TEST_TEAM)
  await expect(page.locator('#player')).toBeVisible()
  // exe: frontend/particles.md, 0x42A399 — the squad arriving after a record
  // has left spawns the pair (600, 0) and (40, 256).
  expect((await counts(page)).clouds).toBe(2)

  // Painted on the squad too: over the empty middle, once the pair is gone.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as ParticleHooks).pow?.playerScreen?.flipping() ?? true))
    .toBe(false)
  await listEmpty(page)
  expect(await paintedSteam(page, 'player-screen', 320, 40)).toBeGreaterThan(10)
  await listEmpty(page)

  // exe: 0x42D6DE off the leave hook 0x42D680 (back, 0x42DB95) — the pair
  // again as the squad is left, and it is seen over the screen that follows —
  // REALLY QUIT?, which ESC on the squad opens (0x47ECE1).
  await tap(page, 'menuEscape')
  await expect(page.locator('#reallyquit')).toBeVisible()
  expect((await counts(page)).clouds).toBeGreaterThanOrEqual(2)
  expect(app.errors()).toEqual([])
})
