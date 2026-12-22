// STANDALONE — the MOUSE drives the campaign screens end to end, with real
// pointer events through the un-letterboxing and the click queue
// (ui/mouseRows.ts): a menu bar and a LOAD slot.
//
// Each leg pins a bug play found on 2026-08-26, both invisible to the
// pow.* state probes because they lived in geometry and in tick order:
// - a click chosen INSIDE `advance` was undone by the same tick's
//   settled-screen latch — `phase = 'here'` ran right after `choose()` set
//   'leaving', and the LOAD screen's click died without a trace
//   (slotScreen/askTraining now latch from 'arriving' only);
// - and the whole click queue only matters if a parked pointer wakes a
//   screen at all, which is the menu leg.
//
// Standalone with its own env AND ITS OWN SAVE DIR: the campaign it names
// must never land in the shared _tmp/saves, where load.spec asserts a fresh
// one.

import path from 'node:path'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'

import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { GAME_DIR, launchApp, TMP } from './launch'
import { choose, FIRST_ARMY, leaveSquad, nameTeam, saveArmy } from './menu'

const ENV_DIR = path.join(TMP, 'mousecheck')

/** The screen has driven in and stands, so a click on it is taken. */
const stands = (page: Page, screen: 'menu' | 'playerScreen' | 'loadScreen'): Promise<void> =>
  expect
    .poll(
      () =>
        page.evaluate((which) => {
          const view = window.pow ? window.pow[which] : undefined
          if (!view) throw new Error(`window.pow.${which} is missing`)
          return view.flipping()
        }, screen),
      { message: `${screen} is still driving in` }
    )
    .toBe(false)

test('the mouse drives the menu and the load slots', async () => {
  test.setTimeout(180_000)
  mkdirSync(ENV_DIR, { recursive: true })
  const envFile = path.join(ENV_DIR, '.env')
  writeFileSync(envFile, '')
  const { app, page, errors } = await launchApp({ envFile, saveDir: path.join(ENV_DIR, 'saves') })
  try {
    await page.locator('#path-input').fill(GAME_DIR)
    await page.locator('#use-path').click()
    await expect(page.locator('#menu')).toBeVisible()

    const point = (canvas: string, ax: number, ay: number): Promise<{ x: number; y: number }> =>
      page.evaluate(
        ([id, x, y]) => {
          const c = document.getElementById(id as string) as HTMLCanvasElement
          const r = c.getBoundingClientRect()
          const s = Math.min(r.width / c.width, r.height / c.height)
          return {
            x: r.left + (r.width - c.width * s) / 2 + (x as number) * s,
            y: r.top + (r.height - c.height * s) / 2 + (y as number) * s
          }
        },
        [canvas, ax, ay]
      )

    // 1. The MENU by mouse alone: ONE PLAYER is the lit top bar.
    await stands(page, 'menu')
    const bar = await point('menu-screen', 364, 192)
    await page.mouse.move(bar.x - 3, bar.y)
    await page.mouse.move(bar.x, bar.y)
    await page.mouse.click(bar.x, bar.y)
    await expect(page.locator('#oneplayer')).toBeVisible({ timeout: 10_000 })

    // 2. To the squad screen by keys.
    await choose(page, 'NEW GAME', 'onePlayer')
    await expect(page.locator('#team')).toBeVisible()
    await choose(page, FIRST_ARMY, 'teamScreen')
    await nameTeam(page, 'MOUSE')
    await expect(page.locator('#player')).toBeVisible()
    await stands(page, 'playerScreen')

    // 3. The LOAD screen: the click on the lit occupied slot loads it, the
    // first one, saved there by keys.
    await saveArmy(page, 0)
    await stands(page, 'playerScreen')
    await leaveSquad(page)
    await choose(page, 'ONE PLAYER')
    await expect(page.locator('#oneplayer')).toBeVisible()
    await choose(page, 'LOAD GAME', 'onePlayer')
    await expect(page.locator('#load')).toBeVisible()
    await stands(page, 'loadScreen')
    const slot = await point('load-screen', 234, 120)
    await page.mouse.move(slot.x - 3, slot.y)
    await page.mouse.move(slot.x, slot.y)
    await page.mouse.click(slot.x, slot.y)
    await expect(page.locator('#player')).toBeVisible({ timeout: 15_000 })

    expect(errors).toEqual([])
  } finally {
    await app.close()
    rmSync(ENV_DIR, { recursive: true, force: true })
  }
})
