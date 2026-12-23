// PHASE 002 (app) — A BLAST'S BLACK SMOKE IS ON THE CANVAS, where its red went up.
//
// Row 0 is two clouds of seventy, dark red on frame 1 and near-black on frame 2,
// both twenty steps long (lib/game/effects.ts, `ROW_ZERO`; effects/rows.md). The
// remake drew both and showed one: a red ball saturated over the black for its whole
// life (#34), and play's "чёрный дым вообще не появляется".
// A debug read says what the view thinks and the canvas says what was laid down
// (docs/testing.md), so here a grenade goes off and the canvas is read, frame by
// frame, through the blast.
//
// Each frame the battle is frozen and the same look, from a fixed eye, is drawn with
// the effects and without them: frozen, the two differ by the effects and nothing
// else. The freezing starts only once the fireball is up, never across the press
// that sets the grenade off: a pause holds the spoken line and lets go of
// every held and latched key (ui/battle/pause.ts), so a freeze every frame from
// before the press could take the press with it (docs/testing.md, "A freeze is
// not free"; #528). The pixels read are those under each fireball sprite's centre
// (`pow.debug.fireball`, the nodes as drawn). A red sprite's pixel has RED added; a
// black one's is the exe's own near-black byte, (25,18,0); and the black ones that
// went dark inside the box the red ones covered are the smoke where the red ball was.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, press, release, weaponOut } from '../controller'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

const GRENADE = 19

/** One frozen frame of the blast. */
interface Frame {
  /** The red cloud's age and the black one's, −1 for one not up: the age over 5 is
   * how often it has been stepped (lib/game/cloud.ts, `CLOUD_STEP`), the red from the
   * frame after its first (exe: effects/child-first-update.md, 0x4A896B). */
  redAge: number
  blackAge: number
  /** Red sprites whose centre is in the picture, and how many of them added red. */
  redShown: number
  red: number
  /** …black ones, and how many of them went dark. */
  blackShown: number
  dark: number
  /** …and of those, how many inside the box every red one so far has covered. */
  darkInRed: number
}

/** A red sprite's pixel: red gained this much over the bare draw, and more than the
 * other two channels gained. Row 0's red is `cloudChannel(16)` = 100 of 255, added. */
const RED_GAIN = 20
/** A black sprite's pixel is the exe's byte: row 0's black (4,3,0) through the
 * cloud draw's `c × 400 >> 6` is (25,18,0), handed to the card as it is (exe:
 * effects/cloud.md, the draw 0x489FA0, the colour packed at 0x48A04A..0x48A086;
 * library/notes.md, `afAdd2dPolyToSortList`, +0x14 copied to the vertices at
 * 0x1000F38D). Laid over whole (three/cloudSprite.ts), so its centre is the byte
 * itself, give or take DARK_SLACK a channel: the map's fog and the blob's soft
 * edge filtered into its centre. */
const BLACK: [number, number, number] = [25, 18, 0]
const DARK_SLACK = 10

/** Black sprites that must show dark inside the red one's box, on one frame while
 * the red cloud is still up. */
const DARK_FLOOR = 5

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

const live = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.grenades().length
  })

const holding = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.holding()
  })

/** Start watching for the fireball in the page — it lives twenty engine frames, and
 * polling from the test would miss most of them — and resolve with every frame of it
 * once it has gone. */
const watchTheBlast = (page: Page): Promise<void> =>
  page.evaluate(
    ({ redGain, black, darkSlack }) => {
      const { pow } = window
      if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
      const { debug, battle } = pow
      const w = window as unknown as { __blast?: Promise<Frame[]> }
      type Frame = {
        redAge: number
        blackAge: number
        redShown: number
        red: number
        blackShown: number
        dark: number
        darkInRed: number
      }
      type Spot = { x: number; y: number; z: number }
      w.__blast = new Promise<Frame[]>((resolve, reject) => {
        const frames: Frame[] = []
        let look: { eye: Spot; at: Spot } | null = null
        let last = ''
        const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
        const deadline = performance.now() + 30_000
        const sample = (): void => {
          if (performance.now() >= deadline) {
            reject(new Error(`the blast did not come and go: ${frames.length} frames seen`))
            return
          }
          // No freeze until the fireball is up (the header says why): what the
          // last frame drew is read as it stands.
          if (debug.fireball().length === 0) {
            if (frames.length > 0) resolve(frames)
            else requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          debug.paintEffects(true)
          const sprites = debug.fireball()
          if (sprites.length === 0) {
            battle.pause(false)
            if (frames.length > 0) resolve(frames)
            else requestAnimationFrame(sample)
            return
          }
          // exe: effects/rows.md, row 0 — the red cloud is (16,0,0), the black (4,3,0).
          const isRed = (colour: number[]): boolean => colour[0] === 16
          const ageOf = (red: boolean): number => {
            const one = sprites.find((sprite) => isRed(sprite.colour) === red)
            return one ? one.age : -1
          }
          const key = `${ageOf(true)}/${ageOf(false)}`
          if (key === last) {
            battle.pause(false)
            requestAnimationFrame(sample)
            return
          }
          last = key
          if (look === null) {
            // From above and to one side, fixed for the whole blast, far enough back
            // that the fountain stays in the picture. World space, Y up.
            const n = sprites.length
            const at = {
              x: sprites.reduce((s, one) => s + one.x, 0) / n,
              y: sprites.reduce((s, one) => s + one.y, 0) / n + 150,
              z: sprites.reduce((s, one) => s + one.z, 0) / n
            }
            look = { at, eye: { x: at.x, y: at.y + 500, z: at.z + 900 } }
          }
          const { eye, at } = look
          const { view, projection, width, height } = debug.lensFrom(eye, at)
          const through = (m: number[], v: number[]): number[] =>
            [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
          const shown: { red: boolean; pixel: [number, number] }[] = []
          for (const sprite of sprites) {
            const clip = through(projection, through(view, [sprite.x, sprite.y, sprite.z, 1]))
            if (clip[3] <= 0) continue
            const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
            const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
            if (x < 0 || y < 0 || x >= width || y >= height) continue
            shown.push({ red: isRed(sprite.colour), pixel: [x, y] })
          }
          const spots = shown.map((one) => one.pixel)
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(false)
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(true)
          battle.pause(false)

          const frame: Frame = {
            redAge: ageOf(true),
            blackAge: ageOf(false),
            redShown: 0,
            red: 0,
            blackShown: 0,
            dark: 0,
            darkInRed: 0
          }
          const darkSpots: [number, number][] = []
          shown.forEach((one, i) => {
            const [r, g, b] = lit[i]
            const [br, bg, bb] = bare[i]
            if (one.red) {
              frame.redShown++
              const gain = r - br
              if (gain >= redGain && gain > g - bg + 10 && gain > b - bb + 10) {
                frame.red++
                const [x, y] = one.pixel
                box.left = Math.min(box.left, x)
                box.top = Math.min(box.top, y)
                box.right = Math.max(box.right, x)
                box.bottom = Math.max(box.bottom, y)
              }
            } else {
              frame.blackShown++
              if ([r, g, b].every((c, k) => Math.abs(c - black[k]) <= darkSlack)) {
                frame.dark++
                darkSpots.push(one.pixel)
              }
            }
          })
          frame.darkInRed = darkSpots.filter(
            ([x, y]) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
          ).length
          frames.push(frame)
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
    },
    { redGain: RED_GAIN, black: BLACK, darkSlack: DARK_SLACK }
  )

const blastFrames = (page: Page): Promise<Frame[]> =>
  page.evaluate(() => {
    const w = window as unknown as { __blast?: Promise<Frame[]> }
    if (!w.__blast) throw new Error('nobody is watching for the blast')
    return w.__blast
  })

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("a grenade's black smoke shows where its red went up", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // CAMP's snow: a pale floor, so smoke laid over it can only darken it.
  await openBattle(page)
  await beginTurn(page)
  expect(await give(page, GRENADE)).toBe(true)
  await expect.poll(() => holding(page)).toBe(GRENADE)
  await weaponOut(page)

  // A bare tap drops it at the pig's feet, and a second press sets it off where it
  // lies (e2e/002/grenade.spec.ts).
  await press(page, 'fire')
  await release(page, 'fire')
  await expect.poll(() => live(page), { timeout: 4000, message: 'the grenade to leave the hand' }).toBeGreaterThan(0)
  await watchTheBlast(page)
  await press(page, 'fire')
  await release(page, 'fire')
  const frames = await blastFrames(page)

  // The steps, for the record: a cloud's age over 5.
  console.log('red age | black age | red shown/red | black shown/dark | dark inside the red box')
  for (const one of frames) {
    console.log(
      `${one.redAge} | ${one.blackAge} | ${one.redShown}/${one.red} | ${one.blackShown}/${one.dark} | ${one.darkInRed}`
    )
  }

  expect(
    frames.some((one) => one.red > 0),
    'the red cloud never added red to the picture'
  ).toBe(true)
  const smoky = frames.filter((one) => one.redAge >= 0 && one.darkInRed >= DARK_FLOOR)
  expect(
    smoky.length,
    `no frame with the red cloud up showed ${DARK_FLOOR} dark sprites where it was: ${JSON.stringify(frames)}`
  ).toBeGreaterThan(0)
  console.log(`first smoky frame: red age ${smoky[0].redAge}, ${smoky.length} smoky frames of ${frames.length}`)

  expect(app.errors()).toEqual([])
})
