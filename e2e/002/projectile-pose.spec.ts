// PHASE 002 — which way a lob's model points in flight: the MORTAR's shell
// nose first along its path, and a thrown GRENADE in the pose it was born in.
//
// exe: weapons/fire/projectile-pose.md — the draw places a projectile's model
// by its body's own 3×3 (0x45E1FA..0x45E246); the constructor turns every
// projectile's 3×3 to Rx(pitch) · Ry(yaw) of its aim (0x432371, through slot
// +0x48 = 0x4A95A0); and a row whose +0x26 is 1 has it turned again every
// frame it moves, to Ry(yaw) · Rz(tilt) of that frame's movement
// (0x4361F2..0x436297) — the mortar's shell, kind 42, is one (byte 0x4C26E6),
// a grenade's row is not (`weapons/mines.md`). The model is built Y-flipped
// (0x45E3F5), so its file −y end is +y in the exe's y-up world.
//
// The shell is read off the DRAWN node, and then on the canvas (docs/testing.md:
// a debug read is not a paint check): the same frozen frame drawn with the
// lob's mesh and without it, from beside it, must differ where the mesh
// projects. The grenade is near round, so its pose is read off the node only.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, holding, press, release, tap, warp, weaponOut } from '../controller'
import { openBattle } from '../load'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { GAME_DIR } from '../launch'
import { parsePog } from '../../src/lib/formats/pog'
import { DUMMY_MODEL, targetsOf } from '../../src/lib/game/targets'
import { MODEL_SCALE } from '../../src/lib/game/scale'
import { facingRadians, flightFacing } from '../../src/lib/game/flightFacing'
import { yawOfHeading } from '../../src/lib/game/targeting'

const GRENADE = 19
const MORTAR = 28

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

const dot = (a: Spot, b: Spot): number => a.x * b.x + a.y * b.y + a.z * b.z

/**
 * Where the exe puts the model's own +x for a body that moved along `world`
 * (WORLD space): Ry(yaw) · Rz(tilt) of the movement in its y-up world
 * (0x4361F2..0x436297), whose first column is (cos yaw · cos tilt, sin tilt,
 * −sin yaw · cos tilt); the world's x, y and z are the exe's x, y and −z.
 */
const exeSide = (world: Spot): Spot => {
  // Game space is the world with y and z negated (docs/facts/space-and-scale.md).
  const facing = flightFacing(world.x, -world.y, -world.z)
  if (facing === null) throw new Error('no movement to turn to')
  const yaw = facingRadians(facing.yaw)
  const tilt = facingRadians(facing.tilt)
  return { x: Math.cos(yaw) * Math.cos(tilt), y: Math.sin(tilt), z: Math.sin(yaw) * Math.cos(tilt) }
}

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

/** The frozen frame from beside the shell — square to its nose, a little
 * above — drawn with its mesh and without, at spots laid over its BODY:
 * eleven along it, model y −80 to 170, by five across, ±40 off the axis.
 * measured: `WE_BAZZ` in CAMP.MAD is a hexagonal prism from model y −112 to
 * 191 whose corners stand 67..81 off the axis, closed by one vertex at −196
 * (docs/facts/weapons/projectile-models.md). Most spots must change, not all. */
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
      const eye = { x: at.x + side.x * 350, y: at.y + 80, z: at.z + side.z * 350 }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const spots: [number, number][] = []
      for (const off of [-40, -20, 0, 20, 40]) {
        for (let along = -80; along <= 170; along += 25) {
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

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
/** CAMP's first dummy: open ground short of it, as the rocket and grenade
 * specs use. */
const FIRST = targetsOf(CAMP.filter((object) => object.name.toUpperCase() === DUMMY_MODEL))[0]

test('R1: a fired MORTAR shell flies nose first along its path', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page)
  await beginTurn(page)
  await warp(page, FIRST.x, FIRST.z - 2200, 0)
  expect(await give(page, MORTAR)).toBe(true)
  await expect.poll(() => holding(page)).toBe(MORTAR)
  // No gauge: the press fires it (lib/game/grenade.ts, row 28). Pressed until
  // the attack is under way — the press does nothing while the mortar is
  // still coming out of the pocket.
  await expect
    .poll(
      async () => {
        const lit = await page.evaluate(() => {
          const { pow } = window
          if (!pow || !pow.debug) throw new Error('no battle scene is up')
          return pow.debug.firing() !== null || pow.debug.lobMeshes().length > 0
        })
        if (!lit) await tap(page, 'fire')
        return lit
      },
      { timeout: 10_000, intervals: [100], message: 'the fire press to fire the mortar' }
    )
    .toBe(true)

  // Frame by frame, in the page: the first frame the shell is drawn clear of
  // the pig, then the next frame it has moved — and the world frozen there.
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
    let first: ReturnType<typeof debug.lobMeshes>[number] | null = null
    while (performance.now() < until) {
      await frame()
      const [one] = debug.lobMeshes()
      if (one === undefined) {
        if (first !== null) return { first, then: null }
        continue
      }
      if (first === null) {
        if (clear(one)) first = one
        continue
      }
      if (one.x === first.x && one.y === first.y && one.z === first.z) continue
      battle.pause(true)
      return { first, then: one }
    }
    return null
  })
  expect(caught, 'no shell was drawn clear of the pig').not.toBeNull()
  if (caught === null) return
  const { first, then } = caught
  expect(then, 'the shell went before a second frame of it was drawn').not.toBeNull()
  if (then === null) return
  try {
    // exe: objects/name-table.md — row 430, the mortar shell's id, is `WE_BAZZ`.
    expect(then.name).toBe('WE_BAZZ')
    // exe: weapons/fire/projectile-pose.md, 0x4C26E6 (+0x26 = 1 on kind 42),
    // 0x4361F2..0x436297 — the nose along the line it flew between the frames…
    const moved = { x: then.x - first.x, y: then.y - first.y, z: then.z - first.z }
    const length = Math.hypot(moved.x, moved.y, moved.z)
    const along = dot(then.nose, { x: moved.x / length, y: moved.y / length, z: moved.z / length })
    expect(along, 'the nose is not along the flight').toBeGreaterThan(0.99)
    // …and the rest of it stood round the nose as Ry(yaw) · Rz(tilt) stands it.
    expect(dot(then.side, exeSide(moved)), 'the shell is rolled round its nose').toBeGreaterThan(0.99)
    // ON THE CANVAS, from beside it: most of the spots laid over its body.
    const seen = await withAndWithout(page, then)
    expect(seen.changed, `pixels the mesh changes, of ${seen.spots}:\n${seen.grid}`).toBeGreaterThan(seen.spots / 2)
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})

test('R2: a thrown GRENADE flies in its birth pose, Rx(pitch) · Ry(yaw) of its aim', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page)
  await beginTurn(page)
  await warp(page, FIRST.x, FIRST.z - 900, 0)
  expect(await give(page, GRENADE)).toBe(true)
  await expect.poll(() => holding(page)).toBe(GRENADE)
  await weaponOut(page)

  // The aim and the heading it leaves on, read as the gauge fills: the throw
  // takes the pig's own (lib/game/lobs.ts `throwOne`).
  const aimed = await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return { aim: pow.debug.aim(), heading: pow.debug.currentHeading() }
  })
  expect(aimed.aim, 'the grenade has an aim').not.toBeNull()
  await press(page, 'fire')
  try {
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const { pow } = window
            if (!pow || !pow.debug) throw new Error('no battle scene is up')
            return pow.debug.charging() ?? 0
          }),
        { timeout: 4000 }
      )
      .toBeGreaterThan(0.3)
  } finally {
    await release(page, 'fire')
  }
  // Frozen on the first frame it is drawn in the air, clear of the pig.
  const drawn = await page.evaluate(async () => {
    const { pow } = window
    if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
    const { debug, battle } = pow
    const until = performance.now() + 5000
    while (performance.now() < until) {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
      const [one] = debug.lobMeshes()
      if (one === undefined) continue
      const pig = debug.currentPig()
      if (Math.hypot(one.x - pig.x, one.z + pig.z) < 150) continue
      battle.pause(true)
      return one
    }
    return null
  })
  expect(drawn, 'no grenade drawn clear of the pig').not.toBeNull()
  if (drawn === null) return
  try {
    expect(drawn.name).toBe('WE_GRE2')
    // exe: weapons/fire/projectile-pose.md, 0x432371 — the constructor turns
    // the body to Rx(pitch) · Ry(yaw), the aim `& 0xFFF` (0x43234D) and the yaw
    // `& 0xFFF` (0x432369), each times π/2048 (0x4BD760 · 0x4BD764); a grenade's
    // row does not turn it after that (`weapons/mines.md`, +0x26 = 0). Its
    // model −y, the exe's +y once the builder has flipped it, goes to
    // (0, cos p, sin p) in the exe's y-up world and its +x to
    // (cos y, sin p · sin y, −cos p · sin y); the world's z is the exe's −z.
    const pitch = facingRadians((aimed.aim ?? 0) & 0xfff)
    const yaw = facingRadians(yawOfHeading(aimed.heading))
    const nose = { x: 0, y: Math.cos(pitch), z: -Math.sin(pitch) }
    const side = { x: Math.cos(yaw), y: Math.sin(pitch) * Math.sin(yaw), z: Math.cos(pitch) * Math.sin(yaw) }
    expect(dot(drawn.nose, nose), `model −y ${JSON.stringify(drawn.nose)}`).toBeGreaterThan(0.999)
    expect(dot(drawn.side, side), `model +x ${JSON.stringify(drawn.side)}`).toBeGreaterThan(0.999)
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})
