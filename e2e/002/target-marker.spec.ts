// PHASE 002 (app) — THE TARGET MARKER IS ON THE CANVAS (#522).
//
// 34 HOMING MISSILE's placing press leaves effect 5 at the target (exe:
// weapons/targeting.md, 0x493A4F): five rings of forty dim puffs on one circle
// of radius 200 about the point, each ring hopping straight up and back on its
// own beat, ADDED to the picture and fading for four seconds (exe:
// effects/marker.md; flags 0x5A at 0x489D9D). The numbers are pinned in
// unit/targetMarker.spec.ts; a debug read says what the view thinks and the
// canvas says what was laid down (docs/testing.md), so here the target is put
// down through the controller and the canvas is read.
//
// On the way the skill menu's key is pressed with the view up: it opens nothing
// (exe: weapons/targeting.md § The skill menu cannot open while the view is
// up), so the FIRE press after it still places.
//
// The battle is frozen with the marker up. Frozen, nothing else moves, and the
// same look drawn with the marker and without it differs by the marker and by
// nothing else. Added, the marker can only brighten what is behind it. Then the
// four seconds run out and the picture is the bare one again.
//
// What each puff adds is `ptp1`, its texel times the ring's tint (#944; exe:
// effects/marker.md, 0x486D1A, 0x489D9D; effects/particle-sprite.md § What it
// adds to the screen). So the same two drawings are held to the sprite itself,
// read out of the installation: over the marker's upper rim, pixel by pixel, the
// light added is the sum of the texels of the puffs that cover it.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { chooseSkill, hold, holding, tap } from '../controller'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseTim } from '../../src/lib/formats/tim'
import { DetailLevel } from '../../src/lib/game/detailLevel'
import { EXPLTIMS_ARCHIVE } from '../../src/lib/game/explTims'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'

// The largest Display Mode: the rim is read pixel by pixel, and at 640x480
// (0x47F126) there are too few of them.
test.use({ launch: { adaptor: 0, mode: { width: 1024, height: 768 }, detail: DetailLevel.High } })

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]
type Pixel = [number, number]

interface Spot {
  x: number
  y: number
  z: number
}

interface Particle extends Spot {
  age: number
  width: number
  colour: Rgb
}

interface Debug {
  view(): string
  holding(): number | null
  targetMarker(): Particle[]
  paintTargetMarker(live: boolean): void
  paintPigs(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}

interface Pow {
  debug: Debug
  battle: { pause(wanted?: boolean): boolean }
  give(skill: number): boolean
}

const HOMING_MISSILE = 34

/** The puff, out of the player's own installation, as the repo's reader decodes
 * it: entry 1 of the archive (exe: library/notes.md § `expltims.mad`). */
const PTP1 = (() => {
  const data = readFileSync(path.join(GAME_DIR, EXPLTIMS_ARCHIVE))
  const entry = parseArchive(data).entries[1]
  return { name: entry.name, ...parseTim(data.subarray(entry.offset, entry.offset + entry.size)) }
})()

/** exe: effects/marker.md — five rings of forty puffs (0x488539, the count
 * table). */
const PUFFS = 5 * 40
/** exe: effects/marker.md — the circle's radius, 198..200 off the point. */
const RADIUS = 200

/** The looks at the frozen marker, world space (Y up): from each side and from
 * over it, far enough out to take in a ring of puffs 500 across. */
const SIDES: [number, number, number][] = [
  [0, 2500, 1500],
  [1800, 900, 0],
  [-1800, 900, 0],
  [0, 900, 1800],
  [0, 900, -1800]
]

/** The marker is frozen once its puffs are this old: risen off the point, and
 * still near their birth brightness (the fade is (100 − age)/100). */
const FROZEN_AGE = 5
/** How far a pixel must move for the marker to count as on it, summed over the
 * channels. The two draws are otherwise the same to the last bit. */
const MOVED = 15
/** Each ring point's square is read on a grid this many a side, over its
 * middle half, where the soft blob is solid enough to show. */
const GRID = 3
/** Pixels that must move from the best side. */
const SHOWN_FLOOR = 40

/** The rim is read every this many pixels, wherever the puffs should add at least
 * `RIM_LEAST` to every channel, and at least `RIM_FLOOR` channels of it. */
const RIM_STEP = 2
const RIM_LEAST = 12
const RIM_FLOOR = 100
/** A channel may be off by this many of 255: some thirty puffs, each rounded to
 * a byte by the card, come to 5 at worst. A soft blob is off by dozens. */
const RIM_OFF = 8
/** The proving ground's snow is lighter than this in every channel and all that
 * stands on it darker in one; and a sum past `WHITE` may have been cut short. */
const SNOW = 180
const WHITE = 250
/** The pixel and its neighbours two off, which must all be snow. */
const AROUND = [-2, 0, 2].flatMap((dx) => [-2, 0, 2].map((dy): Pixel => [dx, dy]))

/** Watch in the page from now on, and freeze the battle once the marker's puffs
 * have aged `FROZEN_AGE`. `markerOutcome` says how it went. */
const watchForTheMarker = (page: Page): Promise<void> =>
  page.evaluate((frozenAge) => {
    const { debug, battle } = (window as unknown as { pow: Pow }).pow
    const w = window as unknown as { __marker?: Promise<string> }
    w.__marker = new Promise<string>((resolve) => {
      const deadline = performance.now() + 10_000
      const sample = (): void => {
        const puffs = debug.targetMarker()
        if (puffs.length > 0 && puffs[0].age >= frozenAge) {
          battle.pause(true)
          resolve('placed')
        } else if (performance.now() >= deadline) {
          resolve(`no marker in ten seconds: ${puffs.length} puffs up, the view ${debug.view()}`)
        } else {
          requestAnimationFrame(sample)
        }
      }
      requestAnimationFrame(sample)
    })
  }, FROZEN_AGE)

const markerOutcome = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const w = window as unknown as { __marker?: Promise<string> }
    if (!w.__marker) throw new Error('nobody is watching for the marker')
    return w.__marker
  })

/** Where the frozen marker is on the canvas, from one side: a grid over the
 * middle of each distinct puff's square. */
const lookAtTheMarker = (
  page: Page,
  middle: Spot,
  side: [number, number, number]
): Promise<{ eye: Spot; at: Spot; spots: Pixel[] }> =>
  page.evaluate(
    ({ middle, side, grid }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const shown = debug.targetMarker()
      if (shown.length === 0) throw new Error('the frozen marker has gone')
      const at = middle
      const eye = { x: at.x + side[0], y: at.y + side[1], z: at.z + side[2] }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const toPixel = (point: number[]): [number, number] | null => {
        const clip = through(projection, through(view, [...point, 1]))
        if (clip[3] <= 0) return null
        return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
      }
      const spots: Pixel[] = []
      const seen = new Set<string>()
      for (const one of shown) {
        const centre = toPixel([one.x, one.y, one.z])
        const top = toPixel([one.x, one.y + one.width / 2, one.z])
        if (centre === null || top === null) continue
        // Over the middle half of the square: a quarter of its width either way.
        const reach = Math.abs(centre[1] - top[1]) / 2
        for (let row = 0; row < grid; row++) {
          for (let col = 0; col < grid; col++) {
            const x = Math.round(centre[0] + ((col / (grid - 1)) * 2 - 1) * reach)
            const y = Math.round(centre[1] + ((row / (grid - 1)) * 2 - 1) * reach)
            const key = `${x},${y}`
            if (x < 0 || y < 0 || x >= width || y >= height || seen.has(key)) continue
            seen.add(key)
            spots.push([x, y])
          }
        }
      }
      return { eye, at, spots }
    },
    { middle, side, grid: GRID }
  )

/** The same look over the same frozen world, drawn with the marker and without,
 * with no frame between the two, and the pigs off the picture for both. */
const withAndWithout = (page: Page, eye: Spot, at: Spot, spots: Pixel[]): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, spots }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      debug.paintPigs(false)
      debug.paintTargetMarker(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintTargetMarker(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintTargetMarker(true)
      debug.paintPigs(true)
      return { lit, bare }
    },
    { eye, at, spots }
  )

const moved = (lit: Rgb, bare: Rgb): boolean =>
  Math.abs(lit[0] - bare[0]) + Math.abs(lit[1] - bare[1]) + Math.abs(lit[2] - bare[2]) >= MOVED

/** Added: no channel of a pixel the marker is on goes darker. */
const brightened = (lit: Rgb, bare: Rgb): boolean => lit.every((channel, i) => channel >= bare[i])

interface Lens {
  view: number[]
  projection: number[]
  width: number
  height: number
}

/** What `ptp1` gives at a place on its square, 0..1 from the top left, 0..255:
 * linear between texel centres, the square's edges half a texel inside the
 * image's (exe: dll 0x10006521, 0x1000EED2..0x1000EF39). Its three channels are
 * one grey. */
function texelAt(across: number, down: number): number {
  const x = across * (PTP1.width - 1)
  const y = down * (PTP1.height - 1)
  const [x0, y0] = [Math.floor(x), Math.floor(y)]
  const [fx, fy] = [x - x0, y - y0]
  const at = (col: number, row: number): number =>
    PTP1.rgba[(Math.min(row, PTP1.height - 1) * PTP1.width + Math.min(col, PTP1.width - 1)) * 4]
  return (
    (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
  )
}

/** The light the puffs should add to the pixel at `x`, `y`: each one's texel
 * times its tint, a whole byte at a time, as each is blended in turn. Null where
 * a puff shows its LOWER half: there the ground may stand in front of it. */
function lightAt(puffs: readonly Particle[], { view, projection, width, height }: Lens, x: number, y: number): Rgb | null {
  // The pixel's ray at a depth of one, in the view.
  const right = (((x + 0.5) / width) * 2 - 1 + projection[8]) / projection[0]
  const up = (1 - ((y + 0.5) / height) * 2 + projection[9]) / projection[5]
  const light: Rgb = [0, 0, 0]
  for (const one of puffs) {
    const [cx, cy, cz] = [0, 1, 2].map(
      (row) => view[row] * one.x + view[row + 4] * one.y + view[row + 8] * one.z + view[row + 12]
    )
    const across = (right * -cz - cx) / one.width + 0.5
    const down = 0.5 - (up * -cz - cy) / one.width
    if (across < 0 || across > 1 || down < 0 || down > 1) continue
    if (down > 0.5) return null
    const texel = texelAt(across, down)
    for (let i = 0; i < 3; i++) light[i] += Math.round(texel * one.colour[i])
  }
  return light
}

const lensOn = (page: Page, eye: Spot, at: Spot): Promise<Lens> =>
  page.evaluate(({ eye, at }) => (window as unknown as { pow: Pow }).pow.debug.lensFrom(eye, at), { eye, at })

/** The frozen marker from `eye`, as a picture for whoever checks `## Play`. */
const picture = async (page: Page, eye: Spot, at: Spot, name: string): Promise<void> => {
  const url = await page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      debug.pixelsFrom(eye, at, [])
      const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
      if (canvas === null) throw new Error('no battle canvas')
      return canvas.toDataURL('image/png')
    },
    { eye, at }
  )
  writeFileSync(test.info().outputPath(name), Buffer.from(url.split(',')[1], 'base64'))
}

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: Pow }).pow.battle.pause(wanted)
  }, wanted)

const markerPuffs = (page: Page): Promise<Particle[]> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.targetMarker())

const debugView = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.view())

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('ptp1 is a 64×64 puff of neutral grey, 7 to 21 of 31', () => {
  // measured: effects/particle-sprite.md § The puff textures (its script,
  // puff-textures.py): 2941 texels of grey and the rest colour 0.
  expect(PTP1.name.toLowerCase()).toBe('ptp1.tim')
  expect({ width: PTP1.width, height: PTP1.height }).toEqual({ width: 64, height: 64 })
  const greys: number[] = []
  for (let i = 0; i < PTP1.width * PTP1.height; i++) {
    const [r, g, b] = PTP1.rgba.subarray(i * 4, i * 4 + 3)
    expect([g, b]).toEqual([r, r])
    if (r > 0) greys.push(r >> 3)
  }
  expect(greys).toHaveLength(2941)
  expect([Math.min(...greys), Math.max(...greys)]).toEqual([7, 21])
})

test('R1 R2 the placed target wears the marker on the canvas for four seconds; the menu key opens nothing in the view', async ({
  app
}) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(await page.evaluate((s) => (window as unknown as { pow: Pow }).pow.give(s), HOMING_MISSILE)).toBe(true)
  // The hand emptied with ACTION and 34 taken out of the menu the way a player
  // takes it, which is what opens the view (e2e/002/homing-view.spec.ts).
  await tap(page, 'action')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, HOMING_MISSILE), '34 is not in the menu').toBe(true)
  await expect.poll(() => debugView(page), { timeout: 5000, message: 'the targeting view to take the camera' }).toBe('target')
  expect(await markerPuffs(page), 'no marker before a target').toHaveLength(0)

  // The cursor off the pig, onto open ground.
  await hold(page, 'turnRight', 600)

  // R2: the menu's key, with the view up, opens nothing — the view keeps the
  // camera, 34 stays in hand, and the FIRE press below still places.
  await tap(page, 'skills')
  expect(await debugView(page), 'the menu key took the view away').toBe('target')
  expect(await holding(page), 'the menu key put 34 away').toBe(HOMING_MISSILE)

  await watchForTheMarker(page)
  await tap(page, 'fire')
  expect(await markerOutcome(page)).toBe('placed')

  // What the view thinks: two hundred puffs, all born together, on a circle
  // of 200 about their middle, which stands a few units off the point: the
  // ring has a wider gap before its first puff (unit/targetMarker.spec.ts).
  const puffs = await markerPuffs(page)
  expect(puffs).toHaveLength(PUFFS)
  const middle = {
    x: puffs.reduce((s, one) => s + one.x, 0) / puffs.length,
    y: puffs.reduce((s, one) => s + one.y, 0) / puffs.length,
    z: puffs.reduce((s, one) => s + one.z, 0) / puffs.length
  }
  for (const one of puffs) {
    expect(one.age).toBe(puffs[0].age)
    expect(Math.abs(Math.hypot(one.x - middle.x, one.z - middle.z) - RADIUS)).toBeLessThan(10)
  }

  // What the canvas says.
  let best: { look: { eye: Spot; at: Spot; spots: Pixel[] }; shown: number } | null = null
  for (const side of SIDES) {
    const look = await lookAtTheMarker(page, middle, side)
    const shot = await withAndWithout(page, look.eye, look.at, look.spots)
    const shown = shot.lit.filter((pixel, i) => moved(pixel, shot.bare[i])).length
    const darker = shot.lit.filter((pixel, i) => !brightened(pixel, shot.bare[i])).length
    console.log(`from ${side}: ${look.spots.length} pixels over the puffs, ${shown} show the marker, ${darker} darker`)
    console.log(`  lit ${JSON.stringify(shot.lit.slice(0, 4))} bare ${JSON.stringify(shot.bare.slice(0, 4))}`)
    expect(darker, `from ${side}, the marker darkened the picture: it is added`).toBe(0)
    if (best === null || shown > best.shown) best = { look, shown }
  }
  if (best === null) throw new Error('no look was taken')
  expect(best.shown, 'the marker is not on the canvas from any side').toBeGreaterThanOrEqual(SHOWN_FLOOR)

  // R1: what it adds is `ptp1`, texel by texel. Looked at from over it, along its
  // upper rim, where few enough puffs lie on one another to leave the sum short
  // of white and the ground is behind them all.
  const over = { x: middle.x + SIDES[0][0], y: middle.y + SIDES[0][1], z: middle.z + SIDES[0][2] }
  await picture(page, over, middle, 'marker.png')
  const lens = await lensOn(page, over, middle)
  const rim: { spot: Pixel; light: Rgb }[] = []
  for (let y = 0; y < lens.height; y += RIM_STEP) {
    for (let x = 0; x < lens.width; x += RIM_STEP) {
      const light = lightAt(puffs, lens, x, y)
      if (light !== null && Math.min(...light) >= RIM_LEAST) rim.push({ spot: [x, y], light })
    }
  }
  const drawnRim = await withAndWithout(page, over, middle, rim.map((one) => one.spot))
  // …and the bare picture round each of them: an edge between a crate and the
  // snow is smoothed, and half hides the puffs behind it.
  const round = rim.flatMap(({ spot: [x, y] }) => AROUND.map(([dx, dy]): Pixel => [x + dx, y + dy]))
  const { bare: around } = await withAndWithout(page, over, middle, round)
  const off: number[] = []
  let added = 0
  let expected = 0
  rim.forEach(({ light }, i) => {
    const [lit, bare] = [drawnRim.lit[i], drawnRim.bare[i]]
    // Open snow: a crate or a sign beside the target may stand in front.
    const near = around.slice(i * AROUND.length, (i + 1) * AROUND.length)
    if (!near.every((one) => Math.min(...one) >= SNOW)) return
    for (let c = 0; c < 3; c++) {
      if (bare[c] + light[c] > WHITE) continue
      off.push(Math.abs(lit[c] - bare[c] - light[c]))
      added += lit[c] - bare[c]
      expected += light[c]
    }
  })
  console.log(`the rim: ${off.length} channels, ${added} added of ${expected}, off by ${Math.max(...off)} at most`)
  expect(off.length, 'the marker has no rim to read').toBeGreaterThanOrEqual(RIM_FLOOR)
  expect(Math.max(...off), 'the rim is not ptp1, texel for texel').toBeLessThanOrEqual(RIM_OFF)

  // Four seconds, and it is gone — list and canvas both.
  await pause(page, false)
  await expect
    .poll(async () => (await markerPuffs(page)).length, { timeout: 8_000, message: 'the marker outlived its four seconds' })
    .toBe(0)
  await pause(page, true)
  const { look } = best
  const gone = await withAndWithout(page, look.eye, look.at, look.spots)
  expect(gone.lit, 'the marker has left the list and not the canvas').toEqual(gone.bare)
  await pause(page, false)

  expect(app.errors()).toEqual([])
})
