// PHASE 002 — A BREAKABLE KNOCKED LOOSE IS DRAWN WHERE IT IS.
//
// `[exe]` `objects/woken-matrix.md` and `objects/woken-life.md` in the disasm repo:
// a piece the wake 0x4A9720 put on the awake list falls, turns and lies where it
// landed until it wears out. Every number is unit/wokenPiece.spec.ts's. Here is what
// only the whole battle can show, on CAMP's signpost: its mesh goes with the body,
// turned as it is, and the picture has it there and no longer where it stood.
//
// …and on RIDGE's house, a floor whose wall is knocked out from under it comes down by
// itself (`objects/breakable-wake.md`; unit/nudge.spec.ts has the numbers).
//
// The spec wakes the first piece through the debug surface, with a motion of its own
// choosing.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { openBattle } from '../load'
import { loadMapObjects } from '../../src/main/assets'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

interface Drawn {
  centre: Spot
  centreWorld: Spot
  alongWorld: Spot
  along: Spot
  across: Spot
}

interface LooseDebug {
  wakePiece(id: number, velocity: Spot, spin: Spot): void
  hull(id: number): Drawn | null
  propDrawn(id: number): boolean
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  heard(): { sound: string }[]
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[], without?: readonly number[]): Rgb[]
}

const MAP = 'CAMP'
/** CAMP's two signposts, 100 points each, standing in the open. */
const PIECE = 'SIGN'

/** How far apart two pixels may be, over the three channels, and still be the same
 * thing drawn (e2e/002/hull-toss.spec.ts). */
const SAME = 24

test.beforeAll(() => {
  expect(existsSync(PHASE_ENV), 'run e2e/000/foundation.spec.ts first').toBe(true)
})

const drawn = (page: Page, id: number): Promise<Drawn | null> =>
  page.evaluate(
    (id) => (window as unknown as { pow: { debug: LooseDebug } }).pow.debug.hull(id),
    id
  )

/** How many times the bank has been asked for this sound. */
const asked = (page: Page, name: string): Promise<number> =>
  page.evaluate(
    (name) =>
      (window as unknown as { pow: { debug: LooseDebug } }).pow.debug.heard().filter((one) => one.sound === name).length,
    name
  )

/** The share of the pixels round the middle of a look at `at`, world space, that are
 * the piece's: drawn with it and without. */
const share = (page: Page, id: number, at: Spot): Promise<number> =>
  page.evaluate(
    ({ id, at, same }) => {
      const { debug } = (window as unknown as { pow: { debug: LooseDebug } }).pow
      const eye = { x: at.x + 500, y: at.y + 600, z: at.z + 500 }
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
      const other = whole.filter(
        (pixel, i) => pixel.reduce((sum, channel, c) => sum + Math.abs(channel - without[i][c]), 0) > same
      )
      return other.length / whole.length
    },
    { id, at, same: SAME }
  )

/** The picture from close by, looking at `at`, world space, for whoever checks the run:
 * the battle's own camera may be looking anywhere. */
const picture = async (page: Page, at: Spot, name: string): Promise<void> => {
  const url = await page.evaluate((at) => {
    const { debug } = (window as unknown as { pow: { debug: LooseDebug } }).pow
    debug.pixelsFrom({ x: at.x + 900, y: at.y + 500, z: at.z + 900 }, at, [])
    // The 3D one among the battle's canvases; the dashboard's are flat.
    const canvas = [...document.querySelectorAll<HTMLCanvasElement>('#battle canvas')].find(
      (one) => one.getContext('webgl2') !== null
    )
    if (canvas === undefined) throw new Error('the battle has no 3D canvas')
    return canvas.toDataURL('image/png')
  }, at)
  await writeFile(test.info().outputPath(name), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
}

test('a signpost knocked loose flies, lies down where it lands and wears out', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const { objects } = await loadMapObjects(path.join(GAME_DIR, 'Maps', `${MAP}.POG`))
  const sign = objects.find((one) => one.name === PIECE)
  if (sign === undefined) throw new Error(`${MAP} places no ${PIECE}`)

  await openBattle(page, MAP)
  // The pig stays where it starts: the sign marks a minefield.
  const stood = await drawn(page, sign.id)
  if (stood === null) throw new Error(`the ${PIECE} is not drawn`)
  expect(await share(page, sign.id, stood.centreWorld)).toBeGreaterThan(0.3)
  await picture(page, stood.centreWorld, 'sign-standing.png')
  const thuds = await asked(page, 'I_PICKUP')

  await page.evaluate(
    ([id]) => {
      const { debug } = (window as unknown as { pow: { debug: LooseDebug } }).pow
      debug.wakePiece(id, { x: 25, y: -70, z: 0 }, { x: 0, y: 0, z: 0.12 })
    },
    [sign.id] as const
  )
  // Drawn off the ground, Y-down, and turned about the axis it spins on.
  await expect
    .poll(async () => stood.centre.y - ((await drawn(page, sign.id))?.centre.y ?? stood.centre.y), {
      timeout: 10_000,
      intervals: [15],
      message: 'the sign was never drawn in the air'
    })
    .toBeGreaterThan(150)
  await picture(page, (await drawn(page, sign.id))?.centreWorld ?? stood.centreWorld, 'sign-in-the-air.png')

  // Down again: drawn near the ground, away from where it stood, no longer upright.
  let last = stood
  await expect
    .poll(
      async () => {
        const now = (await drawn(page, sign.id)) ?? last
        const moved = Math.hypot(
          now.centre.x - last.centre.x,
          now.centre.y - last.centre.y,
          now.centre.z - last.centre.z
        )
        last = now
        return moved
      },
      { timeout: 10_000, intervals: [100], message: 'the sign never came down' }
    )
    .toBeLessThan(8)
  expect(await page.evaluate((id) => (window as unknown as { pow: { debug: LooseDebug } }).pow.debug.propDrawn(id), sign.id)).toBe(true)
  expect(Math.hypot(last.centre.x - stood.centre.x, last.centre.z - stood.centre.z)).toBeGreaterThan(150)
  // Its own up, off its two drawn axes: straight up at first.
  const up = ({ along, across }: Drawn): number => Math.abs(across.z * along.x - across.x * along.z)
  expect(up(stood)).toBeCloseTo(1, 2)
  expect(up(last)).toBeLessThan(0.9)

  // On the canvas: there where it lies, and not where it stood.
  expect(await share(page, sign.id, last.centreWorld), 'the sign is not in the picture where it lies').toBeGreaterThan(0.2)
  expect(await share(page, sign.id, stood.centreWorld), 'the sign is still in the picture where it stood').toBeLessThan(0.1)
  await picture(page, last.centreWorld, 'sign-on-the-ground.png')
  // exe: 0x48EA2B - a SIGN, kind 0x17, thuds I_PICKUP on the ground (#813 R1;
  // unit/pieceThud.spec.ts).
  expect(await asked(page, 'I_PICKUP'), 'the sign made no thud').toBeGreaterThan(thuds)

  // exe: 0x48EA59..0x48EA6D — past 100 frames awake, 4 s, its next contact breaks it.
  await expect
    .poll(
      () => page.evaluate((id) => (window as unknown as { pow: { debug: LooseDebug } }).pow.debug.propDrawn(id), sign.id),
      { timeout: 20_000, message: 'the sign never wore out' }
    )
    .toBe(false)
  expect(app.errors()).toEqual([])
})

test('a wall knocked out from under a floor brings the floor down', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const { objects } = await loadMapObjects(path.join(GAME_DIR, 'Maps', 'RIDGE.POG'))
  const find = (name: string) => {
    const one = objects.find((each) => each.name === name)
    if (one === undefined) throw new Error(`RIDGE places no ${name}`)
    return one
  }
  const floor = find('STF03PPP')
  const wall = find('STW05_W_')

  await openBattle(page, 'RIDGE')
  const stood = await drawn(page, floor.id)
  if (stood === null) throw new Error('the floor is not drawn')
  await picture(page, stood.centreWorld, 'floor-standing.png')

  // Out from under it, 60 a frame.
  const away = { x: wall.x - floor.x, z: wall.z - floor.z }
  const by = 60 / Math.hypot(away.x, away.z)
  await page.evaluate(
    ([id, x, z]) => {
      const { debug } = (window as unknown as { pow: { debug: LooseDebug } }).pow
      debug.wakePiece(id, { x, y: 0, z }, { x: 0, y: 0, z: 0 })
    },
    [wall.id, away.x * by, away.z * by] as const
  )
  // exe: 0x4A9DF3 — nobody touches the floor: two to nine frames, and it falls.
  await expect
    .poll(async () => ((await drawn(page, floor.id))?.centre.y ?? stood.centre.y) - stood.centre.y, {
      timeout: 10_000,
      intervals: [15],
      message: 'the floor never came down'
    })
    .toBeGreaterThan(60)
  await picture(page, stood.centreWorld, 'floor-coming-down.png')
  // exe: 0x48E9EB, 0x48EEBB - a building set's piece, kinds 0x6E on, rustles P_BUSH.
  await expect.poll(() => asked(page, 'P_BUSH'), { message: 'nothing of the house rustled' }).toBeGreaterThan(0)
  expect(app.errors()).toEqual([])
})
