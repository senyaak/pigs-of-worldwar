// PHASE 002 — A WALK LEAVES HOOFPRINTS, AND THEY ARE ON THE CANVAS.
//
// exe: effects/hoof-print.md (disasm repo) — every step of a hoof on land lays a
// square of art 80 across on the ground at the hoof: a dark-brown pair of marks,
// one of nine images turned and mirrored to lie along the way the pig faces, half
// see-through (0x80 of 255) until the last 1.28 of its ten seconds. Which image,
// which way round and when are pinned in unit/hoofprint.spec.ts and
// unit/groundMarks.spec.ts; here is what they come to on the screen.
//
// A PAINT CHECK (docs/testing.md: a debug read is not a paint check): the battle
// is frozen, a print is looked at from straight above, and the same frame is drawn
// with the prints and without them. The pigs and the shadows are off the picture
// for both, so nothing stands over the ground. Where the two differ is the print:
// its colour, its strength, its size and the way it lies are read off those pixels.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, press, release, warp } from '../controller'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { parsePtg } from '../../src/lib/formats/ptg'
import { TerrainQuery, WORLD_LIMIT } from '../../src/lib/game/terrain'
import { buildWaterMask } from '../../src/lib/game/watermask'

const camp = (kind: 'PMG' | 'PTG' | 'POG'): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', `CAMP.${kind}`))
const BLOCKS = parsePmg(camp('PMG'))
/** The ground as the battle has it, its water by the art: a tile of the type may be dry. */
const QUERY = new TerrainQuery(BLOCKS, buildWaterMask(BLOCKS, parsePtg(camp('PTG'))))
const OBJECTS = parsePog(camp('POG'))

type Rgb = [number, number, number]

interface Print {
  id: number
  image: string
  x: number
  y: number
  z: number
  side: number
  opacity: number
}

/** One read of the ground: where, world units off the print's centre, and its
 * colour with the prints drawn and without. */
interface Read {
  dx: number
  dz: number
  lit: Rgb
  bare: Rgb
}

/** …and what the two say was laid there: how strong the brown is, 0..1, and how
 * far the colour is from brown laid over the ground at that strength. */
interface Laid {
  dx: number
  dz: number
  strength: number
  off: number
}

/** The print's colour: the CLUT word is (7,4,0) of 31 in every one of the nine
 * images (`[measured]` effects/hoof-print.md § What the image is), eight bits a
 * channel. */
const BROWN: Rgb = [(7 * 255) / 31, (4 * 255) / 31, 0]

/** exe: 0x44B333 — the alpha byte it lies at. */
const HALF = 0x80 / 255

/** Dry open ground a pig prints: no wall, no water, no mine. */
const open = (x: number, z: number): boolean =>
  QUERY.walkable(x, z) && !QUERY.isWater(x, z) && !QUERY.hasMine(x, z)

/** Whether no object's middle is within `far` of here. */
const bare = (x: number, z: number, far: number): boolean =>
  !OBJECTS.some((object) => Math.hypot(object.x - x, object.z - z) < far)

/** How far a walk is clear: more than a pig runs in a second and a half (`WALK_SPEED`),
 * and it is let go two prints on, inside a second. */
const WAY = 2000

/** Where a walk that way starts: level open ground 400 each way round, which its first
 * prints lie on, and the way ahead open and clear. A pig that meets a thing slides along
 * it, its prints one upon another, and in the water it leaves none. */
function walkFrom(heading: number): { x: number; z: number } {
  for (let x = -12000; x < 12000; x += 256) {
    for (let z = -12000; z < 12000; z += 256) {
      const level = QUERY.height(x, z)
      let fit = bare(x, z, 1000)
      for (let dx = -400; dx <= 400 && fit; dx += 50) {
        for (let dz = -400; dz <= 400 && fit; dz += 50) {
          fit = QUERY.height(x + dx, z + dz) === level && open(x + dx, z + dz)
        }
      }
      for (let d = 0; d <= WAY && fit; d += 50) {
        const [px, pz] = [x + d * Math.sin(heading), z + d * Math.cos(heading)]
        fit = Math.max(Math.abs(px), Math.abs(pz)) < WORLD_LIMIT && open(px, pz) && bare(px, pz, 700)
      }
      if (fit) return { x, z }
    }
  }
  throw new Error(`CAMP has no open walk at ${heading}`)
}

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

const prints = (page: Page): Promise<Print[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.groundMarks()
  })

/** The frozen frame from 300 above the print, every 2 units of its square. */
const look = (page: Page, print: Print): Promise<Read[]> =>
  page.evaluate((print) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const { debug } = pow
    const at = { x: print.x, y: print.y, z: print.z }
    // A hair off the vertical, so the lens has an up to turn about.
    const eye = { x: at.x, y: at.y + 300, z: at.z + 0.01 }
    const { view, projection, width, height } = debug.lensFrom(eye, at)
    const through = (m: number[], v: number[]): number[] =>
      [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
    const pixel = (dx: number, dz: number): [number, number] => {
      const clip = through(projection, through(view, [at.x + dx, at.y, at.z + dz, 1]))
      return [
        Math.floor(((clip[0] / clip[3] + 1) / 2) * width),
        Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
      ]
    }
    const reach = print.side / 2 + 6
    const off: [number, number][] = []
    for (let dx = -reach; dx <= reach; dx += 2) for (let dz = -reach; dz <= reach; dz += 2) off.push([dx, dz])
    const spots = off.map(([dx, dz]) => pixel(dx, dz))
    debug.paintPigs(false)
    debug.paintShadows(false)
    debug.paintGroundMarks(true)
    const lit = debug.pixelsFrom(eye, at, spots)
    debug.paintGroundMarks(false)
    const bare = debug.pixelsFrom(eye, at, spots)
    debug.paintGroundMarks(true)
    debug.paintShadows(true)
    debug.paintPigs(true)
    return off.map(([dx, dz], i) => ({ dx, dz, lit: lit[i], bare: bare[i] }))
  }, print)

/** What lies at each read: the strength that fits the three channels best. */
const laidOn = (reads: Read[]): Laid[] =>
  reads.map(({ dx, dz, lit, bare }) => {
    const reach = bare.map((c, k) => c - BROWN[k])
    const strength =
      reach.reduce((s, r, k) => s + r * (bare[k] - lit[k]), 0) / Math.max(1, reach.reduce((s, r) => s + r * r, 0))
    const off = Math.max(...lit.map((c, k) => Math.abs(c - (bare[k] - reach[k] * strength))))
    return { dx, dz, strength, off }
  })

/** The long axis of a patch of pixels off its own middle, as an angle in world
 * x, z, and how far the patch reaches along it and across it. */
function shape(patch: Laid[]): { axis: number; long: number; wide: number } {
  const mx = patch.reduce((s, one) => s + one.dx, 0) / patch.length
  const mz = patch.reduce((s, one) => s + one.dz, 0) / patch.length
  let [xx, zz, xz] = [0, 0, 0]
  for (const { dx, dz } of patch) {
    xx += (dx - mx) ** 2
    zz += (dz - mz) ** 2
    xz += (dx - mx) * (dz - mz)
  }
  const axis = Math.atan2(2 * xz, xx - zz) / 2
  const along = patch.map(({ dx, dz }) => dx * Math.cos(axis) + dz * Math.sin(axis))
  const across = patch.map(({ dx, dz }) => dz * Math.cos(axis) - dx * Math.sin(axis))
  const span = (of: number[]): number => Math.max(...of) - Math.min(...of)
  return { axis, long: span(along), wide: span(across) }
}

/** How far a line lies from another, degrees, 0..90: a line has no front. */
const apart = (a: number, b: number): number => {
  const turn = (((a - b) * 180) / Math.PI + 720) % 180
  return Math.min(turn, 180 - turn)
}

/** The four ways the pig walks, degrees, one into each quarter of the compass, so
 * each of the image's mirrors is on the canvas; and how far off the x axis the
 * marks of the image it takes lie, `[measured]` effects/hoof-print.md's table (the
 * marks lag the facing by up to 18 degrees, and the exe draws them so). */
const WALKS = [
  { degrees: 30, image: 'pcfx007', axis: 47 },
  { degrees: 120, image: 'pcfx010', axis: 22 },
  { degrees: 215, image: 'pcfx008', axis: 39 },
  { degrees: 340, image: 'pcfx006', axis: 52 }
]

/** Wait in the page until this print is well into its fade, and freeze there:
 * the fade is 1.28 s of the ten, which a poll from the test could miss. */
const freezeInFade = (page: Page, id: Print['id']): Promise<number> =>
  page.evaluate(
    (id) =>
      new Promise<number>((resolve, reject) => {
        const sample = (): void => {
          const { pow } = window
          if (!pow || !pow.debug || !pow.battle) return reject(new Error('the battle scene went'))
          const print = pow.debug.groundMarks().find((one) => one.id === id)
          if (!print) return reject(new Error('the print went without fading'))
          if (print.opacity > 0.3) {
            requestAnimationFrame(sample)
            return
          }
          pow.battle.pause(true)
          resolve(print.opacity)
        }
        sample()
      }),
    id
  )

test('a walk leaves half-strength brown prints along the pig\'s facing, and they go after ten seconds', async ({ app }) => {
  test.setTimeout(150_000)
  const { page } = app
  await openBattle(page)
  await beginTurn(page)

  let last: Print | null = null
  for (const { degrees, image, axis } of WALKS) {
    const heading = (degrees * Math.PI) / 180
    const place = walkFrom(heading)
    await warp(page, place.x, place.z, heading)
    const before = new Set((await prints(page)).map((one) => one.id))
    /** The walk's own prints that no other lies within a square of. */
    const alone = async (): Promise<Print[]> => {
      const all = await prints(page)
      return all.filter(
        (one) =>
          !before.has(one.id) && !all.some((two) => two.id !== one.id && Math.hypot(one.x - two.x, one.z - two.z) < 2 * one.side)
      )
    }
    await press(page, 'walkForward')
    await expect.poll(async () => (await alone()).length, { message: `a walk at ${degrees} leaves prints` }).toBeGreaterThanOrEqual(2)
    await release(page, 'walkForward')
    await pause(page, true)
    const [print] = await alone()
    const laid = laidOn(await look(page, print))
    // Half the print's own strength is the marks' edge, the filter's softening
    // split down the middle.
    const marks = laid.filter((one) => one.strength >= HALF / 2)
    expect(print.image, `the image for ${degrees}`).toBe(image)
    expect(marks.length, 'the marks are not on the canvas').toBeGreaterThan(100)
    // Brown laid over the ground, and nowhere stronger than half.
    expect(Math.max(...marks.map((one) => one.off)), 'the marks are not that brown').toBeLessThan(8)
    expect(Math.abs(Math.max(...laid.map((one) => one.strength)) - HALF), 'the marks are not half see-through').toBeLessThan(0.03)
    // They lie as the image's do, in the quarter the pig faces. World z is the
    // game's -z (docs/facts/space-and-scale.md).
    const lie = shape(marks)
    const [east, north] = [Math.sin(heading), -Math.cos(heading)]
    const drawn = (axis * Math.PI) / 180
    const expected = Math.atan2(Math.sign(north) * Math.sin(drawn), Math.sign(east) * Math.cos(drawn))
    expect(apart(lie.axis, expected), `a walk at ${degrees}: the marks lie across the pig's way`).toBeLessThan(5)
    // 65 to 86 long and 26 to 36 across by the texels' middles
    // (effects/hoof-print.md), and up to a texel of 5 more by their edges.
    expect(lie.long).toBeGreaterThan(62)
    expect(lie.long).toBeLessThan(94)
    expect(lie.wide).toBeGreaterThan(23)
    expect(lie.wide).toBeLessThan(42)
    last = print
    await pause(page, false)
  }
  if (last === null) throw new Error('no walk was taken')
  const { id } = last
  // A picture for a reader and read by nothing: from beside where the walk began,
  // the trail ahead.
  const way = (WALKS[WALKS.length - 1].degrees * Math.PI) / 180
  const place = walkFrom(way)
  await warp(page, place.x + 200 * Math.cos(way), place.z - 200 * Math.sin(way), way)
  await page.screenshot({ path: 'test-results/hoofprints.png' })

  // exe: 0x44B440..0x44B448 — over its last 1.28 s it fades to nothing, and at ten
  // it is gone, from the list and from the picture.
  const left = await freezeInFade(page, id)
  const faded = laidOn(await look(page, last))
  expect(Math.abs(Math.max(...faded.map((one) => one.strength)) - left), 'the fade is not on the canvas').toBeLessThan(0.05)
  await pause(page, false)
  await expect.poll(async () => (await prints(page)).some((one) => one.id === id), { message: 'the print to go' }).toBe(false)
  await pause(page, true)
  for (const { lit, bare } of await look(page, last)) expect(lit, 'the print has left the list and not the canvas').toEqual(bare)
  await pause(page, false)
  expect(app.errors()).toEqual([])
})
