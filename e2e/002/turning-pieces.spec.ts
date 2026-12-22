// PHASE 002 — A WINDMILL'S SAILS, A PUMP'S ARM AND A RADAR DISH ARE SEEN TO TURN.
//
// `[exe]` `movement/turned-bodies.md` § A placed prop, in the disasm repo. Every number
// is unit/turningPieces.spec.ts's. Here is what only the whole battle can show, on the
// maps that place them: the mesh goes round with the body, the picture has the end of a
// sail where it has come to and no longer where it was, and a paused battle holds it
// still.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { tap } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { loadMapObjects } from '../../src/main/assets'
import type { MapObject } from '../../src/lib/formats/pog'
import type { DrawnHull } from '../../src/renderer/src/three/debug'

type Page = import('@playwright/test').Page
type Spot = DrawnHull['centre']
type Rgb = [number, number, number]

interface TurningDebug {
  hull(id: MapObject['id']): DrawnHull | null
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[], without?: readonly number[]): Rgb[]
}
type Pow = { pow: { debug: TurningDebug; battle: { paused(): boolean } } }

/** How far apart two pixels may be, over the three channels, and still be the same
 * thing drawn (e2e/002/hull-toss.spec.ts). */
const SAME = 24

/** Five of the exe's 40 ms frames (`scale/frame-rate.md`, 0x48F02B). */
const FIVE_FRAMES_MS = 200

test.beforeAll(() => {
  expect(existsSync(PHASE_ENV), 'run e2e/000/foundation.spec.ts first').toBe(true)
})

const recordOf = async (map: string, name: MapObject['name']): Promise<MapObject> => {
  const { objects } = await loadMapObjects(path.join(GAME_DIR, 'Maps', `${map}.POG`))
  const record = objects.find((one) => one.name === name)
  if (record === undefined) throw new Error(`${map} places no ${name}`)
  return record
}

const drawn = async (page: Page, id: MapObject['id']): Promise<DrawnHull> => {
  const hull = await page.evaluate((id) => (window as unknown as Pow).pow.debug.hull(id), id)
  if (hull === null) throw new Error(`the piece ${id} is not drawn`)
  return hull
}

/** A direction of game space in the world's, which is half a turn about x away
 * (docs/facts/space-and-scale.md). */
const inWorld = (way: Spot, by: number): Spot => ({ x: way.x * by, y: -way.y * by, z: -way.z * by })
const plus = (a: Spot, b: Spot): Spot => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })

/** Where on its own +z the piece is drawn, `out` from its middle, world space. */
const endOf = (piece: DrawnHull, out: number): Spot => plus(piece.centreWorld, inWorld(piece.across, out))

/** The angle between two of its +z ends, in 4096ths of a circle. */
const between = (a: Spot, b: Spot): number =>
  (Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z))) / (2 * Math.PI)) * 4096

/** The share of the pixels round the middle of a look from `eye` at `at` that are the
 * piece's: drawn with it and without. */
const share = (page: Page, id: MapObject['id'], eye: Spot, at: Spot): Promise<number> =>
  page.evaluate(
    ({ id, eye, at, same }) => {
      const { debug } = (window as unknown as Pow).pow
      const { width, height } = debug.lensFrom(eye, at)
      const spots: [number, number][] = []
      for (let across = -4; across <= 4; across++) {
        for (let down = -4; down <= 4; down++) {
          spots.push([
            Math.floor(width / 2 + (across * height) / 100),
            Math.floor(height / 2 + (down * height) / 100)
          ])
        }
      }
      const whole = debug.pixelsFrom(eye, at, spots)
      const without = debug.pixelsFrom(eye, at, spots, [id])
      const its = whole.filter(
        (pixel, i) => pixel.reduce((sum, channel, c) => sum + Math.abs(channel - without[i][c]), 0) > same
      )
      return its.length / whole.length
    },
    { id, eye, at, same: SAME }
  )

/** The picture from `eye`, for whoever checks the run: the battle's own camera may be
 * looking anywhere. */
const picture = async (page: Page, eye: Spot, at: Spot, name: string): Promise<void> => {
  const url = await page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as Pow).pow
      debug.pixelsFrom(eye, at, [])
      // The 3D one among the battle's canvases; the dashboard's are flat.
      const canvas = [...document.querySelectorAll<HTMLCanvasElement>('#battle canvas')].find(
        (one) => one.getContext('webgl2') !== null
      )
      if (canvas === undefined) throw new Error('the battle has no 3D canvas')
      return canvas.toDataURL('image/png')
    },
    { eye, at }
  )
  await writeFile(test.info().outputPath(name), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
}

interface Looked {
  id: MapObject['id']
  name: MapObject['name']
  /** How far out along its +z to look, inside its art. */
  out: number
  /** From where, off the spot looked at, world space. */
  from: (piece: DrawnHull) => Spot
}

/** The end of the piece is in the picture, `turn` moves it on, and the picture has it
 * at its new place and nothing of it at the old. */
const turnsOnTheCanvas = async (page: Page, { id, name, out, from }: Looked, turn: () => Promise<void>): Promise<void> => {
  const was = await drawn(page, id)
  const off = from(was)
  const before = endOf(was, out)
  const far = plus(was.centreWorld, { x: off.x * 2, y: off.y * 2, z: off.z * 2 })
  expect(await share(page, id, plus(before, off), before), `${name}'s end is not in the picture`).toBeGreaterThan(0.3)
  await picture(page, far, was.centreWorld, `${name}-before.png`)

  await turn()
  const now = await drawn(page, id)
  const after = endOf(now, out)
  await picture(page, far, was.centreWorld, `${name}-after.png`)
  expect(await share(page, id, plus(after, off), after), `${name}'s end is not where it has turned to`).toBeGreaterThan(0.3)
  expect(await share(page, id, plus(before, off), before), `${name}'s end is still where it was`).toBeLessThan(0.05)
}

/** From down its own axle, and a little over it. */
const alongTheAxle = (by: number) => ({ alongWorld }: DrawnHull): Spot =>
  plus({ x: 0, y: by / 4, z: 0 }, { x: alongWorld.x * by, y: alongWorld.y * by, z: alongWorld.z * by })

test('TWIN: the windmill\'s sails and the radar dish turn, and stand still in a pause', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const sail = await recordOf('TWIN', 'WIND2H')
  const dish = await recordOf('TWIN', 'RADAR')
  await openBattle(page, 'TWIN')
  await holdClock(page)

  const sailWas = await drawn(page, sail.id)
  await turnsOnTheCanvas(page, { id: sail.id, name: 'windmill', out: 120, from: alongTheAxle(500) }, () =>
    advance(page, FIVE_FRAMES_MS)
  )
  const sailNow = await drawn(page, sail.id)
  // exe: 0x48D1DA — 0x60 a frame, about its own level axle (0x48E50A).
  expect(between(sailWas.across, sailNow.across)).toBeCloseTo(5 * 0x60, 1)
  expect(between(sailWas.along, sailNow.along)).toBeCloseTo(0, 1)
  expect(sailNow.along.y).toBeCloseTo(0, 6)

  const dishWas = await drawn(page, dish.id)
  await turnsOnTheCanvas(
    page,
    { id: dish.id, name: 'radar', out: 100, from: () => ({ x: 150, y: 350, z: 150 }) },
    () => advance(page, FIVE_FRAMES_MS)
  )
  const dishNow = await drawn(page, dish.id)
  // exe: 0x48D1AF — 0x80 a frame, about the vertical (0x48DCC8).
  expect(between(dishWas.across, dishNow.across)).toBeCloseTo(5 * 0x80, 1)
  expect(dishNow.across.y).toBeCloseTo(0, 6)

  // exe: 0x47FBB2..0x47FBD4 — a paused battle runs no world step.
  await tap(page, 'pause')
  expect(await page.evaluate(() => (window as unknown as Pow).pow.battle.paused())).toBe(true)
  const held = [await drawn(page, sail.id), await drawn(page, dish.id)]
  await advance(page, 1000)
  expect([await drawn(page, sail.id), await drawn(page, dish.id)]).toEqual(held)
  await tap(page, 'pause')
  await advance(page, FIVE_FRAMES_MS)
  expect(between(held[0].across, (await drawn(page, sail.id)).across)).toBeGreaterThan(4 * 0x60)
})

test('ROAD: the big windmill\'s sails turn at a sixth of the speed', async ({ app }) => {
  const { page } = app
  const sail = await recordOf('ROAD', 'WIN_SH')
  await openBattle(page, 'ROAD')
  await holdClock(page)
  const was = await drawn(page, sail.id)
  await turnsOnTheCanvas(page, { id: sail.id, name: 'big-windmill', out: 850, from: alongTheAxle(1800) }, () =>
    advance(page, 5 * FIVE_FRAMES_MS)
  )
  // exe: 0x48D1E6 — 0x10 a frame.
  expect(between(was.across, (await drawn(page, sail.id)).across)).toBeCloseTo(25 * 0x10, 1)
})

test('FINAL: the pump\'s arm rocks to and fro', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const arm = await recordOf('FINAL', 'SW2ARM')
  await openBattle(page, 'FINAL')
  await holdClock(page)
  // exe: 0x48E26F, 0x48E323 — 0x180 either way, 33.75 degrees, and back.
  const most = Math.sin((0x180 / 4096) * 2 * Math.PI)
  const lift = async (): Promise<number> => -(await drawn(page, arm.id)).across.y
  await advanceUntil(page, 'the arm\'s +z end up', async () => (await lift()) > most - 0.001)
  await turnsOnTheCanvas(page, { id: arm.id, name: 'pump', out: 600, from: alongTheAxle(1500) }, () =>
    advanceUntil(page, 'the arm\'s +z end down', async () => {
      const now = await lift()
      expect(Math.abs(now)).toBeLessThanOrEqual(most + 1e-6)
      return now < -most + 0.001
    })
  )
})
