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
import { HOOF_PUFF_COLOURS, HOOF_PUFF_STEP } from '../../src/lib/game/hoofPuff'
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
 * Near enough for the byte to be read at a record's centre: a record wears the
 * remake's soft blob (three/effects.ts, `buildPuffTexture`), and the fewer pixels
 * it is across, the more of the sand its centre pixel lets through. Measured for
 * #1516 over a puff one frame old, the centres within DUST_SLACK of the byte:
 *
 *   21.7 pixels across (640x480, from 200 out)   44 of 80, the worst 10 a channel off
 *   26.3               (from 166)                71 of 80, 9
 *   32.3               (from 135)                79 of 80, 7
 *   39.1               (from 112)                80 of 80, 6
 *   48.8               (from 90)                 80 of 80, 5
 *
 * From 200 it was about 39 across when the floor below was measured (#1087): the
 * window was 1100x750 and the view 45° tall. The 53.13° view (#346) and the
 * launcher's 640x480 (#702) took it to 21.7, and either alone would have passed.
 */
const SIDES: [number, number][] = [
  [100, 0],
  [-100, 0],
  [0, 100],
  [0, -100]
]
const EYE_UP = 30

/** Where the walking pig's held sand puff is on the canvas, from one side. */
const lookAtThePuff = (
  page: Page,
  colour: Rgb,
  side: [number, number]
): Promise<{ eye: Spot; at: Spot; spots: Pixel[] }> =>
  page.evaluate(
    ({ colour, side, up, reach }) => {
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
      for (const sprite of sprites) {
        const clip = through(projection, through(view, [sprite.x, sprite.y, sprite.z, 1]))
        if (clip[3] <= 0) continue
        const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
        const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
        if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
      }
      return { eye, at, spots }
    },
    { colour, side, up: EYE_UP, reach: OWN_PUFF }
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
      debug.paintHoofPuffs(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintHoofPuffs(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintHoofPuffs(true)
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

/** Sand puff sprites that must show on the sand, of the twenty thrown. With the
 * pigs off the picture every record showed the byte from every side, 640 reads of
 * 640 in eight freezes (#1087, round 1); the floor leaves a quarter for a record
 * whose centre pixel falls where the sprite's soft edge lets the sand through, the
 * way the worst read did: (49,37,4) over sand at (174,159,103). */
const SHOWN_FLOOR = 15

/** How far a pixel must move for a sprite to count as on it, summed over the
 * channels. The two draws are otherwise the same to the last bit. */
const MOVED = 8

/** The dust's colour on the canvas is the exe's byte: (7,5,0) through the cloud
 * draw's `c × 400 >> 6` is (43,31,0), handed to the card as it is (exe:
 * effects/hoof-puff.md, 0x1CA0; effects/cloud.md, the colour packed at
 * 0x48A04A..0x48A086; library/notes.md, `afAdd2dPolyToSortList`, +0x14 copied to
 * the vertices at 0x1000F38D). Laid over whole (three/cloudSprite.ts), so a
 * record's centre is that byte, give or take DUST_SLACK a channel. */
const SAND_DUST: Rgb = [43, 31, 0]
const DUST_SLACK = 6

/**
 * Whether the dust is what moved a pixel: it changed, and to the dust's own byte.
 * OASIS's sunset sand is at times darker than the dust and at times lighter, so the
 * byte is the check and not the direction.
 */
const dusty = (lit: Rgb, bare: Rgb): boolean =>
  Math.abs(lit[0] - bare[0]) + Math.abs(lit[1] - bare[1]) + Math.abs(lit[2] - bare[2]) >= MOVED &&
  lit.every((c, k) => Math.abs(c - SAND_DUST[k]) <= DUST_SLACK)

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
  let best: { look: { eye: Spot; at: Spot; spots: Pixel[] }; shown: number } | null = null
  for (const side of SIDES) {
    const look = await lookAtThePuff(page, SAND_PUFF, side)
    const shot = await withAndWithout(page, look.eye, look.at, look.spots)
    const shown = shot.lit.filter((pixel, i) => dusty(pixel, shot.bare[i])).length
    console.log(`from ${side}: ${look.spots.length} sprites in the picture, ${shown} show dust`)
    console.log(`  lit ${JSON.stringify(shot.lit)}`)
    console.log(`  bare ${JSON.stringify(shot.bare)}`)
    if (best === null || shown > best.shown) best = { look, shown }
  }
  if (best === null) throw new Error('no look was taken')
  const { look } = best
  expect(best.shown, 'the dust is not on the canvas from any side').toBeGreaterThanOrEqual(SHOWN_FLOOR)

  // Five frames and every puff is gone, from the list and from the picture.
  await release(page, 'walkForward')
  await advanceUntil(page, 'every puff is gone after its five frames', async () => (await puffsUp(page)) === 0)
  const gone = await withAndWithout(page, look.eye, look.at, look.spots)
  expect(gone.lit, 'the puffs have left the list and not the canvas').toEqual(gone.bare)
  await letClockGo(page)

  expect(await swapMap(page, 'CAMP')).toBe(true)
  expect(app.errors()).toEqual([])
})
