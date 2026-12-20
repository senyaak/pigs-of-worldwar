// PHASE 002 (battle) — the launcher's DETAIL LEVEL and DISPLAY MODE on the
// screen: which of a class's three models each pig is drawn in, what the map's
// trees become, the load screen's grunt, and the size the battle is drawn at.
//
// The rules themselves are unit/detailLevel.spec.ts and unit/treeSwap.spec.ts;
// this is that the battle and the front end go by them, on the installed maps
// and models. Each app is launched on a launcher's file of its own.

import { expect, leaveBattle, test } from '../app'
import type { Page } from '@playwright/test'
import { existsSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR, PHASE_ENV, TMP, launchApp, writeLaunch } from '../launch'
import type { Launched } from '../launch'
import { openBattle } from '../load'
import { DetailLevel } from '../../src/lib/game/detailLevel'
import type { DisplayMode } from '../../src/lib/game/launchSettings'
import { Bearing, CrossingClip, Under } from '../../src/lib/game/loadingPig/crossing'
import type { CrossingDraw } from '../../src/lib/game/loadingPig/crossing'
import { SHIPPED_PATCHES } from '../../src/lib/game/patches'
import { swapTrees } from '../../src/lib/game/treeSwap'
import { loadMapObjects } from '../../src/main/assets'

const DIR = path.join(TMP, 'detail-level')

test.describe.configure({ timeout: 120_000 })
test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})
test.afterAll(() => rmSync(DIR, { recursive: true, force: true }))

/** The game, started by a launcher told these. */
async function startedAt(detail: DetailLevel, mode: DisplayMode = { width: 640, height: 480 }): Promise<Launched> {
  const launchFile = path.join(DIR, `${DetailLevel[detail]}-${mode.width}.bin`)
  writeLaunch(launchFile, { adaptor: 0, mode, detail })
  return launchApp({ envFile: PHASE_ENV, launchFile })
}

/** Which model each pig in front of the camera was last drawn in, and how far off
 * it stood. One behind the eye is not drawn at all (dll 0x1000DB69). */
const bodies = async (page: Page): Promise<{ id: number; model: string; depth: number }[]> => {
  const all = await page.evaluate(() => {
    const pow = window.pow
    if (!pow || !pow.debug) throw new Error('no battle is up')
    return pow.debug.bodies()
  })
  return all.filter(({ depth }) => depth > 0)
}

/** How many of each plant the map has on its ground, by model. */
async function plants(page: Page): Promise<Record<string, number>> {
  const names = await page.evaluate(() => {
    const pow = window.pow
    if (!pow || !pow.debug) throw new Error('no battle is up')
    return pow.debug.props().at.map((prop) => prop.name)
  })
  const counts: Record<string, number> = {}
  for (const name of names) if (/^(TREE|BUSH|STUMP)/.test(name)) counts[name] = (counts[name] ?? 0) + 1
  return counts
}
const sum = (counts: Record<string, number>, of: RegExp): number =>
  Object.entries(counts).reduce((all, [name, count]) => (of.test(name) ? all + count : all), 0)

/** The grunt's model in a frame of its crossing: at the far end of its run and
 * at the near one (frontend/display-overlay.md, z 1000 and 112). */
async function gruntAt(page: Page, z: number): Promise<string | null> {
  const draw: CrossingDraw = {
    x: 0,
    y: -20,
    z,
    bearing: Bearing.Right,
    clip: CrossingClip.LookingAround,
    phase: 0,
    alpha: 255,
    veil: 0,
    under: Under.Copy
  }
  return page.evaluate(async (placed) => {
    const grunt = window.pow ? window.pow.loadingPig : undefined
    if (!grunt) throw new Error('no pow.loadingPig')
    await grunt.paint(0, placed, true)
    const model = grunt.model()
    grunt.close()
    return model
  }, draw)
}

/** The two layers of the battle's picture, in their own pixels. */
const picture = (page: Page): Promise<number[][]> =>
  page
    .locator('#battle-canvas canvas')
    .evaluateAll((layers) => layers.map((layer) => (layer instanceof HTMLCanvasElement ? [layer.width, layer.height] : [])))

test('R6: the trees High has no model for are the ones the exe leaves undrawn', async () => {
  // exe: frontend/detail-level.md § On the shipped maps, `detail-level-trees.py`
  // — 0x4A7240 swaps without asking the archive; these four maps have no "H"
  // model of these trees, and every other map has all of its own.
  const maps = path.join(GAME_DIR, 'Maps')
  const missing: Record<string, Record<string, number>> = {}
  // The GEN files are left out, as the note leaves them: a generated level is
  // built from its own list.
  for (const file of readdirSync(maps).filter((name) => /^(?!GEN).*\.POG$/i.test(name))) {
    const { objects, props } = await loadMapObjects(path.join(maps, file))
    const modelled = new Set(props.map((prop) => prop.name))
    // Every version a pick may land on, not one roll's.
    for (const roll of [0, 1, 2]) {
      const high = swapTrees(objects, {
        level: DetailLevel.High,
        networkGame: false,
        random: () => roll / 0x8000,
        modelled,
        patches: SHIPPED_PATCHES
      })
      const gone: Record<string, number> = {}
      objects.forEach(({ name }, at) => {
        if (/^(TREE|BUSH|STUMP)/.test(name) && !modelled.has(high[at].name)) gone[name] = (gone[name] ?? 0) + 1
      })
      if (Object.keys(gone).length === 0) continue
      const map = path.parse(file).name.toUpperCase()
      if (missing[map] !== undefined) expect(missing[map], `${map}, every version`).toEqual(gone)
      missing[map] = gone
    }
  }
  expect(missing).toEqual({ SNAKE: { TREEP: 164 }, DEMO2: { TREEP: 27 }, DEMO: { TREEPA: 22 }, EASY: { TREEG: 1 } })
})

test('High: three models by distance, the "H" trees, and SNAKE’s trees not drawn', async () => {
  const { app, page } = await startedAt(DetailLevel.High)
  // BOOM opens with its squad under the camera and the enemy across the map.
  await openBattle(page, 'BOOM')
  // exe: frontend/detail-level.md § The two distances — nearer than 1500 the
  // finest, than 4500 the middle, else the coarsest (dll 0x10011F8A..0x10011FCA);
  // each a triple of british.mad, `pcgru_hi`, `pcgru_me`, `gr_hi`.
  const seen = await bodies(page)
  for (const { model, depth } of seen) {
    const wanted = depth < 1500 ? /^pc..._hi$/ : depth < 4500 ? /^pc..._me$/ : /^.._hi$/
    expect(model, `a pig ${Math.round(depth)} in front of the camera`).toMatch(wanted)
  }
  const drawn = JSON.stringify(seen)
  expect(seen.some(({ model }) => /^pc..._hi$/.test(model)), drawn).toBe(true)
  expect(seen.some(({ model }) => /^pc..._me$/.test(model)), drawn).toBe(true)
  expect(seen.some(({ model }) => /^.._hi$/.test(model)), drawn).toBe(true)
  await page.screenshot({ path: test.info().outputPath('boom-high.png') })

  // exe: frontend/detail-level.md § The tree swap — at High no plain tree or bush
  // is left (0x4A7289..0x4A73AA), and CAMP's archive has every "H" model.
  await openBattle(page, 'CAMP')
  const high = await plants(page)
  expect(sum(high, /^(TREE(B|G|P|PA|W)|BUSH\d)$/), JSON.stringify(high)).toBe(0)
  expect(Object.keys(high).filter((name) => /^TREEPH/.test(name)).sort()).toEqual(['TREEPH', 'TREEPH1', 'TREEPH2'])
  await page.screenshot({ path: test.info().outputPath('camp-high.png') })

  // exe: frontend/detail-level.md § On the shipped maps — SNAKE's 164 TREEP have
  // no "H" model in its archive: nothing is drawn of them (0x45E1BD).
  await openBattle(page, 'SNAKE')
  const snake = await plants(page)
  expect(sum(snake, /^TREEP(H\d?)?$/), JSON.stringify(snake)).toBe(0)
  await page.screenshot({ path: test.info().outputPath('snake-high.png') })
  await app.close()
})

test('Medium, at 800x600: no finest model, the plain trees, and the grunt at it once a battle has ended', async () => {
  const { app, page } = await startedAt(DetailLevel.Medium, { width: 800, height: 600 })
  // exe: frontend/detail-level.md § The two distances — until a battle the
  // library holds High's distances (dll 0x1002ECA0, 0x1002ECA4).
  expect([await gruntAt(page, 1000), await gruntAt(page, 112)]).toEqual(['pcgru_hi', 'pcgru_hi'])

  await openBattle(page, 'SNAKE')
  // exe: library/display-mode.md — the battle runs at the mode chosen.
  expect(await picture(page)).toEqual([
    [800, 600],
    [800, 600]
  ])
  for (const { model, depth } of await bodies(page)) {
    expect(model, `a pig ${Math.round(depth)} in front of the camera`).toMatch(depth < 1500 ? /^pc..._me$/ : /^.._hi$/)
  }
  // exe: frontend/detail-level.md § On the shipped maps — drawn at Medium.
  const plain = await plants(page)
  expect(sum(plain, /H\d?$/), JSON.stringify(plain)).toBe(0)
  expect(plain['TREEP']).toBeGreaterThanOrEqual(164)
  await page.screenshot({ path: test.info().outputPath('snake-medium.png') })

  // exe: frontend/detail-level.md — 0x47E5F8, after the battle: the menus' pigs
  // are at the player's level, and the front end is at 640x480 again.
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect([await gruntAt(page, 1000), await gruntAt(page, 112)]).toEqual(['pcgru_me', 'pcgru_me'])
  expect(
    await page.locator('#menu-screen').evaluate((menu) => (menu instanceof HTMLCanvasElement ? [menu.width, menu.height] : []))
  ).toEqual([640, 480])
  await app.close()
})

test('Low, at 1024x768: the coarsest model at every distance, the grunt’s too', async () => {
  const { app, page } = await startedAt(DetailLevel.Low, { width: 1024, height: 768 })
  await openBattle(page, 'CAMP')
  expect(await picture(page)).toEqual([
    [1024, 768],
    [1024, 768]
  ])
  // exe: frontend/detail-level.md § The two distances — −1 and −1 (dll
  // 0x1000FD35, 0x1000FD3F).
  for (const { model } of await bodies(page)) expect(model).toMatch(/^.._hi$/)
  expect(sum(await plants(page), /H\d?$/)).toBe(0)
  await page.screenshot({ path: test.info().outputPath('camp-low.png') })
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(await gruntAt(page, 1000)).toBe('gr_hi')
  await app.close()
})
