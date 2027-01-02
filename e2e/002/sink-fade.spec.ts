// PHASE 002 — A GRENADE GOING DOWN IN WATER FADES, on the canvas (#1119), while
// another one still in the air over it stays as solid as it was.
//
// exe: `weapons/fire/water-douse.md` § Step by step and `frontend/overlay-draw.md`
// § The alpha is eased — a doused projectile's model goes from solid toward five
// times the sink's count, a sixth of the way a frame (0x45E1DD..0x45E1F7, dll
// 0x1000D571..0x1000D597): 232 of 255 on the douse's own frame, 114 on the tenth.
// The steps themselves are unit/sinkFade.spec.ts's; what is seen is here.
//
// Each picture is a paint check (docs/testing.md): the held frame drawn with the
// lobs and without, from straight over the grenade at one distance every time.
// What the grenade changes of its pixels is its alpha times what a solid one
// would over the water of that same frame: the water behind it is another as it
// goes down, so the solid one's own pixels, taken in the air, are held to each
// frame's water and not to the air's.

import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { beginTurn } from '../controller'
import { FRAME_MS, advance, advanceUntil, holdClock } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePtg } from '../../src/lib/formats/ptg'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { GRID_DIP, lowestElevation } from '../../src/lib/game/waterGrid'
import { SINK_STEP } from '../../src/lib/game/waterSink'
import { WATER_KIND, textureKind } from '../../src/lib/game/watermask'
import { SINK_ROW } from '../../unit/sinkRow'

const GRENADE = 19

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))
const BLOCKS = parsePmg(mapFile('CAMP.PMG'))
const TEXTURES = parsePtg(mapFile('CAMP.PTG'))
/** Where the water grid lies, world height: it hides what is under it. */
const GRID = lowestElevation(BLOCKS) - GRID_DIP
/** Half the grenade, drawn at half size (`WE_GRE2`,
 * weapons/fire/grenade-centre.md), and room for the grid's slant. */
const CLEAR_OF_GRID = 64

/** Tile side, and how many tiles of open water are wanted every way round. */
const TILE = 512
const CLEAR = 2

/** The middle of a tile of CAMP's pond with open water two tiles every way. */
const pond = (): { x: number; z: number } => {
  const open = new Set<string>()
  for (const block of BLOCKS) {
    block.tiles.forEach((tile, i) => {
      if (textureKind(TEXTURES[tile.texture].palette) !== WATER_KIND) return
      open.add(`${block.x + (i % 4) * TILE},${block.z + Math.floor(i / 4) * TILE}`)
    })
  }
  for (const key of open) {
    const [x, z] = key.split(',').map(Number)
    let clear = true
    for (let i = -CLEAR; i <= CLEAR; i++) {
      for (let j = -CLEAR; j <= CLEAR; j++) clear &&= open.has(`${x + i * TILE},${z + j * TILE}`)
    }
    if (clear) return { x: x + TILE / 2, z: z + TILE / 2 }
  }
  throw new Error('CAMP has no open water of five tiles by five')
}

interface Spot {
  x: number
  y: number
  z: number
}

/** A lob's mesh as it stands, and the pixels round its centre, all of them on
 * the grenade: with it drawn, and the same ones without. */
interface Seen {
  at: Spot
  lit: number[][]
  bare: number[][]
}

/** The mean change from `bare` to `drawn` a pixel, three channels together. */
const worth = (drawn: number[][], bare: number[][]): number =>
  drawn.reduce((sum, pixel, i) => sum + pixel.reduce((gaps, channel, c) => gaps + Math.abs(channel - bare[i][c]), 0), 0) /
  drawn.length

/** How solid a lob is drawn, 0..1, by what the same one solid would change. */
const solidity = (now: Seen, solid: Seen): number => worth(now.lit, now.bare) / worth(solid.lit, now.bare)

/** Nearly straight over a grenade, world space. */
const over = (at: Spot): Spot => ({ x: at.x + 40, y: at.y + 300, z: at.z + 40 })

const letFall = (page: Page, at: { x: number; z: number }, up: number): Promise<number | null> =>
  page.evaluate(
    ({ skill, at, up }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return pow.debug.letFall(skill, at.x, at.z, up)
    },
    { skill: GRENADE, at, up }
  )

/** Every lob drawn, the lowest first. */
const look = (page: Page): Promise<Seen[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const { debug } = pow
    const through = (m: number[], v: number[]): number[] =>
      [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
    // The splash, the smoke and the figure stand over it.
    debug.paintEffects(false)
    debug.paintTrails(false)
    debug.paintMarks(false)
    const seen = debug
      .lobMeshes()
      .map(({ x, y, z }) => {
        const at = { x, y, z }
        const eye = { x: x + 40, y: y + 300, z: z + 40 }
        const { view, projection, width, height } = debug.lensFrom(eye, at)
        const clip = through(projection, through(view, [x, y, z, 1]))
        const cx = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
        const cy = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
        const spots: [number, number][] = []
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) spots.push([cx + dx * 2, cy + dy * 2])
        debug.paintLobs(true)
        const lit = debug.pixelsFrom(eye, at, spots)
        debug.paintLobs(false)
        const bare = debug.pixelsFrom(eye, at, spots)
        debug.paintLobs(true)
        return { at, lit, bare }
      })
      .sort((a, b) => a.at.y - b.at.y)
    debug.paintMarks(true)
    debug.paintTrails(true)
    debug.paintEffects(true)
    return seen
  })

/** How far the first lob let fall has come down by the rules, in the game's own
 * space: y grows downward. */
const depth = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.grenades()[0].y
  })

const sinking = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.sounds().includes('FT_WATER')
  })

test('R1 (#1119): a grenade sinking in CAMP’s pond fades out as it goes down, and one in the air over it does not', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const at = pond()
  await openBattle(page)
  await beginTurn(page)
  await holdClock(page)
  expect(await sinking(page), 'nothing has gone in yet').toBe(false)
  // The first is in the water in its 21st frame, 10·n(n−1)/2 from 2,000, and the
  // second, a tile over, still has thousands to fall then.
  expect(await letFall(page, at, 2000)).not.toBeNull()
  expect(await letFall(page, { x: at.x + TILE, z: at.z }, 7000)).not.toBeNull()
  const surface = new TerrainQuery(BLOCKS).surface(at.x, at.z)
  await advanceUntil(page, 'the first near the water', async () => (await depth(page)) > surface - 500)
  const [solid, above] = await look(page)
  expect(worth(solid.lit, solid.bare), 'the grenade is on the canvas').toBeGreaterThan(30)
  expect(worth(above.lit, above.bare), 'and so is the other').toBeGreaterThan(30)
  await picture(page, over(solid.at), solid.at, '1-in-the-air.png')

  await advanceUntil(page, 'the splash', () => sinking(page))
  // Which frame of the sink each was, the splash's own the first: it is 32 down
  // then already, and 32 more on each after it (exe: 0x435FC5).
  const shares: { step: number; share: number }[] = []
  let other = 0
  for (;;) {
    const drawn = await look(page)
    const [low] = drawn
    if (low.at.y < GRID + CLEAR_OF_GRID) break
    if (shares.length === 0) {
      other = solidity(drawn[1], above)
      await picture(page, over(low.at), low.at, '2-at-the-splash.png')
    }
    const step = ((await depth(page)) - surface) / SINK_STEP
    if (shares.every((one) => one.step !== step)) shares.push({ step, share: solidity(low, solid) })
    if (shares.length === 7) await picture(page, over(low.at), low.at, '3-going-down.png')
    await advance(page, FRAME_MS)
  }
  console.log(`shares ${shares.map(({ step, share }) => `${step}:${share.toFixed(3)}`).join(' ')}; the other ${other.toFixed(3)}`)
  expect(shares.length, 'frames seen before the grid').toBeGreaterThan(5)
  for (const { step, share } of shares) {
    const alpha = SINK_ROW[step - 1]
    // exe: 0x45E1DD..0x45E1F7, dll 0x1000D571..0x1000D597 — 232 of 255 at the
    // splash, and on down the row.
    expect(share, `frame ${step} of the sink`).toBeGreaterThan(alpha / 255 - 0.06)
    expect(share, `frame ${step} of the sink`).toBeLessThan(alpha / 255 + 0.06)
  }
  expect(shares[shares.length - 1].share, 'fainter at the end than at the splash').toBeLessThan(shares[0].share - 0.2)
  // exe: 0x45E1D2 — one the water has not touched is whole, though the two wear
  // one model.
  expect(other, 'the one in the air').toBeGreaterThan(0.8)
  expect(app.errors()).toEqual([])
})
