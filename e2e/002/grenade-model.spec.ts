// PHASE 002 — a thrown grenade flies as its OWN model, `WE_GRE2`, and not as
// the `WE_GREN` that was in the hand.
//
// exe: objects/name-table.md, 0x4D9680 — a projectile's id indexes the object
// name table, and the grenade's id is 412 (skill record +0x10, 0x4D7900), which
// is the pointer at 0x4D9CF0 to the string `WE_GRE2` at 0x4D9F64. The cluster's
// 413, high explosive's 417 and the super grenade's 420 point at the same one.
//
// Read off the DRAWN node, and then on the canvas (docs/testing.md: a debug
// read is not a paint check): the same frozen frame drawn with the lob's mesh
// and without it, from close by, must differ where the mesh projects.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { beginTurn, holding, press, release, warp } from '../controller'
import { openBattle } from '../load'
import { parseArchive } from '../../src/lib/formats/mad'
import { parsePog } from '../../src/lib/formats/pog'
import { DUMMY_MODEL, targetsOf } from '../../src/lib/game/targets'
import { SPAWNED_MODELS, projectileModel } from '../../src/lib/game/ammo'
import { weaponModelName } from '../../src/lib/game/weapons'

const GRENADE = 19
const MODEL = 'WE_GRE2'

/** The model names an archive holds, upper-cased, one per model. */
const modelsIn = (file: string): Set<string> =>
  new Set(
    parseArchive(readFileSync(file)).entries
      .filter((entry) => /\.vtx$/i.test(entry.name))
      .map((entry) => entry.name.replace(/\.vtx$/i, '').toUpperCase())
  )

test('the grenade family flies as WE_GRE2, out of every map’s own archive', () => {
  // exe: objects/name-table.md — ids 412, 413, 417 and 420 (skills 19, 20, 21,
  // 27, record +0x10 at 0x4D7900 + 0x50·(skill − 19)) are all `WE_GRE2`.
  for (const skill of [19, 20, 21, 27]) expect(projectileModel(skill), `skill ${skill}`).toBe(MODEL)
  // …and what is in the HAND is a different model, which is the whole point.
  expect(weaponModelName(GRENADE)).toBe('WE_GREN')

  // measured: it is in all 61 `Maps/*.MAD` and not in `Chars/WEAPONS.MAD`
  // (objects/name-table.md), so the map loader has to be told about it and no
  // shipped map falls back on anything.
  expect(SPAWNED_MODELS, 'the map loader has to be told').toContain(MODEL)
  const maps = readdirSync(path.join(GAME_DIR, 'Maps')).filter((name) => /\.mad$/i.test(name))
  expect(maps).toHaveLength(61)
  const without = maps.filter((name) => !modelsIn(path.join(GAME_DIR, 'Maps', name)).has(MODEL))
  expect(without).toEqual([])
  expect(modelsIn(path.join(GAME_DIR, 'Chars', 'WEAPONS.MAD')).has(MODEL)).toBe(false)
})

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
/** CAMP's first dummy: open ground 900 short of it is where grenade.spec.ts
 * throws from too. */
const FIRST = targetsOf(CAMP.filter((object) => object.name.toUpperCase() === DUMMY_MODEL))[0]

interface Lob {
  name: string
  x: number
  y: number
  z: number
}

const lobMeshes = (page: Page): Promise<Lob[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.lobMeshes()
  })

/** How far the one live grenade is from the pig that threw it, on the ground. */
const outFromPig = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const [lob] = pow.debug.grenades()
    if (!lob) return 0
    const pig = pow.debug.currentPig()
    return Math.hypot(lob.x - pig.x, lob.z - pig.z)
  })

/** How full the gauge is, 0 when nothing is charging (lib/game/gauge.ts). */
const charging = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const charge = pow.debug.charging()
    return charge === null ? 0 : charge
  })

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

/** The frozen frame from just above and beyond the grenade, looking back at it
 * over its own shoulder — the pig is behind it, not in front — drawn with its
 * mesh and without, at a grid of pixels around where its centre projects. */
const withAndWithout = (
  page: Page,
  lob: Lob
): Promise<{ spots: number; changed: number }> =>
  page.evaluate((lob) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const { debug } = pow
    const pig = debug.currentPig()
    // World space: the battle's root is a half turn about x, so a game z is a
    // world −z (docs/facts/space-and-scale.md).
    const away = { x: lob.x - pig.x, z: lob.z + pig.z }
    const length = Math.hypot(away.x, away.z) || 1
    const at = { x: lob.x, y: lob.y, z: lob.z }
    const eye = { x: at.x + (away.x / length) * 220, y: at.y + 220, z: at.z + (away.z / length) * 220 }
    const { view, projection, width, height } = debug.lensFrom(eye, at)
    const through = (m: number[], v: number[]): number[] =>
      [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
    const clip = through(projection, through(view, [at.x, at.y, at.z, 1]))
    const cx = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
    const cy = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
    const spots: [number, number][] = []
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) spots.push([cx + dx * 2, cy + dy * 2])
    debug.paintLobs(true)
    const lit = debug.pixelsFrom(eye, at, spots)
    debug.paintLobs(false)
    const bare = debug.pixelsFrom(eye, at, spots)
    debug.paintLobs(true)
    let changed = 0
    for (let i = 0; i < spots.length; i++) {
      const gap =
        Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
      if (gap > 30) changed++
    }
    return { spots: spots.length, changed }
  }, lob)

test('a thrown grenade is drawn as WE_GRE2, and its mesh is on the canvas', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page)
  await warp(page, FIRST.x, FIRST.z - 900, 0)
  await beginTurn(page)
  expect(
    await page.evaluate(
      (skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill),
      GRENADE
    )
  ).toBe(true)
  await expect
    .poll(() => holding(page))
    .toBe(GRENADE)

  // A third of the gauge: out of the pig's reach, short of the dummy.
  await press(page, 'fire')
  try {
    await expect
      .poll(() => charging(page), { timeout: 4000 })
      .toBeGreaterThan(0.3)
  } finally {
    await release(page, 'fire')
  }
  await expect
    .poll(() => outFromPig(page), { timeout: 5000, message: 'the grenade to get clear of the pig' })
    .toBeGreaterThan(250)
  await pause(page, true)
  try {
    const drawn = await lobMeshes(page)
    expect(drawn, 'one lob on the scene').toHaveLength(1)
    // The NODE's own name — what was handed to the scene, not what the rules ask for.
    expect(drawn[0].name).toBe(MODEL)

    // Of the 81 pixels in a 17-pixel square on its centre, most are the mesh: it is
    // 112 model units across (objects/name-table.md), 56 in the world, a few dozen
    // pixels from 300 units off.
    const seen = await withAndWithout(page, drawn[0])
    expect(seen.changed, `pixels the mesh changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 2)
  } finally {
    await pause(page, false)
  }

  expect(app.errors()).toEqual([])
})
