// PHASE 002 (app) — A MOUNT'S BARREL IS DRAWN, AND TURNS.
//
// `[exe]` `objects/barrels.md`: a BIG_GUN, a PILLBOX, a TANK and an AM_TANK each
// hang a barrel of their own on a fixed hinge; it only tilts about that hinge,
// and left and right turn the whole carrier (`objects/buildings.md`). The rows
// and the geometry are pinned headless (unit/barrel.spec.ts); this is what the
// player sees, read off the DRAWN nodes and checked on the canvas
// (docs/testing.md § A debug read is not a paint check).

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { chooseSkill, debugState, hold, swapMap, tap, warp } from '../controller'
import { openBattle } from '../load'
import { barrelOfRecord, barrelTip } from '../../src/lib/game/barrel'
import type { BarrelRow } from '../../src/lib/game/barrel'
import { boxOf } from '../../src/lib/game/obstacles'
import type { Obstacle } from '../../src/lib/game/obstacles'
import { provingGroundObjects } from '../../src/lib/game/provingGround'
import type { MapObject } from '../../src/lib/formats/pog'

type Page = import('@playwright/test').Page

interface Spot {
  x: number
  y: number
  z: number
}

type Rgb = [number, number, number]

/** A barrel as the scene draws it (three/debug.ts, `DrawnBarrel`). */
interface Drawn {
  turn: number
  tilt: number
  tip: Spot
  tipWorld: Spot
  hingeWorld: Spot
}

/** What this spec asks of the debug surface: the app's own `pow.debug`. */
interface BarrelDebug {
  barrel(id: number): Drawn | null
  paintBarrels(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  shelter(): { inside: number | null; doorway: number | null; drawn: boolean }
}

const drawnBarrel = (page: Page, id: number): Promise<Drawn | null> =>
  page.evaluate((id) => (window as unknown as { pow: { debug: BarrelDebug } }).pow.debug.barrel(id), id)

const inside = (page: Page): Promise<number | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: BarrelDebug } }).pow.debug.shelter().inside)

const doorway = (page: Page): Promise<number | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: BarrelDebug } }).pow.debug.shelter().doorway)

/** One of the proving ground's records (lib/game/provingGround.ts). */
const record = (name: string): MapObject => {
  const found = provingGroundObjects().find((one) => one.name === name)
  if (!found) throw new Error(`the proving ground places no ${name}`)
  return found
}

const rowOf = (name: string): BarrelRow => {
  const row = barrelOfRecord(name)
  if (!row) throw new Error(`${name} carries no barrel`)
  return row
}

/**
 * The drawn tip against the note's: the carrier's centre plus its turn times the
 * hinge and the tilted tip (lib/game/barrel.ts, `barrelTip`), with the carrier's
 * turn and the barrel's tilt as the scene wears them.
 */
const expectTipOnHinge = (drawn: Drawn, box: Obstacle, row: BarrelRow, what: string): void => {
  const want = barrelTip({ ...box, turn: drawn.turn }, row, drawn.tilt)
  expect(Math.abs(drawn.tip.x - want.x), `${what}: tip x`).toBeLessThan(1)
  expect(Math.abs(drawn.tip.y - want.y), `${what}: tip y`).toBeLessThan(1)
  expect(Math.abs(drawn.tip.z - want.z), `${what}: tip z`).toBeLessThan(1)
}

/**
 * What a lens standing 700 out along the barrel and 250 above it sees, looking
 * back at a point just short of the drawn tip: a grid of pixels round the
 * middle of the frame, with the barrels drawn and without them.
 */
const withAndWithout = (page: Page, drawn: Drawn): Promise<{ shown: Rgb[]; hidden: Rgb[] }> =>
  page.evaluate(
    (drawn) => {
      const { debug } = (window as unknown as { pow: { debug: BarrelDebug } }).pow
      const { tipWorld: tip, hingeWorld: hinge } = drawn
      // Down the barrel from its hinge to its tip, and a little short of the
      // tip so the grid lands on the barrel rather than past its end.
      const along = { x: tip.x - hinge.x, y: tip.y - hinge.y, z: tip.z - hinge.z }
      const length = Math.hypot(along.x, along.y, along.z)
      const unit = { x: along.x / length, y: along.y / length, z: along.z / length }
      const at = { x: tip.x - unit.x * 20, y: tip.y - unit.y * 20, z: tip.z - unit.z * 20 }
      // Out in front of the muzzle and above it, looking back at it.
      const eye = { x: tip.x + unit.x * 700, y: tip.y + unit.y * 700 + 250, z: tip.z + unit.z * 700 }
      const { width, height } = debug.lensFrom(eye, at)
      const step = Math.max(1, Math.floor(height * 0.006))
      const spots: [number, number][] = []
      for (let across = -3; across <= 3; across++) {
        for (let down = -3; down <= 3; down++) {
          spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
        }
      }
      debug.paintBarrels(true)
      const shown = debug.pixelsFrom(eye, at, spots)
      debug.paintBarrels(false)
      const hidden = debug.pixelsFrom(eye, at, spots)
      debug.paintBarrels(true)
      return { shown, hidden }
    },
    drawn
  )

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn. */
const SAME = 24

/** The share of two frames' spots that show something else. */
const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length / a.length

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('every carrier shows its barrel on its hinge, and the rest show none', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)

  // exe: objects/barrels.md — BIG_GUN, PILLBOX, AM_TANK and TANK build one, on
  // the row at 0x4C2D60, and nothing tilts it until a pig does (0x43E6BB).
  for (const name of ['BIG_GUN', 'PILLBOX', 'AM_TANK', 'TANK']) {
    const it = record(name)
    const drawn = await drawnBarrel(page, it.id)
    expect(drawn, `${name} has no barrel drawn`).not.toBeNull()
    if (!drawn) continue
    expect(drawn.tilt, `${name} starts level`).toBeCloseTo(0, 5)
    expectTipOnHinge(drawn, boxOf(it), rowOf(name), name)
  }
  // …and the carriers have none (0x499A5A).
  for (const name of ['CARRY', 'AMLAUNCH']) {
    expect(await drawnBarrel(page, record(name).id), `${name} grew a barrel`).toBeNull()
  }

  // On the canvas: the tank's barrel, looked at down its muzzle, is drawn
  // where its node says — the frame with the barrels and the frame without
  // them disagree there.
  const tank = await drawnBarrel(page, record('TANK').id)
  if (!tank) throw new Error('no tank barrel')
  const frames = await withAndWithout(page, tank)
  expect(differing(frames.shown, frames.hidden), 'the tank barrel is not on the canvas').toBeGreaterThan(0.5)

  expect(app.errors()).toEqual([])
})

test('in a pillbox the aim tilts the barrel and the turn keys turn the whole pillbox', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)

  const pillbox = record('PILLBOX')
  const box = boxOf(pillbox)
  const row = rowOf('PILLBOX')
  // Up against its face, facing in, the way the shelter spec reaches a door: the
  // door scan wants a pig outside the 256 square round the middle to face it
  // within 45° (objects/door-scan.md, 0x46CB09). Forward is (sin h, cos h).
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await expect.poll(() => doorway(page), { timeout: 4000 }).toBe(pillbox.id)
  await tap(page, 'enter')
  await expect.poll(() => inside(page), { timeout: 6000, message: 'he never got in' }).toBe(pillbox.id)

  // 45 HEAVY M-GUN comes up LEVEL (exe: objects/barrels.md, 0x46927C).
  expect(await chooseSkill(page, 45), 'the HMG is not in the pillbox menu').toBe(true)
  const level = await drawnBarrel(page, pillbox.id)
  if (!level) throw new Error('no pillbox barrel')
  expect(level.tilt).toBeCloseTo(0, 5)
  expectTipOnHinge(level, box, row, 'level')
  const levelFrames = await withAndWithout(page, level)
  expect(differing(levelFrames.shown, levelFrames.hidden), 'the level barrel is not on the canvas').toBeGreaterThan(0.5)

  // Up: the aim keys tilt it about its hinge, to the pillbox's own 45° at most
  // (exe: Building::ChangeAim 0x440221).
  await hold(page, 'aimUp', 1500)
  await expect
    .poll(async () => (await drawnBarrel(page, pillbox.id))?.tilt ?? 0, { message: 'the barrel never tilted' })
    .toBeGreaterThan(256)
  const up = await drawnBarrel(page, pillbox.id)
  if (!up) throw new Error('no pillbox barrel')
  expect(up.tilt).toBeLessThanOrEqual(512 + 1e-6)
  expectTipOnHinge(up, box, row, 'tilted')
  expect(up.tip.y, 'tilted up, the tip is higher (Y-down)').toBeLessThan(level.tip.y - 50)
  const hingeMoved = Math.hypot(
    up.hingeWorld.x - level.hingeWorld.x,
    up.hingeWorld.y - level.hingeWorld.y,
    up.hingeWorld.z - level.hingeWorld.z
  )
  expect(hingeMoved, 'the hinge moved').toBeLessThan(1)
  // …and on the canvas it is where the tilted node says, down its new line.
  const upFrames = await withAndWithout(page, up)
  expect(differing(upFrames.shown, upFrames.hidden), 'the tilted barrel is not on the canvas').toBeGreaterThan(0.5)

  // Left and right turn the WHOLE pillbox, and the barrel goes round with it
  // (exe: objects/buildings.md, 0x4402B0), the pig seated at its heading
  // (0x4400B0).
  const before = await debugState(page)
  await hold(page, 'turnRight', 800)
  const turned = await drawnBarrel(page, pillbox.id)
  if (!turned) throw new Error('no pillbox barrel')
  expect(Math.abs(turned.turn - up.turn), 'the pillbox did not turn').toBeGreaterThan(0.05)
  expectTipOnHinge(turned, box, row, 'turned')
  const after = await debugState(page)
  expect(Math.cos(after.heading - (turned.turn + Math.PI / 2)), 'the pig faces the way the barrel points').toBeCloseTo(1, 4)
  expect(Math.hypot(after.x - before.x, after.z - before.z), 'he walked in there').toBeLessThan(1)

  expect(app.errors()).toEqual([])
})
