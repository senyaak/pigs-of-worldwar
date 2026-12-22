// PHASE 002 — the BIG_GUN's 39 LONG RANGE SHELL flies as its own model,
// `WE_REMO`, out of the MAP's archive, nose first along its path (#654).
//
// exe: objects/name-table.md, 0x4D9680 — a projectile's id indexes the object
// name table; the BIG_GUN's six shells are ids 392..397 (record +0x10 at
// 0x4D7310 + 80·skill, `weapons/artillery.md`; 39 is 394), and all six rows
// point at the one string `WE_REMO` (0x4D9F84).
// exe: weapons/laid-mine-draw.md — the model builder 0x45E3A0 finds the name in
// the MAP's own table (0x45E3D3 → 0x4A6D00), and the frame's draw 0x45E110
// shows the model from the frame the projectile appears.
// exe: weapons/fire/projectile-pose.md — a row whose +0x26 is 1, every shell's
// (`weapons/artillery.md`, the shells' table), is turned every frame it moves
// to Ry(yaw) · Rz(tilt) of that movement (0x4361F2..0x436297), the model's
// file −y end, its nose, along it.
//
// Read off the DRAWN node, and then on the canvas (docs/testing.md: a debug
// read is not a paint check): the same frozen frame drawn with the lob's mesh
// and without it, from beside it, must differ where the mesh projects.

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { PHASE_ENV, GAME_DIR } from '../launch'
import { expect, test } from '../app'
import { chooseSkill, tap, warp } from '../controller'
import { chargeAndFire } from '../gauge'
import { openBattle } from '../load'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import type { MapObject } from '../../src/lib/formats/pog'
import { SPAWNED_MODELS, projectileModel } from '../../src/lib/game/ammo'
import { GAUGE_STEP } from '../../src/lib/game/gauge'
import { boxOf } from '../../src/lib/game/obstacles'
import { PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import { MODEL_SCALE } from '../../src/lib/game/scale'

const LONG_RANGE_SHELL = 39

interface Spot {
  x: number
  y: number
  z: number
}

interface Lob {
  name: string
  x: number
  y: number
  z: number
  nose: Spot
  side: Spot
}

const WEAPONS_MAD = path.join(GAME_DIR, 'Chars', 'WEAPONS.MAD')
const CAMP_MAD = path.join(GAME_DIR, 'Maps', 'CAMP.MAD')

/** The model names an archive holds, upper-cased, one per model. */
const modelsIn = (file: string): Set<string> =>
  new Set(
    parseArchive(readFileSync(file)).entries
      .filter((entry) => /\.vtx$/i.test(entry.name))
      .map((entry) => entry.name.replace(/\.vtx$/i, '').toUpperCase())
  )

/** Every corner of one model of an archive as the repo's own reader builds it —
 * one per face that uses it — in model units. */
const cornersIn = (file: string, model: string): Spot[] => {
  const data = readFileSync(file)
  const { entries } = parseArchive(data)
  const part = (ext: string): Uint8Array => {
    const entry = entries.find((e) => e.name.toUpperCase() === `${model}.${ext}`)
    if (!entry) throw new Error(`${model}.${ext} is not in ${file}`)
    return data.subarray(entry.offset, entry.offset + entry.size)
  }
  const { positions } = parseModel(part('VTX'), part('NO2'), part('FAC'))
  const corners: Spot[] = []
  for (let i = 0; i < positions.length; i += 3) corners.push({ x: positions[i], y: positions[i + 1], z: positions[i + 2] })
  return corners
}

const dot = (a: Spot, b: Spot): number => a.x * b.x + a.y * b.y + a.z * b.z

const doorway = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.shelter().doorway
  })

const inside = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.shelter().inside
  })

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

/** The proving ground's BIG_GUN (lib/game/provingGround.ts). */
const bigGun = (): MapObject => {
  const found = provingGroundObjects().find((one) => one.name === 'BIG_GUN')
  if (!found) throw new Error('the proving ground places no BIG_GUN')
  return found
}

/** The frozen frame from beside the shell — square to its nose, a little
 * above — drawn with its mesh and without, at spots laid over its BODY:
 * eleven along it, model y −380 to 120, by five across, ±60 off the axis.
 * measured (the first test below): `WE_REMO` is a hexagonal body from model
 * y −445 (the nose, one vertex on the axis) to 165, its corners 88..143 off
 * the axis between y −348 and 99. Most spots must change, not all. */
const withAndWithout = (page: Page, lob: Lob): Promise<{ spots: number; changed: number; grid: string }> =>
  page.evaluate(
    ({ lob, scale }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const { nose } = lob
      const flat = Math.hypot(nose.x, nose.z)
      const side = flat > 1e-3 ? { x: -nose.z / flat, y: 0, z: nose.x / flat } : { x: 1, y: 0, z: 0 }
      const across = {
        x: nose.y * side.z - nose.z * side.y,
        y: nose.z * side.x - nose.x * side.z,
        z: nose.x * side.y - nose.y * side.x
      }
      const at = { x: lob.x, y: lob.y, z: lob.z }
      const eye = { x: at.x + side.x * 600, y: at.y + 120, z: at.z + side.z * 600 }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const spots: [number, number][] = []
      for (const off of [-60, -30, 0, 30, 60]) {
        for (let along = -380; along <= 120; along += 50) {
          // Model y is toward the TAIL, the nose being −y (three/noseAlong.ts).
          const p = {
            x: at.x + (-nose.x * along + across.x * off) * scale,
            y: at.y + (-nose.y * along + across.y * off) * scale,
            z: at.z + (-nose.z * along + across.z * off) * scale
          }
          const clip = through(projection, through(view, [p.x, p.y, p.z, 1]))
          spots.push([
            Math.min(width - 1, Math.max(0, Math.floor(((clip[0] / clip[3] + 1) / 2) * width))),
            Math.min(height - 1, Math.max(0, Math.floor(((1 - clip[1] / clip[3]) / 2) * height)))
          ])
        }
      }
      debug.paintLobs(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintLobs(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintLobs(true)
      let changed = 0
      let grid = ''
      for (let i = 0; i < spots.length; i++) {
        const gap =
          Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
        if (gap > 30) changed++
        grid += (gap > 30 ? '#' : '.') + (i % 11 === 10 ? '\n' : '')
      }
      return { spots: spots.length, changed, grid }
    },
    { lob, scale: MODEL_SCALE }
  )

/** The frozen shell from beside it, as `withAndWithout` looks at it — a
 * picture for whoever checks `## Play`. */
const picture = async (page: Page, lob: Lob, name: string): Promise<void> => {
  const url = await page.evaluate((lob) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const { nose } = lob
    const flat = Math.hypot(nose.x, nose.z)
    const side = flat > 1e-3 ? { x: -nose.z / flat, y: 0, z: nose.x / flat } : { x: 1, y: 0, z: 0 }
    const at = { x: lob.x, y: lob.y, z: lob.z }
    pow.debug.paintLobs(true)
    pow.debug.pixelsFrom({ x: at.x + side.x * 600, y: at.y + 120, z: at.z + side.z * 600 }, at, [])
    const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
    if (canvas === null) throw new Error('no battle canvas')
    return canvas.toDataURL('image/png')
  }, lob)
  writeFileSync(test.info().outputPath(name), Buffer.from(url.split(',')[1], 'base64'))
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('R1: WE_REMO comes off every map, nose on model −y', () => {
  // exe: objects/name-table.md — rows 392..397 are `WE_REMO`, the 39 LONG
  // RANGE SHELL's 394 among them.
  expect(projectileModel(LONG_RANGE_SHELL)).toBe('WE_REMO')
  // measured: it is in all 61 `Maps/*.MAD` and not in `Chars/WEAPONS.MAD`, so
  // the map loader has to be told about it and no shipped map draws the shell
  // as nothing.
  expect(SPAWNED_MODELS, 'the map loader has to be told').toContain('WE_REMO')
  const maps = readdirSync(path.join(GAME_DIR, 'Maps')).filter((name) => /\.mad$/i.test(name))
  expect(maps).toHaveLength(61)
  expect(maps.filter((name) => !modelsIn(path.join(GAME_DIR, 'Maps', name)).has('WE_REMO'))).toEqual([])
  expect(modelsIn(WEAPONS_MAD).has('WE_REMO')).toBe(false)
  // measured: its long axis is model y, its −y end one vertex on the axis —
  // the nose the exe's turn points along the flight, as `WE_ROCKT`'s
  // (docs/facts/weapons/projectile-models.md).
  const corners = cornersIn(CAMP_MAD, 'WE_REMO')
  const ys = corners.map((one) => one.y)
  const low = Math.min(...ys)
  // The reader lays a corner out once per face that uses it, so distinct
  // positions are counted.
  const tip = [...new Map(corners.filter((one) => one.y === low).map((one) => [`${one.x},${one.z}`, one])).values()]
  expect(tip).toHaveLength(1)
  expect(Math.hypot(tip[0].x, tip[0].z), 'the −y end is off the axis').toBeLessThan(5)
  expect(low).toBe(-445)
  expect(Math.max(...ys)).toBe(165)
})

test('R1: a 39 fired from the BIG_GUN flies as WE_REMO, nose first, on the canvas', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)

  // Up against the gun's face, facing in: the door scan wants a pig outside
  // the 256 square round the middle to face it within 45° (exe:
  // objects/door-scan.md, 0x46CB09). Forward is (sin h, cos h).
  const gun = bigGun()
  const box = boxOf(gun)
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await expect.poll(() => doorway(page), { timeout: 4000, message: 'the gun is not a doorway' }).toBe(gun.id)
  await tap(page, 'action')
  await expect.poll(() => inside(page), { timeout: 6000, message: 'he never got in' }).toBe(gun.id)

  // exe: weapons/artillery.md § The gun owns the shells, 0x43F4B1 — three 39s
  // in the gun's magazine, on the menu of the pig inside.
  expect(await chooseSkill(page, LONG_RANGE_SHELL), '39 is not in the gun\'s menu').toBe(true)

  // Frame by frame, in the page, from before the press: the first frame the
  // engine has the shell, the first frame a mesh of it is drawn, and the next
  // frame it has moved — the world frozen there.
  await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
    const { debug, battle } = pow
    type Drawn = ReturnType<typeof debug.lobMeshes>[number]
    const w = window as unknown as {
      __shell?: Promise<{ late: number; first: Drawn; then: Drawn | null } | null>
    }
    w.__shell = (async () => {
      const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))
      const until = performance.now() + 15_000
      let up = -1
      let count = 0
      let first: Drawn | null = null
      let late = 0
      while (performance.now() < until) {
        await frame()
        count++
        const [one] = debug.lobMeshes()
        if (up < 0 && debug.grenades().length > 0) up = count
        if (one === undefined) {
          if (first !== null) return { late, first, then: null }
          continue
        }
        if (first === null) {
          first = one
          late = up < 0 ? 0 : count - up
          continue
        }
        if (one.x === first.x && one.y === first.y && one.z === first.z) continue
        battle.pause(true)
        return { late, first, then: one }
      }
      return null
    })()
  })

  // It CHARGES (the record's gauge): let go early, under the 0x400 it leaves
  // with at least (exe: weapons/fire/gauge.md § 2, 0x493E58..0x493E6B).
  await chargeAndFire(page, 7 * GAUGE_STEP)
  const caught = await page.evaluate(() => {
    const w = window as unknown as { __shell?: Promise<unknown> }
    if (!w.__shell) throw new Error('nobody is watching for the shell')
    return w.__shell
  }) as { late: number; first: Lob; then: Lob | null } | null
  expect(caught, 'no shell was drawn').not.toBeNull()
  if (caught === null) return
  const { late, first, then } = caught
  expect(then, 'the shell went before a second frame of it was drawn').not.toBeNull()
  if (then === null) return
  try {
    // exe: objects/name-table.md — row 394, the 39's id, is `WE_REMO`…
    expect(first.name).toBe('WE_REMO')
    expect(then.name).toBe('WE_REMO')
    // …drawn from the frame it appears (weapons/laid-mine-draw.md, 0x45E3A0,
    // 0x45E110): the map's model is loaded with the map, so the mesh is up no
    // later than the frame after the engine's list has the shell.
    expect(late, 'frames the shell flew undrawn').toBeLessThanOrEqual(1)
    // exe: weapons/fire/projectile-pose.md, 0x4361F2..0x436297 (+0x26 = 1 on
    // every shell, weapons/artillery.md) — the nose along the line it flew
    // between the two frames.
    const moved = { x: then.x - first.x, y: then.y - first.y, z: then.z - first.z }
    const length = Math.hypot(moved.x, moved.y, moved.z)
    const along = dot(then.nose, { x: moved.x / length, y: moved.y / length, z: moved.z / length })
    expect(along, 'the nose is not along the flight').toBeGreaterThan(0.99)
    // ON THE CANVAS, from beside it: most of the spots laid over its body.
    const seen = await withAndWithout(page, then)
    expect(seen.changed, `pixels the mesh changes, of ${seen.spots}:\n${seen.grid}`).toBeGreaterThan(seen.spots / 2)
    await picture(page, then, 'long-range-shell.png')
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})
