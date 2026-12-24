// PHASE 002 — THE MARK OVER A PROJECTILE GOING DOWN IN WATER, on the canvas
// (#790): a grenade's figure and a MINE SHELL mine's "!", from the splash to
// where the water's own layer covers them.
//
// exe: `weapons/mine-shell-child-doused.md` § What hides it. The mark is drawn
// after everything else and tested against the depth buffer at its anchor's own
// depth; over open water there is no ground (dll 0x10003892), and what writes
// depth there is the water grid, 256 under the map's lowest vertex (dll
// 0x1000B39B). So it shows, white and untinted, until its anchor is under the
// grid. The steps it takes are unit/dousedMark.spec.ts's; what is seen is here.
//
// Each picture is a paint check (docs/testing.md): the held frame drawn with the
// marks and without, and what changed is the mark.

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
import { MINE_LAYER } from '../../src/lib/game/grenade'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { GRID_DIP, lowestElevation } from '../../src/lib/game/waterGrid'
import { SINK_STEP } from '../../src/lib/game/waterSink'
import { WATER_KIND, textureKind } from '../../src/lib/game/watermask'

const GRENADE = 19

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))
const BLOCKS = parsePmg(mapFile('CAMP.PMG'))
const TEXTURES = parsePtg(mapFile('CAMP.PTG'))
const QUERY = new TerrainQuery(BLOCKS)
/** Where the grid lies, world height: `GRID_DIP` under the lowest vertex. */
const GRID = lowestElevation(BLOCKS) - GRID_DIP

/** Tile side, and how many tiles of open water are wanted every way round. */
const TILE = 512
const CLEAR = 2

/** The middle of a tile of CAMP's pond with open water two tiles every way, so
 * that no bank stands between the eye and the mark. */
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

interface Seen {
  /** What is over it, and the anchor's world height; null for no mark. */
  text: string | null
  y: number
  /** The projectile's own height, world space; null once it is out of the
   * battle. */
  lob: number | null
  /** Pixels the mark changed round its anchor. */
  changed: number
  /** The least of the three channels of the whitest of them. */
  white: number
  /** Pixels of it the splash made darker, and how far it is from the eye. */
  hidden: number
  away: number
}

/** The eye over a point of the pond, off to the side of it, world space. */
const eyeOver = (at: Spot): Spot => ({ x: at.x + 220, y: 760, z: at.z + 220 })

const look = (page: Page, at: { x: number; z: number }): Promise<Seen> =>
  page.evaluate(
    ({ at, high }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const [shot] = debug.grenades()
      const lob = shot === undefined ? null : -shot.y
      const [mark] = debug.marks()
      if (mark === undefined) return { text: null, y: 0, lob, changed: 0, white: 0, hidden: 0, away: 0 }
      const eye = { x: at.x + 220, y: high, z: -at.z + 220 }
      const { view, projection, width, height } = debug.lensFrom(eye, mark)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const clip = through(projection, through(view, [mark.x, mark.y, mark.z, 1]))
      const cx = ((clip[0] / clip[3] + 1) / 2) * width
      const cy = ((1 - clip[1] / clip[3]) / 2) * height
      const k = height / 480
      const spots: [number, number][] = []
      for (let y = Math.floor(cy - 10 * k); y <= cy + 18 * k; y++) {
        for (let x = Math.floor(cx - 2 * k); x <= cx + 10 * k; x++) spots.push([x, y])
      }
      debug.paintMarks(true)
      const splashed = debug.pixelsFrom(eye, mark, spots)
      // The splash's light can take the water behind the mark to white, and a white
      // mark then changes nothing: the mark is read without it.
      debug.paintEffects(false)
      const lit = debug.pixelsFrom(eye, mark, spots)
      debug.paintMarks(false)
      const bare = debug.pixelsFrom(eye, mark, spots)
      debug.paintMarks(true)
      debug.paintEffects(true)
      let changed = 0
      let white = 0
      let hidden = 0
      lit.forEach((pixel, i) => {
        const gap = Math.abs(pixel[0] - bare[i][0]) + Math.abs(pixel[1] - bare[i][1]) + Math.abs(pixel[2] - bare[i][2])
        if (gap <= 30) return
        changed++
        white = Math.max(white, Math.min(pixel[0], pixel[1], pixel[2]))
        if (pixel.some((channel, k) => splashed[i][k] < channel - 1)) hidden++
      })
      return { text: mark.text, y: mark.y, lob, changed, white, hidden, away: clip[3] }
    },
    { at, high: eyeOver({ x: 0, y: 0, z: 0 }).y }
  )

const letFall = (page: Page, skill: number, at: { x: number; z: number }, up: number): Promise<number | null> =>
  page.evaluate(
    ({ skill, at, up }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return pow.debug.letFall(skill, at.x, at.z, up)
    },
    { skill, at, up }
  )

/** How far off the grid an anchor may lie and its mark be cut, part shown and
 * part covered: the quad stands at one depth and the grid slants under it. */
const CUT = 64

for (const [what, skill, up, reads] of [
  // Down in its 27th frame, 10·n(n−1)/2 from 3,400: its "!" is up from the 26th
  // (`weapons/mine-shell-child-doused.md`).
  ['a MINE SHELL mine under its "!"', MINE_LAYER, 3400, /^!$/],
  // Down in its 21st: 150 frames of fuse less some.
  ['a grenade under its figure', GRENADE, 2000, /^[67]$/]
] as const) {
  test(`R1, R5, R6 (#790): ${what} goes down in CAMP's pond, white until the water's layer covers it`, async ({ app }) => {
    test.setTimeout(90_000)
    const { page } = app
    const at = pond()
    // Up is −y in the game's space.
    const water = -QUERY.surface(at.x, at.z)
    await openBattle(page)
    await beginTurn(page)
    await holdClock(page)
    expect(await letFall(page, skill, at, up)).not.toBeNull()
    // In the splash's own picture the douse's step has taken it 32 down from the
    // surface already (exe: 0x435FC5). A tick before it may be as deep and still
    // flying: the ground is asked at the frame's end.
    await advanceUntil(page, 'it is under the water', async () => {
      const { lob } = await look(page, at)
      if (lob === null) throw new Error('it was gone before it went under')
      return lob === water - SINK_STEP
    })
    const first = await look(page, at)
    expect(first.text).toMatch(reads)
    const steps: Seen[] = []
    const shots = new Set<string>()
    const shoot = async (name: string, seen: Seen): Promise<void> => {
      if (shots.has(name)) return
      shots.add(name)
      const mark = { x: at.x, y: seen.y, z: -at.z }
      await picture(page, eyeOver(mark), mark, `${name}.png`)
    }
    for (let seen = first; seen.lob !== null; seen = await look(page, at)) {
      steps.push(seen)
      if (seen.text !== null) {
        expect(seen.text, 'never another reading').toBe(first.text)
        if (steps.length === 1) await shoot('1-splashed', seen)
        if (seen.y < water && seen.y > GRID + CUT) await shoot('2-under-the-surface', seen)
        if (seen.y < GRID - CUT) await shoot('3-under-the-grid', seen)
      }
      await advance(page, FRAME_MS)
    }
    expect([...shots]).toEqual(['1-splashed', '2-under-the-surface', '3-under-the-grid'])
    test.info().annotations.push({
      type: 'steps',
      description: steps.map((one) => `${one.text ?? '-'}@${Math.round(one.y - GRID)}:${one.changed}/${one.white}`).join(' ')
    })
    const marked = steps.filter((one) => one.text !== null)
    // exe: 0x435FF0 — 24 frames with it, each 32 lower, and the 25th without.
    const frames = (of: Seen[]): number => new Set(of.map((one) => one.lob)).size
    expect(frames(marked), 'frames with the mark').toBe(24)
    expect(frames(steps), 'frames it sinks for').toBe(25)
    expect(steps[steps.length - 1].text).toBeNull()
    for (const one of marked) {
      const where = `${Math.round(one.y - GRID)} over the grid`
      if (one.y > GRID + CUT) {
        expect(one.changed, where).toBeGreaterThan(20)
        // exe: 0x45E2B0..0x45E2C2 — 0xFF in all three, under the surface as over
        // it: neither the water nor the sink tints it.
        expect(one.white, where).toBeGreaterThanOrEqual(240)
        // exe: weapons/fire/mark-over-projectile.md § What is drawn after it — the
        // squares nearer than 808 come after the mark and add to it, so the splash
        // in front of one that near hides nothing of it. One further off cuts it.
        if (one.away < 808) expect(one.hidden, where).toBe(0)
      } else if (one.y < GRID - CUT) expect(one.changed, where).toBe(0)
    }
    expect(marked.some((one) => one.y < water && one.y > GRID + CUT), 'seen under the surface').toBe(true)
    expect(marked.some((one) => one.away < 808 && one.changed > 20), 'seen from near by').toBe(true)
    expect(app.errors()).toEqual([])
  })
}
