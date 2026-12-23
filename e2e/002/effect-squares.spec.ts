// PHASE 002 (app) — AN EFFECT'S SQUARE ON THE CANVAS (#803): no fog on it, nothing of it
// under two pixels, and the ground in front of it hiding it.
//
// The laws are pinned in unit/librarySquare.spec.ts; what each effect adds to the picture
// is in the paint check of its own (e2e/puffLight.ts). Here one frozen picture at a time is
// drawn with the effect and without it, from where each law shows.
//
// exe: `effects/particle-sprite.md` in the disasm repo — § No fog on it (0x1000F40F), § The
// size (0x1000F1B4..0x1000F2BE), § What hides it (0x1000F405..0x1000F435); the clouds'
// records are the same squares (`effects/cloud.md`, 0x48A092).

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import type { Page } from '@playwright/test'

import { parsePmg } from '../../src/lib/formats/pmg'
import { cloudChannel } from '../../src/lib/game/cloud'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { expect, test } from '../app'
import { beginTurn, holding, press, release, weaponOut } from '../controller'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { drawnColour, lightAt, puffArt, shareOffTheArt, squaresOf } from '../puffLight'
import type { Lens, Pixel, Puff, Rgb } from '../puffLight'

interface Spot {
  x: number
  y: number
  z: number
}

interface Trail extends Spot {
  age: number
  width: number
  colour: Rgb
}

interface Blob extends Spot {
  colour: Rgb
  age: number
}

interface Pow {
  debug: {
    currentPig(): { x: number; z: number }
    grenades(): unknown[]
    looseRound(skill: number, at: Spot, aim: number): boolean
    trails(): Trail[]
    fireball(): Blob[]
    paintFireball(live: boolean): void
    paintPuffs(colours: readonly Rgb[]): void
    paintEffects(live: boolean): void
    paintPigs(live: boolean): void
    lensFrom(eye: Spot, at: Spot): Lens
    pixelsFrom(eye: Spot, at: Spot, spots: readonly Pixel[]): Rgb[]
  }
  battle: { pause(wanted?: boolean): boolean }
  give(skill: number): boolean
}

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: Pow }).pow.battle.pause(wanted)
  }, wanted)

const middleOf = (spots: readonly Spot[]): Spot => {
  const mean = (of: (one: Spot) => number): number => spots.reduce((sum, one) => sum + of(one), 0) / spots.length
  return { x: mean((one) => one.x), y: mean((one) => one.y), z: mean((one) => one.z) }
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

const FLAME_THROWER = 14
/** A night map, whose haze is black and whole at 2749 (lib/game/sky.ts, `SKY_FOG`, moods 2
 * to 4). */
const NIGHT = 'CREEPY2'
/** The eye over the trail, past where the haze is whole. */
const PAST_THE_HAZE = 3600
/** A round let go this high over the pig, the engine's y being down. */
const HIGH = 4000
/** Half a puff's life (`weapons/fire/flame-trail.md`). */
const GROWN = 45

test('#803: a particle past the whole of the haze is as bright as one near by', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, NIGHT)
  await holdClock(page)
  const trails = (): Promise<Trail[]> =>
    page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.trails())
  expect(
    await page.evaluate(
      ({ skill, high }) => {
        const { debug } = (window as unknown as { pow: Pow }).pow
        const { x, z } = debug.currentPig()
        return debug.looseRound(skill, { x, y: -high, z }, 0)
      },
      { skill: FLAME_THROWER, high: HIGH }
    )
  ).toBe(true)
  await advanceUntil(page, 'the trail half grown', async () => (await trails()).some((one) => one.age >= GROWN))
  await pause(page, true)

  // exe: weapons/fire/flame-trail.md — the grey 0x4210 in `ptp0`, its colour the drawn one.
  const art = puffArt(0)
  const up = (await trails()).filter((one) => one.width > 0).map((one) => ({ ...one, art }))
  const at = middleOf(up)
  const eye = { x: at.x, y: at.y + PAST_THE_HAZE, z: at.z + 300 }
  await picture(page, eye, at, 'past-the-haze.png')
  const far = await shareOffTheArt(page, 'paintTrails', up, { eye, at }, { step: 1, least: 8, within: 6 })
  console.log(`from ${PAST_THE_HAZE} off: ${far.said}`)
  expect(far.share, `the haze is on the particles: ${far.said}`).toBeLessThanOrEqual(0.05)

  await pause(page, false)
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})

const GRENADE = 19
/** exe: effects/cloud.md, 0x48C118, 0x489FB5 — the last age a record is drawn at… */
const LAST_AGE = 95
/** …its size there, 5250, at 640x480 (0x489FCC..0x489FE4)… */
const LAST_WIDTH = 5250 / 480
/** …and row 0's near-black (4,3,0) as the draw packs it (0x48A03E..0x48A086). */
const BLACK: Rgb = [cloudChannel(4) / 255, cloudChannel(3) / 255, 0]
/** A record is one colour from edge to edge, with no image (0x489FED). */
const FLAT: Puff = { name: 'flat', width: 2, height: 2, rgba: new Uint8Array(16).fill(255) }
/** Records that must show, or must not, for a look to say anything. */
const FLOOR = 5
/** …and as far as it is two pixels wide: 5250 over 2625. */
const GONE_AT = 2625
/** How far over or under the ground a record's centre is taken to be so: the terrain is
 * read between its own corners. */
const CLEAR = 8

/** Freeze the battle on the fireball's last frame. */
const watchForTheLast = (page: Page): Promise<void> =>
  page.evaluate((lastAge) => {
    const { debug, battle } = (window as unknown as { pow: Pow }).pow
    const w = window as unknown as { __last?: Promise<Blob[]> }
    type Blob = { x: number; y: number; z: number; colour: [number, number, number]; age: number }
    w.__last = new Promise<Blob[]>((resolve, reject) => {
      const deadline = performance.now() + 30_000
      const sample = (): void => {
        const records = debug.fireball()
        if (records.length > 0 && records.every((one) => one.age === lastAge)) {
          battle.pause(true)
          resolve(records)
        } else if (performance.now() >= deadline) {
          reject(new Error(`the fireball had no last frame: ${records.length} records up`))
        } else {
          requestAnimationFrame(sample)
        }
      }
      requestAnimationFrame(sample)
    })
  }, LAST_AGE)

const lastFrame = (page: Page): Promise<Blob[]> =>
  page.evaluate(() => {
    const { __last } = window as unknown as { __last?: Promise<Blob[]> }
    if (__last === undefined) throw new Error('nobody is watching for the last frame')
    return __last
  })

/** One look drawn with the fireball and without it, the pigs and the blast's other effects
 * off both: a record in front of a puff cuts it (exe: § What a square hides). */
const withAndWithout = (page: Page, eye: Spot, at: Spot, spots: readonly Pixel[]): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, spots }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      debug.paintPigs(false)
      debug.paintPuffs([])
      debug.paintFireball(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintFireball(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(true)
      debug.paintPigs(true)
      return { lit, bare }
    },
    { eye, at, spots }
  )

test("#803: a fireball's last records are hidden by the ground, and are nothing past 2625 off", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, 'CAMP')
  await beginTurn(page)
  expect(await page.evaluate((s) => (window as unknown as { pow: Pow }).pow.give(s), GRENADE)).toBe(true)
  await expect.poll(() => holding(page)).toBe(GRENADE)
  await weaponOut(page)
  // A bare tap drops it at the pig's feet, and a second press sets it off where it lies
  // (e2e/002/grenade.spec.ts).
  await press(page, 'fire')
  await release(page, 'fire')
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.grenades().length), {
      timeout: 4000,
      message: 'the grenade to leave the hand'
    })
    .toBeGreaterThan(0)
  await watchForTheLast(page)
  await press(page, 'fire')
  await release(page, 'fire')
  const records = await lastFrame(page)

  const ground = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))
  // World space is the game's turned over X: its y is the game's −y and its z the game's −z.
  const over = ({ x, y, z }: Spot): number => y + ground.surface(x, -z)
  const at = middleOf(records)
  const lensOn = (eye: Spot): Promise<Lens> =>
    page.evaluate(({ eye, at }) => (window as unknown as { pow: Pow }).pow.debug.lensFrom(eye, at), { eye, at })
  const lit = (one: Blob): Trail & { art: Puff } => ({ ...one, colour: BLACK, width: LAST_WIDTH, art: FLAT })
  const middles = (squares: ReturnType<typeof squaresOf>, { width, height }: Lens): Pixel[] =>
    squares
      .map(({ left, top, side }): Pixel => [left + side / 2, top + side / 2])
      .filter(([x, y]) => x >= 0 && y >= 0 && x < width && y < height)

  // Straight down: the ground is in front of every record under it.
  const above = { x: at.x, y: at.y + 1400, z: at.z + 1 }
  const lens = await lensOn(above)
  const showing = squaresOf(records.filter((one) => over(one) > -CLEAR).map(lit), lens)
  const buried = middles(squaresOf(records.filter((one) => over(one) < -CLEAR).map(lit), lens), lens)
    .filter((spot) => Math.max(...(lightAt(showing, spot) ?? [0])) === 0)
  const down = await withAndWithout(page, above, at, buried)
  console.log(`${records.length} records, ${buried.length} seen to be under the ground and alone`)
  expect(buried.length, 'no record has fallen under the ground').toBeGreaterThanOrEqual(FLOOR)
  expect(down.lit, 'a record shows through the ground').toEqual(down.bare)

  // exe: 0x1000F1BC, 0x1000F292 — two pixels as far as 2625 off, and nothing past it. From
  // that far the blast's height puts some of its records on either side.
  const eye = { x: at.x, y: at.y + GONE_AT * 0.8, z: at.z + GONE_AT * 0.6 }
  const away = await lensOn(eye)
  const clear = records.filter((one) => over(one) > LAST_WIDTH)
  const drawn = squaresOf(clear.map(lit), away)
  const inReach = new Set(drawn.map(({ puff }) => `${puff.x},${puff.y},${puff.z}`))
  const gone = clear.filter(({ x, y, z }) => !inReach.has(`${x},${y},${z}`))
  // Where a square is no one's, wherever its own two pixels would lie.
  const past = middles(squaresOf(gone.map((one) => ({ ...lit(one), width: 100 })), away), away)
    .flatMap(([x, y]): Pixel[] => [[x, y], [x - 1, y], [x, y - 1], [x - 1, y - 1]])
    .filter((spot) => Math.max(...(lightAt(drawn, spot) ?? [0])) === 0)
  const near = middles(drawn, away)
  const seen = await withAndWithout(page, eye, at, [...near, ...past])
  const changed = seen.lit.map((one, i) => one.some((c, k) => c !== seen.bare[i][k]))
  const shown = changed.slice(0, near.length).filter(Boolean).length
  console.log(`${near.length} records within ${GONE_AT}, ${shown} seen; ${past.length} pixels of those past it`)
  expect(shown, 'the records within reach are not on the canvas').toBeGreaterThanOrEqual(FLOOR)
  expect(past.length, 'no record is past it').toBeGreaterThanOrEqual(4 * FLOOR)
  expect(changed.slice(near.length).filter(Boolean), 'a record under two pixels is drawn').toEqual([])

  await pause(page, false)
  expect(app.errors()).toEqual([])
})
