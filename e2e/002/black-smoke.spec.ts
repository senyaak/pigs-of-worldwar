// PHASE 002 (app) — A BLAST'S NEAR-BLACK CLOUD IS LIGHT, NOT SMOKE.
//
// Row 0 is two clouds of seventy, dark red on frame 1 and near-black on frame 2,
// both twenty steps long (lib/game/effects.ts, `ROW_ZERO`; effects/rows.md). The exe
// adds every record of either to the picture (effects/cloud.md, 0x489FF5), so the
// near-black one lightens it a little and darkens nothing: the dark smoke play asked
// for is not in it (docs/wishes.md).
// A debug read says what the view thinks and the canvas says what was laid down
// (docs/testing.md), so here a grenade goes off and the canvas is read, frame by
// frame, through the blast.
//
// Each frame the battle is frozen and the same look, from a fixed eye, is drawn with
// the fireball and without it, the blast's other effects off both: a record in front of a
// grey puff cuts it, as the exe's does (effects/particle-sprite.md § What a square hides).
// So frozen, the two differ by the fireball and nothing else. The freezing starts only once the fireball is up, never across the press
// that sets the grenade off: a pause holds the spoken line and lets go of
// every held and latched key (ui/battle/pause.ts), so a freeze every frame from
// before the press could take the press with it (docs/testing.md, "A freeze is
// not free"; #528). The pixels read are those under each fireball sprite's centre
// (`pow.debug.fireball`, the nodes as drawn). A red sprite's pixel has RED added; a
// black one's that stands alone is the picture plus the exe's own near-black byte,
// (25,18,0), on the cloud's last frame as on its first; and no pixel is darker for it.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, press, release, weaponOut } from '../controller'
import { openBattle } from '../load'
import { noWeather } from '../puffLight'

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
  /** …black ones, and how many of them are the picture plus the near-black byte. */
  blackShown: number
  atByte: number
  /** Sprites of either whose pixel lost light on any channel, past ROUNDING: where,
   * with and without. */
  darkened: string[]
  /** Black sprites at the byte on the cloud's last frame, each in a look of its own
   * (`OVER`); null on every other frame. */
  whole: number | null
}

/** A red sprite's pixel: red gained this much over the bare draw, and more than the
 * other two channels gained. Row 0's red is `cloudChannel(16)` = 100 of 255, added. */
const RED_GAIN = 20
/** What a black sprite adds is the exe's byte: row 0's black (4,3,0) through the
 * cloud draw's `c × 400 >> 6` is (25,18,0), handed to the card as it is and added
 * ONE : ONE (exe: effects/cloud.md, the draw 0x489FA0, the colour packed at
 * 0x48A03E..0x48A086, the flags at 0x489FF5; library/notes.md,
 * `afAdd2dPolyToSortList`, +0x14 copied to the vertices at 0x1000F38D). One a
 * channel is the card's rounding. */
const BLACK: [number, number, number] = [25, 18, 0]
const ROUNDING = 1

/** Black sprites that must stand alone at that byte on the cloud's best frame, and on
 * its last, looked at one by one. Many share their pixel with a neighbour, have fallen
 * under the ground or stand behind another. */
const BYTE_FLOOR = 5

/** The look at one sprite of the last frame: from above, so that it stands over the
 * ground and not over a sky too bright to show what is added to it. */
const OVER: [number, number, number] = [0, 200, 60]

/** exe: effects/cloud.md, 0x48C118, 0x489FB5 — the age steps by 5 and the draw stops
 * at 100, so this is the last one drawn. */
const LAST_AGE = 95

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
    ({ redGain, black, rounding, over, lastAge }) => {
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
        atByte: number
        darkened: string[]
        whole: number | null
      }
      type Spot = { x: number; y: number; z: number }
      w.__blast = new Promise<Frame[]>((resolve, reject) => {
        const frames: Frame[] = []
        let look: { eye: Spot; at: Spot } | null = null
        let last = ''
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
          // …nor the grenade's own trail and count, nor a hurt pig's smoke.
          debug.paintTrails(false)
          debug.paintMarks(false)
          debug.paintHurtSmoke(false)
          debug.paintPuffs([])
          debug.paintFireball(true)
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintFireball(false)
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintFireball(true)
          // One the byte took to white is not at it.
          const isAtByte = (with_: number[], without: number[]): boolean =>
            with_.every((c, k) => Math.abs(c - without[k] - black[k]) <= rounding)
          // What a look is aimed at is at the middle of its picture.
          const middle: [number, number][] = [[Math.floor(width / 2), Math.floor(height / 2)]]
          const alone = (one: Spot): boolean => {
            const from = { x: one.x + over[0], y: one.y + over[1], z: one.z + over[2] }
            const [seen] = debug.pixelsFrom(from, one, middle)
            debug.paintFireball(false)
            const [under] = debug.pixelsFrom(from, one, middle)
            debug.paintFireball(true)
            return isAtByte(seen, under)
          }
          const whole =
            ageOf(false) === lastAge ? sprites.filter((one) => !isRed(one.colour)).filter(alone).length : null
          debug.paintHurtSmoke(true)
          debug.paintMarks(true)
          debug.paintTrails(true)
          battle.pause(false)

          const frame: Frame = {
            redAge: ageOf(true),
            blackAge: ageOf(false),
            redShown: 0,
            red: 0,
            blackShown: 0,
            atByte: 0,
            darkened: [],
            whole
          }
          shown.forEach((one, i) => {
            const [r, g, b] = lit[i]
            const [br, bg, bb] = bare[i]
            if (Math.max(br - r, bg - g, bb - b) > rounding) frame.darkened.push(`${one.pixel}: ${lit[i]} / ${bare[i]}`)
            if (one.red) {
              frame.redShown++
              const gain = r - br
              if (gain >= redGain && gain > g - bg + 10 && gain > b - bb + 10) frame.red++
            } else {
              frame.blackShown++
              if (isAtByte(lit[i], bare[i])) frame.atByte++
            }
          })
          frames.push(frame)
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
    },
    { redGain: RED_GAIN, black: BLACK, rounding: ROUNDING, over: OVER, lastAge: LAST_AGE }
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

test("a grenade's near-black cloud lightens the picture and darkens nothing", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // CAMP's snow: a pale floor, so anything laid over it can only darken it.
  await openBattle(page)
  await noWeather(page)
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
  console.log('red age | black age | red shown/red | black shown/at the byte | darkened')
  for (const one of frames) {
    console.log(
      `${one.redAge} | ${one.blackAge} | ${one.redShown}/${one.red} | ${one.blackShown}/${one.atByte} | ${one.darkened.join('; ')}`
    )
  }

  expect(
    frames.some((one) => one.red > 0),
    'the red cloud never added red to the picture'
  ).toBe(true)
  // R2 (#1558): the near-black cloud is light, exe: effects/cloud.md, 0x489FF5.
  expect(
    Math.max(...frames.map((one) => one.atByte)),
    `no frame showed ${BYTE_FLOOR} black sprites as the picture plus (${BLACK}): ${JSON.stringify(frames)}`
  ).toBeGreaterThanOrEqual(BYTE_FLOOR)
  expect(
    frames.filter((one) => one.darkened.length > 0),
    'a cloud took light off the picture'
  ).toEqual([])
  // R3 (#1558): …and whole on its last frame, exe: effects/cloud.md, 0x489FB5.
  const last = frames.filter((one) => one.blackAge >= 0).at(-1)
  expect(last?.blackAge, 'the last frame the black cloud was drawn on').toBe(LAST_AGE)
  console.log(`black sprites at the byte on the last frame, one by one: ${last?.whole}`)
  expect(last?.whole, `the black cloud's last frame: ${JSON.stringify(last)}`).toBeGreaterThanOrEqual(BYTE_FLOOR)

  expect(app.errors()).toEqual([])
})
