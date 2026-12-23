// PHASE 002 — a thrown grenade, roller or gas grenade flies as its OWN model,
// out of the MAP's archive, and not as the model that was in the hand.
//
// exe: objects/name-table.md, 0x4D9680 — a projectile's id indexes the object
// name table (skill record +0x10, 0x4D7900 + 0x50·(skill − 19)):
// - the grenade's id is 412, the pointer at 0x4D9CF0 to the string `WE_GRE2`
//   at 0x4D9F64; the cluster's 413, high explosive's 417 and the super
//   grenade's 420 point at the same one;
// - the roller's is 419, `WE_ROLL`;
// - the gas grenades' are 414..416, all `WE_SMOK2`.
// exe: weapons/laid-mine-draw.md — the model builder 0x45E3A0 finds the name in
// the MAP's own table (0x45E3D3 → 0x4A6D00) and builds nothing when the map
// lacks it.
//
// Read off the DRAWN node, and then on the canvas (docs/testing.md: a debug
// read is not a paint check): the same frozen frame drawn with the lob's mesh
// and without it, from close by, must differ where the mesh projects.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { beginTurn, holding, nextTurn, press, release, warp, weaponOut } from '../controller'
import { chargeAndFire } from '../gauge'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { openBattle } from '../load'
import { linesOver } from '../sound'
import { EXE_FRAME_MS } from '../view'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { DUMMY_MODEL, targetsOf } from '../../src/lib/game/targets'
import { SPAWNED_MODELS, projectileModel } from '../../src/lib/game/ammo'
import { GAUGE_STEP } from '../../src/lib/game/gauge'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { weaponModelName } from '../../src/lib/game/weapons'

const GRENADE = 19
const ROLLER = 22
/** FREEZE — reachable in skirmish off map crates (docs/facts/weapons/reachable.md),
 * and one of the four `WE_SMOK2` skills. */
const FREEZE_GAS = 24
const MEDICINE_BALL = 33

const WEAPONS_MAD = path.join(GAME_DIR, 'Chars', 'WEAPONS.MAD')
const CAMP_MAD = path.join(GAME_DIR, 'Maps', 'CAMP.MAD')

/** The model names an archive holds, upper-cased, one per model. */
const modelsIn = (file: string): Set<string> =>
  new Set(
    parseArchive(readFileSync(file)).entries
      .filter((entry) => /\.vtx$/i.test(entry.name))
      .map((entry) => entry.name.replace(/\.vtx$/i, '').toUpperCase())
  )

interface Extent {
  min: { x: number; y: number; z: number }
  max: { x: number; y: number; z: number }
}

/** The extent of one model of an archive as the repo's own reader builds it —
 * the corners the drawn geometry is made of, in model units. */
const extentIn = (file: string, model: string): Extent => {
  const data = readFileSync(file)
  const { entries } = parseArchive(data)
  const part = (ext: string): Uint8Array => {
    const entry = entries.find((e) => e.name.toUpperCase() === `${model}.${ext}`)
    if (!entry) throw new Error(`${model}.${ext} is not in ${file}`)
    return data.subarray(entry.offset, entry.offset + entry.size)
  }
  const { positions } = parseModel(part('VTX'), part('NO2'), part('FAC'))
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (let i = 0; i < positions.length; i += 3) {
    min.x = Math.min(min.x, positions[i])
    min.y = Math.min(min.y, positions[i + 1])
    min.z = Math.min(min.z, positions[i + 2])
    max.x = Math.max(max.x, positions[i])
    max.y = Math.max(max.y, positions[i + 1])
    max.z = Math.max(max.z, positions[i + 2])
  }
  return { min, max }
}

/** Every `Maps/*.MAD` that lacks the model. */
const mapsWithout = (model: string): string[] => {
  const maps = readdirSync(path.join(GAME_DIR, 'Maps')).filter((name) => /\.mad$/i.test(name))
  expect(maps).toHaveLength(61)
  return maps.filter((name) => !modelsIn(path.join(GAME_DIR, 'Maps', name)).has(model))
}

test('the grenade family flies as WE_GRE2, out of every map’s own archive', () => {
  // exe: objects/name-table.md — ids 412, 413, 417 and 420 (skills 19, 20, 21,
  // 27, record +0x10 at 0x4D7900 + 0x50·(skill − 19)) are all `WE_GRE2`.
  for (const skill of [19, 20, 21, 27]) expect(projectileModel(skill), `skill ${skill}`).toBe('WE_GRE2')
  // …and what is in the HAND is a different model, which is the whole point.
  expect(weaponModelName(GRENADE)).toBe('WE_GREN')

  // measured: it is in all 61 `Maps/*.MAD` and not in `Chars/WEAPONS.MAD`
  // (objects/name-table.md), so the map loader has to be told about it and no
  // shipped map falls back on anything.
  expect(SPAWNED_MODELS, 'the map loader has to be told').toContain('WE_GRE2')
  expect(mapsWithout('WE_GRE2')).toEqual([])
  expect(modelsIn(WEAPONS_MAD).has('WE_GRE2')).toBe(false)
})

test('the gas grenades fly as WE_SMOK2, out of every map’s own archive', () => {
  // exe: objects/name-table.md — ids 414..416 (skills 24, 25, and 23 and 26)
  // are all `WE_SMOK2`; the hand holds `WE_SMOKE`.
  for (const skill of [23, 24, 25, 26]) expect(projectileModel(skill), `skill ${skill}`).toBe('WE_SMOK2')
  expect(weaponModelName(FREEZE_GAS)).toBe('WE_SMOKE')

  // measured (#273): in all 61 `Maps/*.MAD`, not in `Chars/WEAPONS.MAD`.
  expect(SPAWNED_MODELS, 'the map loader has to be told').toContain('WE_SMOK2')
  expect(mapsWithout('WE_SMOK2')).toEqual([])
  expect(modelsIn(WEAPONS_MAD).has('WE_SMOK2')).toBe(false)
})

test('the roller flies as the MAP’s WE_ROLL, which is not the hand’s', () => {
  // exe: objects/name-table.md — id 419 (skill 22) is `WE_ROLL`, and so is
  // what the hand holds (WEAPON_MODEL 14).
  expect(projectileModel(ROLLER)).toBe('WE_ROLL')
  expect(weaponModelName(ROLLER)).toBe('WE_ROLL')

  // measured (#273): in all 61 `Maps/*.MAD`, AND in `Chars/WEAPONS.MAD` — but
  // the two are different meshes. The map's is centred on its origin across x
  // and z; the hand's hangs off to one side of it, to sit on a bone. The
  // builder takes the map's (weapons/laid-mine-draw.md, 0x4A6D00).
  expect(SPAWNED_MODELS, 'the map loader has to be told').toContain('WE_ROLL')
  expect(mapsWithout('WE_ROLL')).toEqual([])
  expect(modelsIn(WEAPONS_MAD).has('WE_ROLL')).toBe(true)
  const map = extentIn(CAMP_MAD, 'WE_ROLL')
  const hand = extentIn(WEAPONS_MAD, 'WE_ROLL')
  expect(map).toEqual({ min: { x: -83, y: -161, z: -96 }, max: { x: 83, y: 113, z: 96 } })
  expect(hand.max.x, 'the hand’s copy lies wholly on the −x side').toBeLessThan(0)
})

test('the medicine ball flies as the MAP’s WE_BALL, which is not the hand’s', () => {
  // exe: objects/name-table.md — id 425 (skill 33, record +0x10 at
  // 0x4D7310 + 0x50·33 = 0x1A9) is `WE_BALL`, and so is what the hand holds
  // (WEAPON_MODEL 27).
  expect(projectileModel(MEDICINE_BALL)).toBe('WE_BALL')
  expect(weaponModelName(MEDICINE_BALL)).toBe('WE_BALL')

  // measured (#273): in all 61 `Maps/*.MAD`, AND in `Chars/WEAPONS.MAD` — two
  // different meshes, as for the roller. The map's is centred on its origin;
  // the hand's sits above it (y 16..154), to hang from a bone. The builder
  // takes the map's (weapons/laid-mine-draw.md, 0x4A6D00), so a thrown ball
  // draws CAMP.MAD's copy.
  expect(SPAWNED_MODELS, 'the map loader has to be told').toContain('WE_BALL')
  expect(mapsWithout('WE_BALL')).toEqual([])
  expect(modelsIn(WEAPONS_MAD).has('WE_BALL')).toBe(true)
  expect(extentIn(CAMP_MAD, 'WE_BALL')).toEqual({ min: { x: -65, y: -72, z: -62 }, max: { x: 65, y: 65, z: 62 } })
  expect(extentIn(WEAPONS_MAD, 'WE_BALL')).toEqual({ min: { x: -65, y: 16, z: -109 }, max: { x: 65, y: 154, z: 15 } })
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
  box: Extent
}

const lobMeshes = (page: Page): Promise<Lob[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.lobMeshes()
  })

/** How far the one live lob is from the pig that threw it, on the ground. */
const outFromPig = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const [lob] = pow.debug.grenades()
    if (!lob) return 0
    const pig = pow.debug.currentPig()
    return Math.hypot(lob.x - pig.x, lob.z - pig.z)
  })

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

/** The frozen frame from just above and beyond the lob, looking back at it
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

/** Throw `skill` at a third of the gauge on CAMP from 900 short of its first
 * dummy, on a turn already begun; on the first step it is clear of the pig,
 * the clock held and the lob still high in the air (later, it can roll behind
 * one of CAMP's props, which hides it from the eye), hand back what is drawn for
 * it and what that changes on the canvas. */
const throwAndLook = async (
  page: Page,
  skill: number
): Promise<{ drawn: Lob[]; seen: { spots: number; changed: number } }> => {
  await warp(page, FIRST.x, FIRST.z - 900, 0)
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), skill)
  ).toBe(true)
  await expect.poll(() => holding(page)).toBe(skill)
  await weaponOut(page)

  // A third of the gauge, 0x550: out of the pig's reach, short of the dummy.
  await holdClock(page)
  await chargeAndFire(page, 17 * GAUGE_STEP)
  // It leaves when the pig's line is over, up to 5.83 s of the SOUND's time
  // (exe: speech/line-handle.md § How long the shot waits, 0x46DBD6), and a held
  // clock may be stepped through many times that meanwhile.
  await advanceUntil(page, 'the lob to get clear of the pig', async () => (await outFromPig(page)) > 250, 120_000)
  const drawn = await lobMeshes(page)
  expect(drawn, 'one lob on the scene').toHaveLength(1)
  const seen = await withAndWithout(page, drawn[0])
  await letClockGo(page)
  return { drawn, seen }
}

/** The longest a grenade's kind lives from its throw: it goes off on its frame
 * 156 to 163 (exe: weapons/fire/grenade-state-machine.md, the row's +0x14 and
 * +0x18 and the roll of 0..7). */
const LONGEST_FUSE = 163 * EXE_FRAME_MS

/** Run the held clock until the one live lob has gone off by its own fuse, and
 * let it go again. */
const burnOut = async (page: Page): Promise<void> => {
  await holdClock(page)
  await advanceUntil(page, 'the lob to go off by its fuse', async () => (await lobMeshes(page)).length === 0, LONGEST_FUSE)
  await letClockGo(page)
}

test('a thrown grenade is drawn as WE_GRE2, and its mesh is on the canvas', async ({ app }) => {
  test.setTimeout(60_000)
  await openBattle(app.page)
  await beginTurn(app.page)
  const { drawn, seen } = await throwAndLook(app.page, GRENADE)
  // The NODE's own name — what was handed to the scene, not what the rules ask for.
  expect(drawn[0].name).toBe('WE_GRE2')
  // Of the 81 pixels in a 17-pixel square on its centre, most are the mesh: it is
  // 112 model units across (objects/name-table.md), 56 in the world, a few dozen
  // pixels from 300 units off.
  expect(seen.changed, `pixels the mesh changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 2)
  expect(app.errors()).toEqual([])
})

test('a thrown roller is drawn as the map’s WE_ROLL, and its mesh is on the canvas', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  await beginTurn(page)
  // TWICE: the weapon archive's copy loads only once something asks for it, so
  // a lookup that tried `Chars/WEAPONS.MAD` first would still hand the FIRST
  // throw the map's copy, and only the second the hand's.
  for (const throwing of ['first', 'second']) {
    const { drawn, seen } = await throwAndLook(page, ROLLER)
    expect(drawn[0].name, throwing).toBe('WE_ROLL')
    // measured: the geometry on the scene is CAMP.MAD's copy, not WEAPONS.MAD's
    // — the builder takes the map's (weapons/laid-mine-draw.md, 0x4A6D00).
    expect(drawn[0].box, throwing).toEqual(extentIn(CAMP_MAD, 'WE_ROLL'))
    expect(seen.changed, `${throwing}: pixels the mesh changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 2)
    // R1 (#1732): it goes off by its fuse, and then the turn ends. It comes to
    // rest against the first dummy (exe: movement/box-sphere.md, 0x404200; the
    // response 0x414010), so what ends the turn is the dummy breaking and its
    // crate coming down, which is what `nextTurn` gives its time to.
    if (throwing === 'first') {
      await burnOut(page)
      await nextTurn(page)
    }
  }
  expect(app.errors()).toEqual([])
})

test('a thrown gas grenade is drawn as WE_SMOK2, and its mesh is on the canvas', async ({ app }) => {
  test.setTimeout(60_000)
  await openBattle(app.page)
  await beginTurn(app.page)
  const { drawn, seen } = await throwAndLook(app.page, FREEZE_GAS)
  expect(drawn[0].name).toBe('WE_SMOK2')
  expect(drawn[0].box).toEqual(extentIn(CAMP_MAD, 'WE_SMOK2'))
  expect(seen.changed, `pixels the mesh changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 2)
  expect(app.errors()).toEqual([])
})

/** CAMP's own ground, as the engine loads it. */
const GROUND = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))

/** Step the held clock until the one live lob is lying — down on the ground and
 * bobbing, no more than that, for thirty frames, half a second — and freeze the
 * battle there. */
const freezeLying = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const { pow, heldClock } = window
    if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
    if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
    const { debug, battle } = pow
    const heights: number[] = []
    const lying = (): boolean => {
      const [lob] = debug.grenades()
      if (lob === undefined) throw new Error('the lob went off before it lay still')
      heights.push(lob.y)
      const lately = heights.slice(-30)
      // A bob is 7 high (exe: weapons/fire/grenade-centre.md § Where the
      // centre stands), and the rest is the slope it may roll on. One
      // over the top of its throw falls hundreds in half as long.
      return lately.length === 30 && Math.max(...lately) - Math.min(...lately) < 16
    }
    await heldClock.until('the lob out of the hand', () => debug.grenades().length > 0, 5_000)
    await heldClock.until('the lob lying still', lying, 10_000)
    battle.pause(true)
  })

/** Which heights over `ground` the lob's mesh covers on the canvas, straight
 * up through its middle: the frozen frame from level with it and beside it,
 * drawn with the mesh and without. */
const heightsCovered = (page: Page, lob: Lob, ground: number, heights: number[]): Promise<number[]> =>
  page.evaluate(
    ({ lob, ground, heights }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const at = { x: lob.x, y: ground + 60, z: lob.z }
      const eye = { x: at.x + 400, y: at.y, z: at.z }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const spots = heights.map((up): [number, number] => {
        const clip = through(projection, through(view, [at.x, ground + up, at.z, 1]))
        return [
          Math.floor(((clip[0] / clip[3] + 1) / 2) * width),
          Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
        ]
      })
      debug.paintPigs(false)
      debug.paintLobs(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintLobs(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintLobs(true)
      debug.paintPigs(true)
      return heights.filter((_, i) => lit[i].some((channel, c) => Math.abs(channel - bare[i][c]) > 10))
    },
    { lob, ground, heights }
  )

test('R2 (#678): a grenade lying on the ground hangs over it at half size, on the canvas', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page)
  await beginTurn(page)
  await warp(page, FIRST.x, FIRST.z - 900, 0)
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), GRENADE)
  ).toBe(true)
  await expect.poll(() => holding(page)).toBe(GRENADE)
  await weaponOut(page)
  // A bare tap: it drops at the pig's feet and lies there out its fuse.
  await holdClock(page)
  await press(page, 'fire')
  await release(page, 'fire')
  await linesOver(page)
  await freezeLying(page)
  await letClockGo(page)

  const [lob] = await lobMeshes(page)
  // World space: up is +y and a game z is a world −z.
  const ground = -GROUND.height(lob.x, -lob.z)
  const heights = Array.from({ length: 36 }, (_, i) => i * 4)
  const covered = await heightsCovered(page, lob, ground, heights)
  console.log(`mesh ${(lob.y - ground).toFixed(1)} over the ground, covers ${covered.join(' ')}`)
  // exe: weapons/fire/grenade-centre.md § Where the centre stands — its centre
  // is 63 to 70.8 over the ground, up to 73.9 on a slope — and § The art
  // against the centre: drawn at 0x800 of 0x1000 (0x47B208..0x47B212) about
  // it (0x45E20E..0x45E21C) its nearest side is 28 off and its farthest
  // vertex 43.7. So it covers every height from 50 to 84 …
  expect(covered).toEqual(expect.arrayContaining(heights.filter((up) => up >= 50 && up <= 84)))
  // … and none under 19 nor over 118: it never touches the ground.
  expect(Math.min(...covered), 'its underside').toBeGreaterThanOrEqual(19)
  expect(Math.max(...covered), 'its top').toBeLessThanOrEqual(118)
  // … at half size: no taller than twice 43.7, where the art whole is 112 at
  // the least.
  expect(Math.max(...covered) - Math.min(...covered)).toBeLessThanOrEqual(88)
  await pause(page, false)
  expect(app.errors()).toEqual([])
})
