// PHASE 002 (app) — A BAYONET'S RING IS DRAWN AT THE EXE'S SIZE, AGAINST THE PIG.
//
// A bayonet's hit throws two rings, each growing 25 a frame out to 175, a band 5
// wider a frame (exe: effects/melee-and-breaking.md, row 0x0A, built by
// effects/ring.md's 0x48C6D0). The exe adds the radius straight to the effect's
// position, world units with no matrix (effects/ring.md, 0x48a0c0), and its pig is
// this one: models at half size in both worlds, a pig 320 tall
// (docs/facts/space-and-scale.md, 0x45de90, 0x45e443; `PIG_HEIGHT`). So the ring
// on the canvas is as wide as its radius says, measured against a pig: it was
// drawn at half (#169).
//
// The rule is in lib/game/effects.ts and the band's layout in three/ringMesh.ts
// `shapeRing`; a debug read says what the view thinks and the canvas says what was
// laid down (docs/testing.md). So a dummy on the proving ground takes a bayonet,
// the battle is frozen on the first ring grown wide, and the canvas is read from
// under it along spokes out of the ring's centre, in its own plane: how far out
// along each the band still lights the picture is the radius the canvas shows, in
// world units, where a pig is 320. From under it because only that side of a ring is
// drawn (exe: effects/ring.md § Only one side of it is drawn, _d3d.dll 0x10006404),
// with the map out of the picture; from over it the same spokes show nothing.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, holding, swapMap, tap, warp, weaponOut } from '../controller'
import { openBattle } from '../load'
import { hitEffectOf } from '../../src/lib/game/effects'
import { PIG_HEIGHT } from '../../src/lib/game/obstacles'
import { DUMMIES_AT } from '../../src/lib/game/provingGround'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]
type Pixel = [number, number]

interface Spot {
  x: number
  y: number
  z: number
}

interface RingLook {
  eye: Spot
  at: Spot
  /** The ring's radius and width as the engine has them: world units. */
  radius: number
  width: number
  /** One spoke a bearing: the pixel each world unit out along it falls on, from
   * the centre to half as far again as the radius. */
  spokes: Pixel[][]
}

const BAYONET = 3

/** How far in front of the swinger the dummy stands: inside the bayonet's reach
 * (e2e/000/proving-bench-blades.spec.ts, `ARMS_LENGTH`). */
const ARMS_LENGTH = 180

/** The ring is frozen once it has grown this far: six frames of its seven. Its last
 * frame is 175. */
const GROWN = 150

/** The ring is LIGHT, added to whatever is under it (three/ringMesh.ts), and its
 * colour is mostly blue (10, 7, 15), so a few levels of blue is the band
 * (e2e/002/landing-dust.spec.ts). */
const MEANS_LIT = 5

/** How close the radius read off the canvas must come to the engine's: the band's
 * outer edge falls inside a pixel, and that pixel is lit by part of it. */
const WITHIN = 0.08

/** The bearings the spokes are read on, in the ring's own angle (three/ringMesh.ts
 * `shapeRing`): twelve, a twelfth of a turn apart, none in the sliver where the last
 * quad lies over the first and the band is twice as bright (effects/ring.md,
 * 0x48A3AD..0x48A3B4). */
const BEARINGS = Array.from({ length: 12 }, (_, k) => ((15 + 30 * k) / 180) * Math.PI)

/** Spokes that must show the band: the dummy and the swinger stand on two of them,
 * and a pig drawn over the band hides it. */
const SPOKE_FLOOR = 8

/** Wait in the page for the bayonet's first ring to grow to `GROWN`, and freeze the
 * battle on that frame. Polling from the test would miss a thing that lives seven
 * frames, so it is set going before the swing and waited on after. */
const watchTheRing = (page: Page, colour: Rgb): Promise<void> =>
  page.evaluate(
    ({ colour, grown }) => {
      const { pow } = window
      if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
      const { debug, battle } = pow
      const deadline = performance.now() + 20_000
      ;(window as unknown as { ringFrozen?: Promise<void> }).ringFrozen = new Promise<void>((resolve, reject) => {
        const sample = (): void => {
          const ours = debug
            .ringsAt()
            .filter((one) => one.colour.every((c, i) => c === colour[i]) && one.radius >= grown)
          if (ours.length > 0) {
            battle.pause(true)
            resolve()
          } else if (performance.now() >= deadline) {
            reject(new Error('the swing threw no ring of the bayonet grown that far'))
          } else {
            requestAnimationFrame(sample)
          }
        }
        requestAnimationFrame(sample)
      })
    },
    { colour, grown: GROWN }
  )

const ringFrozen = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const frozen = (window as unknown as { ringFrozen?: Promise<void> }).ringFrozen
    if (frozen === undefined) throw new Error('nothing is watching for the ring')
    return frozen
  })

/** How far off the ring's plane the eye stands, +y up. */
enum Height {
  Over = 900,
  Under = -900
}

/** Where the frozen ring is on the canvas, from over it or from under it. */
const lookAtTheRing = (page: Page, colour: Rgb, up: Height): Promise<RingLook> =>
  page.evaluate(
    ({ colour, bearings, up }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const rings = debug.ringsAt().filter((one) => one.colour.every((c, i) => c === colour[i]))
      if (rings.length !== 1) throw new Error(`the bayonet's first ring is one, and ${rings.length} are up`)
      const [ring] = rings
      // World space, as the camera stands in it: the battle's root is a half turn
      // about x, so y and z negate (docs/facts/space-and-scale.md). From far off
      // the ring's plane, and a little behind the swing, which went along game +z.
      const at = { x: ring.x, y: -ring.y, z: -ring.z }
      const eye = { x: at.x, y: at.y + up, z: at.z + 300 }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      // The band's vertices, three/ringMesh.ts `shapeRing`: game space, in the XZ plane
      // at the ring's own y.
      const onCanvas = (angle: number, out: number): Pixel => {
        const point = [ring.x + Math.cos(angle) * out, -ring.y, -(ring.z + Math.sin(angle) * out), 1]
        const clip = through(projection, through(view, point))
        const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
        const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
        return [Math.min(width - 1, Math.max(0, x)), Math.min(height - 1, Math.max(0, y))]
      }
      const reach = Math.ceil(ring.radius * 1.5)
      return {
        eye,
        at,
        radius: ring.radius,
        width: ring.width,
        spokes: bearings.map((angle) => Array.from({ length: reach + 1 }, (_, out) => onCanvas(angle, out)))
      }
    },
    { colour, bearings: BEARINGS, up }
  )

/** The same look over the same frozen world, drawn with the effects and without,
 * with no frame between the two, and with the map — ground, water and sky — out of
 * both. */
const withAndWithout = (page: Page, look: RingLook, spots: Pixel[]): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, spots }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      debug.paintMap(false)
      debug.paintEffects(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(true)
      debug.paintMap(true)
      return { lit, bare }
    },
    { eye: look.eye, at: look.at, spots }
  )

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("a bayonet's ring is drawn as wide as the exe's, over half a pig at its widest", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  expect(await give(page, BAYONET)).toBe(true)
  await expect.poll(() => holding(page)).toBe(BAYONET)
  await weaponOut(page)

  // The nearest dummy (lib/game/provingGround.ts), with the swinger at arm's length
  // behind it, facing it: heading 0 is game +z.
  const [dummy] = DUMMIES_AT
  await warp(page, dummy.x, dummy.z - ARMS_LENGTH, 0)
  await beginTurn(page)

  // exe: effects/melee-and-breaking.md, row 0x0A — stage F's colour is (10, 7, 15),
  // its ring grows 25 a frame from nothing, its band 5, and lives 100 / 14 frames.
  const hit = hitEffectOf(BAYONET)
  if (hit === null) throw new Error('the bayonet throws no effect')
  const [first] = hit.rings
  const colour: Rgb = [10, 7, 15]
  expect(first.colour).toEqual(colour)
  expect([first.radius, first.growth, first.width, first.spread, first.step]).toEqual([0, 25, 0, 5, 14])

  await watchTheRing(page, colour)
  await tap(page, 'fire')
  await ringFrozen(page)
  const look = await lookAtTheRing(page, colour, Height.Under)
  // Six or seven frames grown: 150 or 175 out, 30 or 35 of band.
  expect([150, 175]).toContain(look.radius)
  expect(look.width).toBe(look.radius / 5)

  // Each spoke's farthest unit out whose pixel the band lights.
  const spots = look.spokes.flat()
  const read = await withAndWithout(page, look, spots)
  const lit = read.lit.map((pixel, index) => pixel[2] - read.bare[index][2] >= MEANS_LIT)
  const reach = look.spokes[0].length
  const edges = look.spokes
    .map((_, spoke) => {
      let edge = -1
      for (let out = 0; out < reach; out++) if (lit[spoke * reach + out]) edge = out
      return edge
    })
    .filter((edge) => edge >= 0)
    .sort((a, b) => a - b)
  expect(edges.length, `spokes the band lights: ${JSON.stringify(edges)}`).toBeGreaterThanOrEqual(SPOKE_FLOOR)
  const shown = edges[Math.floor(edges.length / 2)]
  const ratio = shown / PIG_HEIGHT
  console.log(
    `bayonet ring: engine radius ${look.radius}, canvas radius ${shown} (spokes ${edges.join(' ')}); ` +
      `against a pig of ${PIG_HEIGHT}: ${ratio.toFixed(3)} (the engine's ${(look.radius / PIG_HEIGHT).toFixed(3)}, ` +
      `at its widest 175: ${(175 / PIG_HEIGHT).toFixed(3)})`
  )
  test.info().annotations.push({ type: 'ring against the pig', description: ratio.toFixed(3) })

  // exe: effects/ring.md, 0x48a0c0 — the radius goes onto the effect's own world
  // position with no scale, and the exe's pig is this one, 320
  // (docs/facts/space-and-scale.md, 0x45de90, 0x45e443). Drawn at half, it was
  // 75 or 87.5 here.
  expect(Math.abs(shown - look.radius) / look.radius, `the canvas shows the ring out to ${shown}`).toBeLessThan(WITHIN)

  // exe: effects/ring.md § Only one side of it is drawn — its radius over its width,
  // the ring shows an eye above it nothing.
  const over = await lookAtTheRing(page, colour, Height.Over)
  const above = await withAndWithout(page, over, over.spokes.flat())
  const seen = above.lit.filter((pixel, index) => pixel[2] - above.bare[index][2] >= MEANS_LIT)
  expect(seen.length, 'the ring from above').toBe(0)
  await pause(page, false)

  expect(app.errors()).toEqual([])
})
