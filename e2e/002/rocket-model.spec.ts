// PHASE 002 — the 15 ROCKET's round, the 16 GUIDED MISSILE and the 34 HOMING
// MISSILE fly as their own model, `WE_ROCKT`, out of the MAP's archive, nose
// along the flight.
//
// exe: weapons/missiles.md, the rows table — 15 ROCKET is object id 434 and
// 16 GUIDED MISSILE id 422, and both name the model `WE_ROCKT`; rows 434 and
// 422 of the object name table at 0x4D9680 are that string
// (objects/name-table.md). exe: weapons/laid-mine-draw.md — the model builder
// 0x45E3A0 finds the name in the MAP's own table (0x45E3D3 → 0x4A6D00) and
// builds nothing when the map lacks it.
//
// exe: weapons/fire/projectile-pose.md — the draw places the model by the
// body's own 3×3 (0x45E1FA..0x45E246), and both rows carry +0x26 = 1, so the
// update turns the body to each frame's movement (0x4361F2..0x436297): the
// nose along the way it moved, and the rest of the model stood round it as
// Ry(yaw) · Rz(tilt) of that movement stands it.
//
// measured: which archives carry `WE_ROCKT` and which way its nose points,
// read off the installed game's own files with the repo's archive reader —
// the first test below; docs/facts/weapons/projectile-models.md cites it.
//
// Read off the DRAWN node, and then on the canvas (docs/testing.md: a debug
// read is not a paint check): the same frozen frame drawn with the rocket's
// mesh and without it, from beside it, must differ where the mesh projects.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { beginTurn, chooseSkill, hold, holding, press, release, tap, warp } from '../controller'
import { openBattle } from '../load'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import { parsePog } from '../../src/lib/formats/pog'
import { DUMMY_MODEL, targetsOf } from '../../src/lib/game/targets'
import { SPAWNED_MODELS, projectileModel } from '../../src/lib/game/ammo'
import { weaponModelName } from '../../src/lib/game/weapons'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { MODEL_SCALE } from '../../src/lib/game/scale'
import { facingRadians, flightFacing } from '../../src/lib/game/flightFacing'

const ROCKET = 15
const GUIDED_MISSILE = 16

const WEAPONS_MAD = path.join(GAME_DIR, 'Chars', 'WEAPONS.MAD')
const CAMP_MAD = path.join(GAME_DIR, 'Maps', 'CAMP.MAD')

interface Spot {
  x: number
  y: number
  z: number
}

interface Extent {
  min: Spot
  max: Spot
}

/** One entry of an archive, by its file name (`WE_ROCKT.VTX`), or null. */
const entryOf = (file: string, name: string): Uint8Array | null => {
  const data = readFileSync(file)
  const entry = parseArchive(data).entries.find((one) => one.name.toUpperCase() === name)
  return entry ? data.subarray(entry.offset, entry.offset + entry.size) : null
}

/** A model's own vertices, as its `.VTX` stores them: x, y, z, bone, int16
 * each (docs/formats.md). */
const verticesOf = (file: string, model: string): Spot[] => {
  const vtx = entryOf(file, `${model}.VTX`)
  if (!vtx) throw new Error(`${model}.VTX is not in ${file}`)
  const view = new DataView(vtx.buffer, vtx.byteOffset, vtx.byteLength)
  const out: Spot[] = []
  for (let at = 0; at < vtx.byteLength; at += 8) {
    out.push({ x: view.getInt16(at, true), y: view.getInt16(at + 2, true), z: view.getInt16(at + 4, true) })
  }
  return out
}

/** The extent of one model as the repo's own reader builds it — the corners
 * the drawn geometry is made of, in model units. */
const extentIn = (file: string, model: string): Extent => {
  const part = (ext: string): Uint8Array => {
    const bytes = entryOf(file, `${model}.${ext}`)
    if (!bytes) throw new Error(`${model}.${ext} is not in ${file}`)
    return bytes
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

const MAPS = readdirSync(path.join(GAME_DIR, 'Maps'))
  .filter((name) => /\.mad$/i.test(name))
  .map((name) => path.join(GAME_DIR, 'Maps', name))

test('WE_ROCKT is in every map’s own archive, and its nose is model −Y', () => {
  // exe: weapons/missiles.md, the rows table; objects/name-table.md, rows 434
  // and 422 of 0x4D9680 — both `WE_ROCKT`. What is in the HAND for both is
  // the launcher, model 29 `rocklau` (weapons/hand-models.md).
  expect(projectileModel(ROCKET)).toBe('WE_ROCKT')
  expect(projectileModel(GUIDED_MISSILE)).toBe('WE_ROCKT')
  expect(weaponModelName(ROCKET)).toBe('rocklau')
  expect(weaponModelName(GUIDED_MISSILE)).toBe('rocklau')

  // measured: in all 61 `Maps/*.MAD`, byte for byte the same mesh in each,
  // and not in `Chars/WEAPONS.MAD` — so the map loader has to be told, and no
  // shipped map draws it as nothing.
  expect(MAPS).toHaveLength(61)
  const camp = entryOf(CAMP_MAD, 'WE_ROCKT.VTX')
  expect(camp, 'CAMP.MAD carries WE_ROCKT').not.toBeNull()
  const unlike = MAPS.filter((file) => {
    const vtx = entryOf(file, 'WE_ROCKT.VTX')
    return vtx === null || Buffer.compare(Buffer.from(vtx), Buffer.from(camp as Uint8Array)) !== 0
  })
  expect(unlike, 'maps without CAMP’s WE_ROCKT').toEqual([])
  expect(entryOf(WEAPONS_MAD, 'WE_ROCKT.VTX'), 'Chars/WEAPONS.MAD carries none').toBeNull()
  expect(SPAWNED_MODELS, 'the map loader has to be told').toContain('WE_ROCKT')

  // measured: 23 vertices, the long axis Y (−370..372, against 284 across x
  // and 260 across z). The −Y end is ONE vertex, on the axis, 244 ahead of
  // the hexagon it closes (y −126): the apex. The +Y end is a flat hexagon
  // with its centre at y 312, and past it three vertices at y 369..372 that
  // stand 160 off the axis: the fins. So the nose is model −Y, the axis
  // three/noseAlong.ts turns onto the flight.
  const rockt = verticesOf(CAMP_MAD, 'WE_ROCKT')
  expect(rockt).toHaveLength(23)
  expect(extentIn(CAMP_MAD, 'WE_ROCKT')).toEqual({ min: { x: -141, y: -370, z: -101 }, max: { x: 143, y: 372, z: 159 } })
  const ahead = rockt.filter((one) => one.y < -126)
  expect(ahead, 'the −Y end is one vertex on the axis').toEqual([{ x: 0, y: -370, z: 0 }])
  const tail = rockt.filter((one) => one.y === 312)
  expect(tail, 'a hexagon and its centre close the +Y end').toHaveLength(7)
  expect(tail).toContainEqual({ x: 0, y: 312, z: 0 })
  const fins = rockt.filter((one) => one.y > 312)
  expect(fins, 'three fins past the tail').toHaveLength(3)
  for (const fin of fins) expect(Math.hypot(fin.x, fin.z), 'a fin stands off the axis').toBeGreaterThan(150)

  // …the same axis as WE_BAZZ's, which three/noseAlong.ts also poses:
  // thirteen vertices, long axis Y, one vertex at the −196 end against six at
  // +191.
  const bazz = verticesOf(CAMP_MAD, 'WE_BAZZ')
  expect(bazz).toHaveLength(13)
  expect(bazz.filter((one) => one.y === -196)).toHaveLength(1)
  expect(bazz.filter((one) => one.y === 191)).toHaveLength(6)
})

interface Rocket {
  name: string
  x: number
  y: number
  z: number
  nose: Spot
  side: Spot
  box: Extent
}

/**
 * Where the exe puts the model's own +x for a body that moved along `world`
 * (a direction in WORLD space): it turns the body by Ry(yaw) · Rz(tilt) of
 * the movement in its y-up world (weapons/fire/projectile-pose.md,
 * 0x4361F2..0x436297, through slot +0x48 = 0x4A95A0), whose first column is
 * (cos yaw · cos tilt, sin tilt, −sin yaw · cos tilt); the builder's Y flip
 * leaves the model's x alone (0x45E3F5).
 */
const exeSide = (world: Spot): Spot => {
  // Game space is the world with y and z negated (docs/facts/space-and-scale.md).
  const facing = flightFacing(world.x, -world.y, -world.z)
  if (facing === null) throw new Error('no movement to turn to')
  const yaw = facingRadians(facing.yaw)
  const tilt = facingRadians(facing.tilt)
  // The exe's world is the game's with y negated, so the world's x, y and z
  // are the exe's x, y and −z.
  return { x: Math.cos(yaw) * Math.cos(tilt), y: Math.sin(tilt), z: Math.sin(yaw) * Math.cos(tilt) }
}

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

/** The frozen frame from beside the rocket — square to its nose, a little
 * above — drawn with its mesh and without, at spots laid over its BODY: eleven
 * along it, from model y −100 behind the nose cone to 300 short of the tail,
 * by five across it, ±40 model units off the axis, inside the hexagon's 70..87
 * (the measured vertices above). What the mesh is textured with there decides
 * how many differ from what is behind it, so most must, not all. */
const withAndWithout = (page: Page, rocket: Rocket): Promise<{ spots: number; changed: number; grid: string }> =>
  page.evaluate(
    ({ rocket, scale }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const { nose } = rocket
      // Square to the nose on the flat, world space; straight up or down has no
      // flat part, so the side is then along x.
      const flat = Math.hypot(nose.x, nose.z)
      const side = flat > 1e-3 ? { x: -nose.z / flat, y: 0, z: nose.x / flat } : { x: 1, y: 0, z: 0 }
      // …and across the body as the lens sees it: square to the nose and to the side.
      const across = {
        x: nose.y * side.z - nose.z * side.y,
        y: nose.z * side.x - nose.x * side.z,
        z: nose.x * side.y - nose.y * side.x
      }
      const at = { x: rocket.x, y: rocket.y, z: rocket.z }
      const eye = { x: at.x + side.x * 500, y: at.y + 100, z: at.z + side.z * 500 }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const spots: [number, number][] = []
      for (const off of [-40, -20, 0, 20, 40]) {
        for (let along = -100; along <= 300; along += 40) {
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
      debug.paintRockets(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintRockets(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintRockets(true)
      let changed = 0
      // A row per offset, # where the mesh changes the pixel: what a failure shows.
      let grid = ''
      for (let i = 0; i < spots.length; i++) {
        const gap =
          Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
        if (gap > 30) changed++
        grid += (gap > 30 ? '#' : '.') + (i % 11 === 10 ? '\n' : '')
      }
      return { spots: spots.length, changed, grid }
    },
    { rocket, scale: MODEL_SCALE }
  )

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

/** FIRE pressed until the shot's fuse is lit — the press does nothing while
 * the launcher is still coming out of the pocket — and no more presses after
 * that: a second one would blow a guided missile up. */
const fireOnce = async (page: Page): Promise<void> => {
  await expect
    .poll(
      async () => {
        const lit = await page.evaluate(() => {
          const { pow } = window
          if (!pow || !pow.debug) throw new Error('no battle scene is up')
          return pow.debug.firing() !== null
        })
        if (!lit) await tap(page, 'fire')
        return lit
      },
      { timeout: 10_000, intervals: [100], message: 'the fire press to light the fuse' }
    )
    .toBe(true)
}

const dot = (a: Spot, b: Spot): number => a.x * b.x + a.y * b.y + a.z * b.z

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
/** CAMP's first dummy: the bazooka spec fires at it from 2200 short, across
 * open ground. */
const FIRST = targetsOf(CAMP.filter((object) => object.name.toUpperCase() === DUMMY_MODEL))[0]

test('R1: a fired ROCKET is drawn as WE_ROCKT, nose along its flight, with no sphere', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page)
  await beginTurn(page)
  await warp(page, FIRST.x, FIRST.z - 2200, 0)
  expect(await give(page, ROCKET)).toBe(true)
  await fireOnce(page)

  // Frame by frame, in the page: the first frame the round is drawn clear of
  // the pig, then the next frame it has moved — and the world frozen there.
  // Two readings of the drawn node give the line it is flying along.
  const caught = await page.evaluate(async () => {
    const { pow } = window
    if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
    const { debug, battle } = pow
    const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))
    const clear = (one: { x: number; z: number }): boolean => {
      const pig = debug.currentPig()
      // World space: a game z is a world −z (docs/facts/space-and-scale.md).
      return Math.hypot(one.x - pig.x, one.z + pig.z) > 300
    }
    const until = performance.now() + 10_000
    let first: ReturnType<typeof debug.rocketMeshes>[number] | null = null
    while (performance.now() < until) {
      await frame()
      const [one] = debug.rocketMeshes()
      if (one === undefined) {
        if (first !== null) return { first, then: null, spheres: [] }
        continue
      }
      if (first === null) {
        if (clear(one)) first = one
        continue
      }
      if (one.x === first.x && one.y === first.y && one.z === first.z) continue
      const spheres = debug.shotSpheres()
      battle.pause(true)
      return { first, then: one, spheres }
    }
    return null
  })
  expect(caught, 'no rocket was drawn clear of the pig').not.toBeNull()
  if (caught === null) return
  const { first, then, spheres } = caught
  expect(then, 'the round went before a second frame of it was drawn').not.toBeNull()
  if (then === null) return
  try {
    // The NODE's own name and geometry — CAMP.MAD's copy.
    expect(then.name).toBe('WE_ROCKT')
    expect(then.box).toEqual(extentIn(CAMP_MAD, 'WE_ROCKT'))
    // …and no sphere for it: the round wears its model instead.
    expect(spheres, 'a sphere drawn with the rocket').toEqual([])
    // Its nose along the line it flew between the two frames.
    const moved = { x: then.x - first.x, y: then.y - first.y, z: then.z - first.z }
    const length = Math.hypot(moved.x, moved.y, moved.z)
    const along = dot(then.nose, { x: moved.x / length, y: moved.y / length, z: moved.z / length })
    expect(along, 'the nose is not along the flight').toBeGreaterThan(0.99)
    // …and the rest of it stands round the nose as the exe turns it: tilted
    // over from upright, then swung round to the heading.
    expect(dot(then.side, exeSide(moved)), 'the rocket is rolled round its nose').toBeGreaterThan(0.99)
    // ON THE CANVAS, from beside it: most of the spots laid over its body.
    const seen = await withAndWithout(page, then)
    expect(seen.changed, `pixels the mesh changes, of ${seen.spots}:\n${seen.grid}`).toBeGreaterThan(seen.spots / 2)
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})

/** The angle units of a turn, the exe's. */
const TURN = 4096
/** One frame of a held walk key turns the missile by 0x40 (weapons/missiles.md,
 * 0x494888..0x4948E9). */
const STEER = 0x40
/** Signed difference a − b, wrapped to ±half a turn. */
const turned = (a: number, b: number): number => ((((a - b) % TURN) + TURN + TURN / 2) % TURN) - TURN / 2

test('R2: a flown GUIDED MISSILE is drawn as WE_ROCKT, nose along its movement, a frame behind the turn', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(await give(page, GUIDED_MISSILE)).toBe(true)
  await fireOnce(page)
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const { pow } = window
          if (!pow || !pow.debug) throw new Error('no battle scene is up')
          return pow.debug.missile() !== null && pow.debug.rocketMeshes().length === 1
        }),
      { timeout: 5000, message: 'the missile to leave, drawn' }
    )
    .toBe(true)

  // Turn LEFT held for ten frames (0x4948C7, +0x40 on the yaw a frame), and
  // the world frozen the frame the tenth is in.
  const before = await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const missile = pow.debug.missile()
    if (missile === null) throw new Error('the missile went before it was turned')
    return missile.yaw
  })
  await press(page, 'turnLeft')
  let frozen = false
  try {
    frozen = await page.evaluate(
      async ({ before, frames, steer, turn }) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const until = performance.now() + 5000
        while (performance.now() < until) {
          const missile = debug.missile()
          if (missile === null) return false
          const yawed = ((((missile.yaw - before) % turn) + turn + turn / 2) % turn) - turn / 2
          if (yawed >= frames * steer) {
            battle.pause(true)
            return true
          }
          await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
        }
        return false
      },
      { before, frames: 10, steer: STEER, turn: TURN }
    )
  } finally {
    await release(page, 'turnLeft')
  }
  expect(frozen, 'ten frames of turn before the missile went').toBe(true)
  try {
    const { missile, rockets } = await page.evaluate(() => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return { missile: pow.debug.missile(), rockets: pow.debug.rocketMeshes() }
    })
    if (missile === null) throw new Error('the missile went while frozen')
    expect(turned(missile.yaw, before)).toBeGreaterThanOrEqual(10 * STEER)
    expect(rockets, 'one rocket on the scene').toHaveLength(1)
    const [rocket] = rockets
    expect(rocket.name).toBe('WE_ROCKT')
    expect(rocket.box).toEqual(extentIn(CAMP_MAD, 'WE_ROCKT'))
    // The exe turns the body to the frame's MOVEMENT (weapons/fire/
    // projectile-pose.md, 0x436163..0x436297), and the frame moves it by the
    // velocity the frame BEFORE set along its angles (§ The order within a
    // frame: the pad 0x494888 in the logic, the physics 0x4A8930, state 4's
    // velocity 0x436AAB last). LEFT was down on the last frame too, so its
    // movement is along the angles one turn back: the yaw less 0x40. Pitch
    // up-positive, yaw forward (cos, sin) on game x and z; world space is the
    // game's with y and z negated.
    const headingOf = (pitchUnits: number, yawUnits: number): Spot => {
      const pitch = (pitchUnits * 2 * Math.PI) / TURN
      const yaw = (yawUnits * 2 * Math.PI) / TURN
      return { x: Math.cos(pitch) * Math.cos(yaw), y: Math.sin(pitch), z: -Math.cos(pitch) * Math.sin(yaw) }
    }
    const moved = headingOf(missile.pitch, missile.yaw - STEER)
    expect(dot(rocket.nose, moved), "the nose is not along the last frame's movement").toBeGreaterThan(0.999)
    expect(dot(rocket.side, exeSide(moved)), 'the missile is rolled round its nose').toBeGreaterThan(0.999)
    // …which is a frame's turn, 5.6°, behind its own angles (cos 5.6° ≈ 0.995).
    expect(dot(rocket.nose, headingOf(missile.pitch, missile.yaw)), 'the nose is already along the turned angles').toBeLessThan(0.999)
    // ON THE CANVAS, from beside it.
    const seen = await withAndWithout(page, rocket)
    expect(seen.changed, `pixels the mesh changes, of ${seen.spots}:\n${seen.grid}`).toBeGreaterThan(seen.spots / 2)
  } finally {
    await pause(page, false)
  }
  // …and FIRE ends it, so the turn can hand over (0x494839 → 0x435B90).
  await tap(page, 'fire')
  expect(app.errors()).toEqual([])
})

const HOMING_MISSILE = 34

test('34 HOMING MISSILE (#452 R1, R4): drawn as WE_ROCKT nose along its flight, ridden in mode 0x0A', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(await give(page, HOMING_MISSILE)).toBe(true)
  // Taken in hand the way a player takes it: the menu put away whatever the
  // give seated, then 34 out of it, which opens the targeting view
  // (e2e/002/homing-view.spec.ts).
  await tap(page, 'skills')
  await tap(page, 'skills')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, HOMING_MISSILE), '34 is not in the menu').toBe(true)
  const view = (): Promise<string> =>
    page.evaluate(() => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return pow.debug.view()
    })
  await expect.poll(view, { timeout: 5000, message: 'the targeting view to take the camera' }).toBe('target')
  // The cursor walked well out ahead, past the 1024 a press snaps onto the
  // shooter from (weapons/targeting.md, 0x497B40), then placed; the second
  // press is the gauge's, and its release fires (0x493A8E, 0x493EA3).
  await hold(page, 'walkForward', 2500)
  await tap(page, 'fire')
  await expect.poll(view, { timeout: 3000, message: 'the targeting view to close' }).not.toBe('target')
  await hold(page, 'fire', 700)

  // Frame by frame, in the page: the first frame the missile is drawn clear
  // of the pig, then the next frame it has moved — and the world frozen there.
  const caught = await page.evaluate(async () => {
    const { pow } = window
    if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
    const { debug, battle } = pow
    const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))
    const clear = (one: { x: number; z: number }): boolean => {
      const pig = debug.currentPig()
      // World space: a game z is a world −z (docs/facts/space-and-scale.md).
      return Math.hypot(one.x - pig.x, one.z + pig.z) > 300
    }
    const until = performance.now() + 10_000
    let first: ReturnType<typeof debug.rocketMeshes>[number] | null = null
    while (performance.now() < until) {
      await frame()
      const [one] = debug.rocketMeshes()
      if (one === undefined) {
        if (first !== null) return { first, then: null, seen: '' }
        continue
      }
      if (first === null) {
        if (clear(one)) first = one
        continue
      }
      if (one.x === first.x && one.y === first.y && one.z === first.z) continue
      battle.pause(true)
      return { first, then: one, seen: debug.view() }
    }
    return null
  })
  expect(caught, 'no homing missile was drawn clear of the pig').not.toBeNull()
  if (caught === null) return
  const { first, then, seen } = caught
  expect(then, 'the missile went before a second frame of it was drawn').not.toBeNull()
  if (then === null) return
  try {
    // exe: weapons/missiles.md, the rows table — object 423, `WE_ROCKT`; the
    // NODE's own name and geometry, CAMP.MAD's copy (the same bytes in every
    // map, the first test above).
    expect(then.name).toBe('WE_ROCKT')
    expect(then.box).toEqual(extentIn(CAMP_MAD, 'WE_ROCKT'))
    // exe: weapons/fire/projectile-pose.md — kind 35's +0x26 is 1 (0x4C25CE):
    // its nose along the line it flew between the two frames, rolled as the
    // exe turns it.
    const moved = { x: then.x - first.x, y: then.y - first.y, z: then.z - first.z }
    const length = Math.hypot(moved.x, moved.y, moved.z)
    const along = dot(then.nose, { x: moved.x / length, y: moved.y / length, z: moved.z / length })
    expect(along, 'the nose is not along the flight').toBeGreaterThan(0.99)
    expect(dot(then.side, exeSide(moved)), 'the missile is rolled round its nose').toBeGreaterThan(0.99)
    // exe: 0x47AFE6 → 0x49EC20 — the camera is on the missile in mode 0x0A
    // (three/chase.ts `rideJet`; its numbers are unit/homingScreen.spec.ts's).
    expect(seen, 'the view riding the missile').toBe('rideJet')
    // ON THE CANVAS, from beside it: most of the spots laid over its body.
    const painted = await withAndWithout(page, then)
    expect(painted.changed, `pixels the mesh changes, of ${painted.spots}:\n${painted.grid}`).toBeGreaterThan(
      painted.spots / 2
    )
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})
