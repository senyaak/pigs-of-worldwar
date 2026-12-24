// PHASE 002 (app) — A WALK OVER SAND KICKS UP DUST, AND IT IS ON THE CANVAS.
//
// Every step builds the ground's effect at the hoof, and on sand that is effect
// 0x29: twenty flat brown sprites for five frames (exe: effects/hoof-puff.md,
// 0x475421, 0x489268, 0x4892DF). The table and the cloud are pinned in
// unit/hoofPuff.spec.ts; a debug read says what the view thinks and the canvas
// says what was laid down (docs/testing.md), so here a pig walks over OASIS's sand
// and the canvas is read.
//
// The puff lives five frames, so the clock is held and stepped to its first
// (docs/testing.md § The held clock). Held, nothing else moves, and the same look
// drawn with the puffs and without them differs by the puffs and by nothing else.
//
// The pigs are off the picture for both draws, as the droplet flame's check has
// them (e2e/002/droplet-flame.spec.ts). The puff is thrown at the hoof, under the
// walking pig, and a look at it is low: on some frames the pig's legs and belly
// stand between every side and nearly every record, and a draw with the puffs is
// the draw without them to the bit (#1087, round 1: with the pig in, the best of
// the four sides read 6, 8 and 10 records moved in three freezes of eight; with
// it out, all twenty from every side in every one).

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { parsePmg } from '../../src/lib/formats/pmg'
import { cloudSize } from '../../src/lib/game/cloud'
import { HOOF_PUFF_CLOUD, HOOF_PUFF_COLOURS, HOOF_PUFF_STEP } from '../../src/lib/game/hoofPuff'
import { PIG_HEIGHT } from '../../src/lib/game/obstacles'
import { TerrainQuery, WORLD_LIMIT } from '../../src/lib/game/terrain'
import { expect, test } from '../app'
import { press, release, swapMap, warp } from '../controller'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]
type Pixel = [number, number]

interface Spot {
  x: number
  y: number
  z: number
}

/** Terrain type 7, sand: `FT_SAND` and effect 0x29 (exe: anim/audio-events.md,
 * the arm at 0x475140). */
const SAND = 7

/** exe: effects/hoof-puff.md, 0x4892e5..0x48934d — id 0x29 wears 0x1CA0, which
 * is (7,5,0) at five bits a channel. */
const SAND_PUFF = HOOF_PUFF_COLOURS[0x29]

/** A walkable point on sand with sand for a stride ahead of it and the ground
 * level enough that the pig runs rather than scrambles. */
const sandWalk = (query: TerrainQuery): { at: { x: number; z: number }; heading: number } => {
  const reach = WORLD_LIMIT - 2048
  const headings = [0, Math.PI / 2, Math.PI, -Math.PI / 2]
  for (let x = -reach; x < reach; x += 128) {
    for (let z = -reach; z < reach; z += 128) {
      for (const heading of headings) {
        const clear = [0, 256, 512, 768, 1024].every((far) => {
          const ax = x + Math.sin(heading) * far
          const az = z + Math.cos(heading) * far
          return (
            query.tileType(ax, az) === SAND &&
            query.walkable(ax, az) &&
            Math.abs(query.height(ax, az) - query.height(x, z)) < 64
          )
        })
        if (clear) return { at: { x, z }, heading }
      }
    }
  }
  throw new Error('OASIS has no level stretch of sand')
}

/**
 * How near the walking pig a sand record must be to be its own: a pig's height.
 * A hoof is under its pig, and a record a frame out has flown a few tens; every
 * other pig on OASIS stands thousands away. The others throw sand puffs of their
 * own as they stand — #1087's round 1 caught one at another pig 2500 away, and
 * the look aimed between the two puffs saw neither.
 *
 * `currentPig` is game space and the puffs are world space, the same point turned
 * 180° about X, so a game z is the world's −z (docs/facts/space-and-scale.md).
 */
const OWN_PUFF = PIG_HEIGHT

/** The age of the walking pig's own sand puff, or null with none in the air. */
const ownPuffAge = (page: Page, colour: Rgb): Promise<number | null> =>
  page.evaluate(
    ({ colour, reach }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const pig = pow.debug.currentPig()
      const own = pow.debug
        .hoofPuffs()
        .filter((one) => one.colour.every((c, i) => c === colour[i]))
        .find((one) => Math.hypot(one.x - pig.x, -one.z - pig.z) < reach)
      return own === undefined ? null : own.age
    },
    { colour, reach: OWN_PUFF }
  )

/**
 * The four looks at the held puff: from each side, 100 out and 30 up, World space
 * (Y up). The pigs are off the picture, so it is only the ground that could stand
 * in a look's way, and the check takes the best side.
 *
 * Near enough that a record one frame old is about 43 pixels across, so that its
 * corners can be read apart from its centre.
 */
const SIDES: [number, number][] = [
  [100, 0],
  [-100, 0],
  [0, 100],
  [0, -100]
]
const EYE_UP = 30

/** How far out along both sides of its square a record's corner is read, the whole
 * width being 1: outside the circle the square holds, where a round blob has nothing
 * left, and far enough in to be clear of the edge. */
const CORNER = 0.4

/** One look at the puff: the pixels under the records' centres, and those near the
 * four corners of each. */
interface Look {
  eye: Spot
  at: Spot
  spots: Pixel[]
  corners: Pixel[]
}

/** Where the walking pig's held sand puff is on the canvas, from one side, its records of
 * `size` in the library's figure. */
const lookAtThePuff = (page: Page, colour: Rgb, side: [number, number], size: number): Promise<Look> =>
  page.evaluate(
    ({ colour, side, up, reach, size, corner }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const pig = debug.currentPig()
      const sprites = debug
        .hoofPuffs()
        .filter((one) => one.colour.every((c, i) => c === colour[i]))
        .filter((one) => Math.hypot(one.x - pig.x, -one.z - pig.z) < reach)
      if (sprites.length === 0) throw new Error('the held puff has gone')
      const n = sprites.length
      const at = {
        x: sprites.reduce((s, one) => s + one.x, 0) / n,
        y: sprites.reduce((s, one) => s + one.y, 0) / n,
        z: sprites.reduce((s, one) => s + one.z, 0) / n
      }
      const eye = { x: at.x + side[0], y: at.y + up, z: at.z + side[1] }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const spots: Pixel[] = []
      const corners: Pixel[] = []
      const put = (list: Pixel[], x: number, y: number): void => {
        const pixel: Pixel = [Math.floor(x), Math.floor(y)]
        if (pixel[0] >= 0 && pixel[1] >= 0 && pixel[0] < width && pixel[1] < height) list.push(pixel)
      }
      for (const sprite of sprites) {
        const clip = through(projection, through(view, [sprite.x, sprite.y, sprite.z, 1]))
        if (clip[3] <= 0) continue
        const x = ((clip[0] / clip[3] + 1) / 2) * width
        const y = ((1 - clip[1] / clip[3]) / 2) * height
        put(spots, x, y)
        // The square is its size over the depth, in pixels (exe: library/notes.md § The
        // SIZE unit, _d3d.dll 0x1000F1B4).
        const out = (corner * size) / clip[3]
        for (const [right, down] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) put(corners, x + right * out, y + down * out)
      }
      return { eye, at, spots, corners }
    },
    { colour, side, up: EYE_UP, reach: OWN_PUFF, size, corner: CORNER }
  )

/** The same look over the same held world, drawn with the puffs and without,
 * with no frame between the two. */
const withAndWithout = (page: Page, eye: Spot, at: Spot, spots: Pixel[]): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, spots }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      debug.paintPigs(false)
      debug.paintHurtSmoke(false)
      debug.paintHoofPuffs(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintHoofPuffs(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintHoofPuffs(true)
      debug.paintHurtSmoke(true)
      debug.paintPigs(true)
      return { lit, bare }
    },
    { eye, at, spots }
  )

const puffsUp = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.hoofPuffs().length
  })

/** Records whose centre must show dust from the best side, of the twenty thrown, and
 * the share of the corners in the picture that must. The rest is for a square the
 * ground cuts, and for a pixel the smoothed edge of a neighbour runs through. */
const SHOWN_FLOOR = 15
const CORNERS_FLOOR = 0.75

/** What one record adds is the exe's byte: (7,5,0) through the cloud draw's
 * `c × 400 >> 6` is (43,31,0), handed to the card as it is and added ONE : ONE (exe:
 * effects/hoof-puff.md, 0x1CA0; effects/cloud.md, the colour packed at
 * 0x48A03E..0x48A086, the flags at 0x489FF5; library/notes.md,
 * `afAdd2dPolyToSortList`, +0x14 copied to the vertices at 0x1000F38D). One a
 * channel is the card's rounding. */
const SAND_DUST: Rgb = [43, 31, 0]
const ROUNDING = 1

/** exe: effects/hoof-puff.md, 0x489268 — the records of a puff. */
const RECORDS = HOOF_PUFF_CLOUD.count

/**
 * Whether the dust, and nothing else, is what moved a pixel: it is the ground plus
 * the dust's byte once for each record over it, a whole number of them, up to white.
 * A record laid over the ground, or one with a rim that thins, is not that.
 */
const dusty = (lit: Rgb, bare: Rgb): boolean =>
  Array.from({ length: RECORDS }, (_, n) => n + 1).some((over) =>
    lit.every((c, k) => Math.abs(c - Math.min(255, bare[k] + over * SAND_DUST[k])) <= ROUNDING)
  )

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('a walk over sand kicks up brown dust at the hooves', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // OASIS: sand, under a sunset — not a night map, so the dust is the filled
  // cloud the exe gives by day (exe: sky/notes.md, OASIS's mood 8;
  // effects/hoof-puff.md, 0x48936c). What a night map's dust draws is open
  // (effects/hoof-puff.md § Open, senyaak/pigs-disasm#81).
  await openBattle(page)
  expect(await swapMap(page, 'OASIS')).toBe(true)
  const oasis = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'OASIS.PMG'))))
  const walk = sandWalk(oasis)
  await warp(page, walk.at.x, walk.at.z, walk.heading)

  await holdClock(page)
  await press(page, 'walkForward')
  // Its first frame, so the records have left the hoof. The key stays down while
  // the puff is read: letting it go steps the clock.
  await advanceUntil(page, 'the walk over sand throws a sand puff', async () => {
    const age = await ownPuffAge(page, SAND_PUFF)
    return age !== null && age >= HOOF_PUFF_STEP
  })
  const age = await ownPuffAge(page, SAND_PUFF)
  if (age === null) throw new Error('the held puff has gone')
  const size = cloudSize({ age, size: HOOF_PUFF_CLOUD.size })
  let best: { look: Look; shown: number; corners: number } | null = null
  for (const side of SIDES) {
    const look = await lookAtThePuff(page, SAND_PUFF, side, size)
    const shot = await withAndWithout(page, look.eye, look.at, [...look.spots, ...look.corners])
    const dust = shot.lit.map((pixel, i) => dusty(pixel, shot.bare[i]))
    const shown = dust.slice(0, look.spots.length).filter((one) => one).length
    const corners = dust.slice(look.spots.length).filter((one) => one).length / look.corners.length
    console.log(`from ${side}: ${look.spots.length} sprites in the picture, ${shown} show dust`)
    console.log(`  ${look.corners.length} corners in the picture, ${corners.toFixed(2)} of them show dust`)
    console.log(`  lit ${JSON.stringify(shot.lit)}`)
    console.log(`  bare ${JSON.stringify(shot.bare)}`)
    if (best === null || shown + corners > best.shown + best.corners) best = { look, shown, corners }
  }
  if (best === null) throw new Error('no look was taken')
  const { look } = best
  // R2 (#1558): added to the sand, exe: effects/cloud.md, 0x489FF5.
  expect(best.shown, 'the dust is not on the canvas from any side').toBeGreaterThanOrEqual(SHOWN_FLOOR)
  // R1 (#1558): …and the same out to its corners, exe: effects/cloud.md, 0x489FED.
  expect(best.corners, "the records' corners are not the dust their centres are").toBeGreaterThanOrEqual(CORNERS_FLOOR)

  // Five frames and every puff is gone, from the list and from the picture.
  await release(page, 'walkForward')
  await advanceUntil(page, 'every puff is gone after its five frames', async () => (await puffsUp(page)) === 0)
  const gone = await withAndWithout(page, look.eye, look.at, look.spots)
  expect(gone.lit, 'the puffs have left the list and not the canvas').toEqual(gone.bare)
  await letClockGo(page)

  expect(await swapMap(page, 'CAMP')).toBe(true)
  expect(app.errors()).toEqual([])
})
