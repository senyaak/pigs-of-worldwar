// PHASE 002 — THE SHADOW: a round dark spot on the ground under a pig and under
// a laid mine, the size the exe gives it, on the canvas.
//
// exe: library/shadow.md (disasm repo) — 0x44EBA0 lays a square of the expltims
// TIM `Shad_org` under a pig (`Pig::Draw` 0x440A20) and a projectile (the
// generic draw 0x45E110), side two thirds of the caller's size: 98 under a pig
// on the ground, 72 under a laid mine; every vertex at alpha 0x40, so the ground
// shows through at 0.749.
//
// A PAINT CHECK (docs/testing.md: a debug read is not a paint check): the same
// frozen frame, looked at from straight above, drawn with the shadows and
// without, with the pig — and the mine — taken off the picture so nothing stands
// over the spot. Where the two differ is the disc; its width on the screen,
// brought back to world units through the lens, is its size.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { beginTurn, holding, warp } from '../controller'
import { openBattle } from '../load'
import { parseArchive } from '../../src/lib/formats/mad'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { parseTim } from '../../src/lib/formats/tim'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { SHADOW_ALPHA, SHADOW_ARCHIVE } from '../../src/lib/game/shadow'

const MINE = 35
/** Clip 77 of `Chars/mcap.mad`, the archive's own "Lay Mine" (lib/game/grenade.ts). */
const LAY_CLIP = 77

const QUERY = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))
const OBJECTS = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))

/** `Shad_org` as the repo's own reader decodes it. */
const SHAD_ORG = (() => {
  const data = readFileSync(path.join(GAME_DIR, SHADOW_ARCHIVE))
  const entry = parseArchive(data).entries.find((one) => one.name.toLowerCase() === 'shad_org.tim')
  if (!entry) throw new Error(`no Shad_org.tim in ${SHADOW_ARCHIVE}`)
  return parseTim(data.subarray(entry.offset, entry.offset + entry.size))
})()

/** How many of the image's middle row are drawn: the disc's width in texels. */
const MIDDLE_ROW = (() => {
  const row = SHAD_ORG.height / 2
  let opaque = 0
  for (let x = 0; x < SHAD_ORG.width; x++) if (SHAD_ORG.rgba[(row * SHAD_ORG.width + x) * 4 + 3] > 0) opaque++
  return opaque
})()

/**
 * Open ground with nothing standing near it: a square 1200 across of one height,
 * dry, walkable and clear of mines, and no map object within 1000 of its middle
 * — so a look from above sees the ground and the spot and nothing else.
 */
function flatPlace(): { x: number; z: number } {
  for (let row = 2; row < 62; row++) {
    for (let col = 2; col < 62; col++) {
      const x = -16384 + col * 512 + 256
      const z = 16384 - row * 512 - 256
      const level = QUERY.height(x, z)
      let flat = true
      for (let dx = -600; dx <= 600 && flat; dx += 50) {
        for (let dz = -600; dz <= 600 && flat; dz += 50) {
          const px = x + dx
          const pz = z + dz
          flat =
            QUERY.height(px, pz) === level &&
            QUERY.walkable(px, pz) &&
            !QUERY.isWater(px, pz) &&
            !QUERY.hasMine(px, pz)
        }
      }
      if (!flat) continue
      if (OBJECTS.some((object) => Math.hypot(object.x - x, object.z - z) < 1000)) continue
      return { x, z }
    }
  }
  throw new Error('CAMP has no open flat ground')
}

interface Seen {
  /** The disc's width across the screen, in world units. */
  across: number
  /** The disc's height down the screen, in world units. */
  down: number
  /** Inside the disc: how far the drawn pixels are from 0.749 of the bare ground
   * plus 0.251 of the disc's own grey, on average per channel. */
  off: number
  /** How many pixels inside the disc that was measured over. */
  inside: number
}

type Shadow = { of: string; x: number; y: number; z: number; side: number }

const shadows = (page: Page): Promise<Shadow[]> => page.evaluate(() => window.pow!.debug!.shadows())

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    window.pow!.battle!.pause(wanted)
  }, wanted)

/**
 * The frozen frame from 300 above the spot, looking straight down at it, with
 * the shadows and without, along the row and the column through its middle.
 */
const measure = (page: Page, spot: Shadow, grey: number[]): Promise<Seen> =>
  page.evaluate(
    ({ spot, grey, alpha }) => {
      const { debug } = window.pow!
      if (!debug) throw new Error('no battle scene is up')
      const at = { x: spot.x, y: spot.y, z: spot.z }
      // A hair off the vertical, so the lens has an up to turn about.
      const eye = { x: at.x, y: at.y + 300, z: at.z + 0.01 }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const pixel = (x: number, y: number, z: number): { x: number; y: number } => {
        const clip = through(projection, through(view, [x, y, z, 1]))
        return { x: ((clip[0] / clip[3] + 1) / 2) * width, y: ((1 - clip[1] / clip[3]) / 2) * height }
      }
      const centre = pixel(at.x, at.y, at.z)
      // World units a pixel, both ways, off two points 50 out.
      const perX = 50 / Math.abs(pixel(at.x + 50, at.y, at.z).x - centre.x)
      const perY = 50 / Math.abs(pixel(at.x, at.y, at.z + 50).y - centre.y)
      const reach = Math.ceil(spot.side / Math.min(perX, perY))
      const cx = Math.round(centre.x)
      const cy = Math.round(centre.y)
      const row: [number, number][] = []
      const column: [number, number][] = []
      for (let d = -reach; d <= reach; d++) {
        row.push([cx + d, cy])
        column.push([cx, cy + d])
      }
      const spots = [...row, ...column]
      debug.paintShadows(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintShadows(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintShadows(true)
      const sum = (one: number[]): number => one[0] + one[1] + one[2]
      const darkened = spots.map((_, i) => sum(bare[i]) > 60 && sum(lit[i]) < 0.9 * sum(bare[i]))
      const span = (from: number, to: number): number => {
        let first = -1
        let last = -1
        for (let i = from; i < to; i++) {
          if (!darkened[i]) continue
          if (first < 0) first = i
          last = i
        }
        return first < 0 ? 0 : last - first + 1
      }
      let off = 0
      let inside = 0
      for (let i = 0; i < spots.length; i++) {
        // The middle half of each line: well inside the rim the filter softens.
        const along = i < row.length ? i : i - row.length
        if (Math.abs(along - reach) > reach / 4) continue
        for (let c = 0; c < 3; c++) off += Math.abs(lit[i][c] - ((1 - alpha) * bare[i][c] + alpha * grey[c]))
        inside++
      }
      return {
        across: span(0, row.length) * perX,
        down: span(row.length, spots.length) * perY,
        off: inside === 0 ? Infinity : off / (inside * 3),
        inside
      }
    },
    { spot, grey, alpha: SHADOW_ALPHA }
  )

/** The disc's own grey, off the middle of the image. */
const GREY = (() => {
  const at = ((SHAD_ORG.height / 2) * SHAD_ORG.width + SHAD_ORG.width / 2) * 4
  return [SHAD_ORG.rgba[at], SHAD_ORG.rgba[at + 1], SHAD_ORG.rgba[at + 2]]
})()

/** The disc's drawn width for a square of this side: the image's own share of it. */
const discOf = (side: number): number => (side * MIDDLE_ROW) / SHAD_ORG.width

test('Shad_org is a 64×64 filled disc of one near-black grey', () => {
  // measured: library/shadow.md § The texture (its script, shadow.py) — entry 15
  // of EXPLTIMS.MAD, 64×64, 3117 texels of the CLUT word 0x0842 (2/31 grey) and
  // the rest transparent.
  expect({ width: SHAD_ORG.width, height: SHAD_ORG.height }).toEqual({ width: 64, height: 64 })
  let opaque = 0
  for (let i = 0; i < SHAD_ORG.width * SHAD_ORG.height; i++) {
    if (SHAD_ORG.rgba[i * 4 + 3] === 0) continue
    opaque++
    expect([SHAD_ORG.rgba[i * 4], SHAD_ORG.rgba[i * 4 + 1], SHAD_ORG.rgba[i * 4 + 2]]).toEqual(GREY)
  }
  expect(opaque).toBe(3117)
  expect(Math.max(...GREY)).toBeLessThan(20)
  // The opaque texels span 1..63 of the 64.
  expect(MIDDLE_ROW).toBeGreaterThanOrEqual(62)
})

test('a pig on flat ground has a disc 98 across under it, and so does a laid mine one 72', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const place = flatPlace()
  await openBattle(page)
  await beginTurn(page)
  await warp(page, place.x, place.z, 0)

  // The pig's own: the nearest pig's shadow to where it was put (world z is
  // the game's −z, docs/facts/space-and-scale.md).
  const pigSpot = async (): Promise<Shadow | null> => {
    const near = (await shadows(page)).filter(
      (one) => one.of.startsWith('pig:') && Math.hypot(one.x - place.x, one.z + place.z) < 5
    )
    return near.length === 1 ? near[0] : null
  }
  await expect.poll(pigSpot, { message: 'a shadow under the pig where it was put' }).not.toBeNull()

  await pause(page, true)
  let pig: Seen
  let pigSide: number
  try {
    const spot = await pigSpot()
    if (!spot) throw new Error('the pig’s shadow went')
    pigSide = spot.side
    await page.evaluate(() => window.pow!.debug!.paintActing(false))
    pig = await measure(page, spot, GREY)
    await page.evaluate(() => window.pow!.debug!.paintActing(true))
  } finally {
    await pause(page, false)
  }
  // exe: library/shadow.md § The size — a pig's size 147, r = 49 on the ground.
  expect(pigSide).toBe(98)
  // The drawn disc: the image's share of the square, give or take a pixel's
  // worth of world and the filtered rim.
  for (const width of [pig.across, pig.down]) expect(Math.abs(width - discOf(98))).toBeLessThan(4)
  // exe: § What the library does with it — 0.749 of the ground, 0.251 of the
  // grey: uniformly dark, the ground showing through.
  expect(pig.inside).toBeGreaterThan(20)
  expect(pig.off).toBeLessThan(6)

  // A LAID mine, put down from the same place: the mine's own disc.
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), MINE)
  ).toBe(true)
  await expect.poll(() => holding(page)).toBe(MINE)
  await page.waitForTimeout(800) // the getting-it-out clip, as e2e/002/laid-mine-model.spec.ts waits
  await page.evaluate(() => {
    const c = (
      window as unknown as { pow: { controller: { press(a: string): void; release(a: string): void } } }
    ).pow.controller
    c.press('fire')
    c.release('fire')
  })
  await expect
    .poll(async () => (await shadows(page)).filter((one) => one.of.startsWith('laid:')).length, {
      timeout: 10_000,
      message: 'the mine to go down and lay its shadow'
    })
    .toBe(1)
  // The layer stands clear once the lay clip lets go of it, so its own disc is
  // nowhere near the mine's.
  await expect
    .poll(() => page.evaluate(() => window.pow!.debug!.pose().clip), {
      timeout: 10_000,
      message: 'the lay clip to finish'
    })
    .not.toBe(LAY_CLIP)
  await warp(page, place.x + 500, place.z, 0)
  await expect
    .poll(async () => (await shadows(page)).some((one) => one.of.startsWith('pig:') && Math.abs(one.x - place.x - 500) < 5), {
      message: 'the pig’s shadow to follow it clear'
    })
    .toBe(true)

  await pause(page, true)
  let mine: Seen
  let mineSide: number
  try {
    const spot = (await shadows(page)).find((one) => one.of.startsWith('laid:'))
    if (!spot) throw new Error('the mine’s shadow went')
    mineSide = spot.side
    await page.evaluate(() => window.pow!.debug!.paintLaid(false))
    mine = await measure(page, spot, GREY)
    await page.evaluate(() => window.pow!.debug!.paintLaid(true))
  } finally {
    await pause(page, false)
  }
  // exe: library/shadow.md § The size — a laid mine's size 110 (a box of 64,
  // weapons/fire/collider-by-kind.md), r = 36 on the ground.
  expect(mineSide).toBe(72)
  for (const width of [mine.across, mine.down]) expect(Math.abs(width - discOf(72))).toBeLessThan(4)
  expect(mine.off).toBeLessThan(6)
  expect(app.errors()).toEqual([])
})
