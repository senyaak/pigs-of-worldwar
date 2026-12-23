// PHASE 002 (battle) — the dashboard at the launcher's three Display Modes: the
// same pixels of brass at each, against its own corner, edge or middle.
//
// Every piece's size and anchor is unit/dashboardAnchors.spec.ts, on made-up art.
// This is the PAINT CHECK (docs/testing.md) with the game's own: patches of the
// brass that nothing moves or lies over, read off the dashboard's canvas at
// 640x480 and looked for at the larger sizes where the exe puts them.
//
// exe: library/dashboard-anchors.md, 0x45467C..0x454785 — the places are moved
// and the sizes are not.

import type { Page } from '@playwright/test'
import { existsSync, rmSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { press, release, weaponOut } from '../controller'
import { PHASE_ENV, TMP, launchApp, writeLaunch } from '../launch'
import { openBattle } from '../load'
import { DetailLevel } from '../../src/lib/game/detailLevel'
import { DISPLAY_MODES } from '../../src/lib/game/launchSettings'
import type { DisplayMode } from '../../src/lib/game/launchSettings'
import { SKILL } from '../../src/lib/game/skills'

const DIR = path.join(TMP, 'dashboard-size')

test.describe.configure({ timeout: 120_000 })
test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) throw new Error(`no ${PHASE_ENV}: e2e/setup.ts writes it before a run`)
})
test.afterAll(() => rmSync(DIR, { recursive: true, force: true }))

/** A patch of the dashboard: its box, and the point of the picture the box is
 * measured from. */
interface Patch {
  from: (mode: DisplayMode) => readonly [number, number]
  x: number
  y: number
  width: number
  height: number
}

const PATCHES = {
  /** The clock's top, over its digits. Bottom right: 0x4546CC..0x4546F4. */
  clock: { from: ({ width, height }) => [width, height], x: -144, y: -100, width: 128, height: 30 },
  /** The weapon slot's cap, `ang5`. Top right: 0x45467C..0x454694. */
  dial: { from: ({ width }) => [width, 0], x: -36, y: 43, width: 24, height: 40 },
  /** The gauge's right end, past the slider's run. Bottom, centred:
   * 0x454720..0x454748. */
  gauge: { from: ({ width, height }) => [width / 2, height], x: 110, y: -64, width: 40, height: 64 },
  /** The skill menu's right rim. Right edge and the half height: 0x4592E0..
   * 0x459323. */
  menu: { from: ({ width, height }) => [width, height / 2], x: -12, y: -107, width: 12, height: 180 },
  /** The pause panel's right edge. The middle: 0x454850..0x4548A6. */
  pause: { from: ({ width, height }) => [width / 2, height / 2], x: 114, y: -150, width: 16, height: 300 }
} satisfies Record<string, Patch>

/** What a patch holds: how many of its pixels are painted, and all of them. */
interface Paint {
  painted: number
  pixels: string
}

const paintOf = (page: Page, mode: DisplayMode, { from, x, y, width, height }: Patch): Promise<Paint> => {
  const [left, top] = from(mode)
  return page.locator('#battle-hud').evaluate(
    (canvas, box) => {
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error('the dashboard is no canvas')
      const context = canvas.getContext('2d')
      if (!context) throw new Error('the dashboard canvas has no 2d context')
      const { data } = context.getImageData(box.x, box.y, box.width, box.height)
      let painted = 0
      for (let at = 3; at < data.length; at += 4) if (data[at] > 200) painted++
      return { painted, pixels: data.join(' ') }
    },
    { x: left + x, y: top + y, width, height }
  )
}

/** Each patch at a mode, with the thing it is of on the screen, and the pictures
 * of them. */
async function brassAt(mode: DisplayMode): Promise<Record<keyof typeof PATCHES, Paint>> {
  const launchFile = path.join(DIR, `${mode.width}.bin`)
  writeLaunch(launchFile, { adaptor: 0, mode, detail: DetailLevel.High })
  const { app, page } = await launchApp({ envFile: PHASE_ENV, launchFile })
  const shot = (name: string): Promise<Buffer> =>
    page.screenshot({ path: test.info().outputPath(`${name}-${mode.width}.png`) })
  await openBattle(page, 'CAMP')
  const clock = await paintOf(page, mode, PATCHES.clock)
  const dial = await paintOf(page, mode, PATCHES.dial)
  await shot('battle')

  // The menu's whole slide in is five pictures: its rim is home once it holds.
  await press(page, 'skills')
  await release(page, 'skills')
  await expect
    .poll(async () => (await paintOf(page, mode, PATCHES.menu)).painted, { message: 'the menu home' })
    .toBeGreaterThan(1000)
  const menu = await paintOf(page, mode, PATCHES.menu)
  await shot('menu')
  await press(page, 'skills')
  await release(page, 'skills')

  await page.evaluate((skill) => {
    const { pow } = window
    if (!pow || !pow.give) throw new Error('pow.give is missing')
    pow.give(skill)
  }, SKILL.BAZOOKA)
  await weaponOut(page)
  await press(page, 'fire')
  await expect
    .poll(async () => (await paintOf(page, mode, PATCHES.gauge)).painted, { message: 'the gauge up' })
    .toBeGreaterThan(0)
  const gauge = await paintOf(page, mode, PATCHES.gauge)
  await shot('gauge')
  await release(page, 'fire')

  await press(page, 'pause')
  await release(page, 'pause')
  await expect
    .poll(async () => (await paintOf(page, mode, PATCHES.pause)).painted, { message: 'the pause menu up' })
    .toBeGreaterThan(0)
  const pause = await paintOf(page, mode, PATCHES.pause)
  await shot('pause')
  await app.close()
  return { clock, dial, gauge, menu, pause }
}

test('the brass is the same pixels at 800x600 and 1024x768, each piece against its own edge', async () => {
  const [small, ...larger] = DISPLAY_MODES
  const home = await brassAt(small)
  for (const [name, { painted }] of Object.entries(home)) {
    expect(painted, `the ${name} is painted at ${small.width}x${small.height}`).toBeGreaterThan(100)
  }
  for (const mode of larger) {
    const there = await brassAt(mode)
    for (const name of Object.keys(PATCHES) as (keyof typeof PATCHES)[]) {
      expect(there[name].painted, `the ${name} at ${mode.width}x${mode.height}`).toBe(home[name].painted)
      expect(there[name].pixels === home[name].pixels, `the ${name}'s own pixels at ${mode.width}x${mode.height}`).toBe(true)
    }
  }
})
