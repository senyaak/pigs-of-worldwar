// PHASE 002 (app) — THE NUMBER OVER A HURT PIG AND THE HEARTS OVER A HEALED ONE, ON THE
// CANVAS (#1710): the exe's digits out of `expltims`, sized by the distance, and a heal's
// hearts rising off its number.
//
// Where they go, how long they live, their sizes and colours are pinned in
// unit/damageNumbers.spec.ts and unit/numberDigits.spec.ts. Here a pig of the proving
// ground is hurt and a medic's dart then heals it, the clock is held, and the light the
// numbers add to the picture is held to the art's own, pixel by pixel.
//
// exe: `effects/damage-number-draw.md` and `damage/notes.md`, in the disasm repo.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'
import { TEAM_COLOURS } from '../../src/lib/game/nations'
import { expect, test } from '../app'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { lightAt, noWeather, offTheArt, puffArt, squaresOf } from '../puffLight'
import type { DigitEntry, Lens, Pixel, PuffSquare, Rgb, Spot } from '../puffLight'

/** The points taken. */
const WOUND = 27
/** Straight down, in the exe's 4096ths, and how far over the pig the dart is let go. */
const DOWN = -0x400
const OVER = 400
/** How long after the hit the dart goes, so that the two numbers stand apart. */
const APART_MS = 1000

/** A channel may be this far off the light worked out: each digit is three layers in the
 * exe's law and one in ours, rounded once. */
const WITHIN = 4
/** …and this share of them by more. */
const SHARE = 0.02
/** A pixel is read where the light comes to this or more. */
const LEAST = 20
/** The pixels to be had of each at the least. */
const FLOOR = 60

interface Up extends Spot {
  value: number
  style: 'damage' | 'heal'
  age: number
}
interface Heart extends Spot {
  age: number
}

/** What is up, as the last frame drew it. */
const up = (page: Page): Promise<{ numbers: Up[]; hearts: Heart[] }> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return { numbers: pow.debug.numbers(), hearts: pow.debug.hearts() }
  })

/** The digits of one number as squares of the picture (exe: 0x489E50..0x489F91): the size
 * over twice the whole depth and ten pixels at the least, the row's corner half its width
 * left of the point and half a digit up, each square about its corner, its colour in full
 * `c × (100 − age) >> 4`, three times over, at ten steps of depth. */
function digitsOf({ x, y, z, value, age }: Up, colour: Rgb, { view, projection, width, height }: Lens): PuffSquare[] {
  const [cx, cy, cz] = [0, 1, 2].map((row) => view[row] * x + view[row + 4] * y + view[row + 8] * z + view[row + 12])
  const depth = Math.floor(-cz)
  const across = Math.floor((((projection[0] * cx) / -cz + 1) / 2) * width)
  const down = Math.floor(((1 - (projection[5] * cy) / -cz) / 2) * height)
  const side = Math.max(10, Math.floor(((10 + Math.floor(age / 10)) * 6000) / (2 * depth)))
  const half = side >> 1
  const text = String(value)
  return [...text].map((digit, n) => ({
    puff: {
      x,
      y,
      z,
      width: 0,
      colour: colour.map((c) => (3 * ((c * (100 - age)) >> 4)) / 255) as Rgb,
      // exe: 0x489F5E — entry 4 is `num0`.
      art: puffArt((4 + Number(digit)) as DigitEntry)
    },
    left: across - ((text.length * side) >> 1) + n * side - half,
    top: down - 2 * half,
    side: 2 * half,
    step: 10
  }))
}

test.beforeAll(() => {
  expect(existsSync(PHASE_ENV), 'run e2e/000/foundation.spec.ts first').toBe(true)
})

test('#1710 R1, R2: a hit\'s number and a heal\'s are in the exe\'s digits, and the heal\'s hearts rise off it', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await noWeather(page)
  await holdClock(page)

  const pig = await page.evaluate((points) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const { x, z } = pow.debug.currentPig()
    const sides = pow.debug.squads().map(({ skin, pigs }) => ({ skin, pigs }))
    for (const { skin, pigs } of sides) {
      const own = pigs.find((one) => Math.hypot(one.x - x, one.z - z) < 1)
      if (own === undefined) continue
      pow.debug.wound(own.id, points)
      return { x, y: pow.debug.currentNodeY(), z, skin }
    }
    throw new Error('the pig in hand is in no squad')
  }, WOUND)
  await advance(page, APART_MS)
  const loosed = await page.evaluate(
    ({ skill, at, aim }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return pow.debug.looseRound(skill, at, aim)
    },
    { skill: SKILL.MEDIC_DART, at: { x: pig.x, y: pig.y - OVER, z: pig.z }, aim: DOWN }
  )
  expect(loosed).toBe(true)
  await advanceUntil(page, 'the heal', async () => (await up(page)).numbers.some(({ style }) => style === 'heal'))
  // exe: 0x48B933 — a heart on every sixth frame: the first is going out as the fourth comes.
  await advanceUntil(page, 'four hearts', async () => (await up(page)).hearts.length === 4)

  const { numbers, hearts } = await up(page)
  expect(numbers.map(({ style }) => style)).toEqual(['damage', 'heal'])
  expect(numbers[0].value).toBe(WOUND)
  expect(numbers[1].value).toBeGreaterThan(0)
  // R1: one after another, six frames of five apart, the older the higher (0x486CF3).
  expect(hearts.map(({ age }) => age)).toEqual([95, 65, 35, 5])

  const [, heal] = numbers
  const at: Spot = { x: heal.x, y: heal.y + 150, z: heal.z }
  const eye: Spot = { x: at.x + 900, y: at.y + 500, z: at.z + 300 }
  await picture(page, eye, at, 'damage-number.png')

  const lens = await page.evaluate(({ eye, at }) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.lensFrom(eye, at)
  }, { eye, at })
  const worn = TEAM_COLOURS[pig.skin]
  const digits = [
    ...digitsOf(numbers[0], worn.map((c) => c >> 3) as Rgb, lens),
    // exe: 0x487C19 — the word 0x6405.
    ...digitsOf(heal, [25, 0, 5], lens)
  ]
  const heart = puffArt(3)
  const risen = squaresOf(
    hearts.map(({ x, y, z, age }) => ({
      x,
      y,
      z,
      // exe: 0x489CCB..0x489D16 — 2·age/10 × 6000 over the picture's height.
      width: (Math.floor(age / 5) * 6000) / lens.height,
      // exe: 0x489CD7..0x489D90, the red kept in a byte.
      colour: [25, 0, 5].map((c) => (((c * ((0x1f * (100 - age)) >> 4)) >> 4) & 0xff) / 255) as Rgb,
      art: heart
    })),
    lens
  )

  const found: Record<'digits' | 'hearts', { spot: Pixel; light: Rgb }[]> = { digits: [], hearts: [] }
  for (let y = 0; y < lens.height; y++) {
    for (let x = 0; x < lens.width; x++) {
      const spot: Pixel = [x, y]
      const [ofHearts, ofDigits] = [lightAt(risen, spot), lightAt(digits, spot)]
      if (ofHearts === null || ofDigits === null) throw new Error('a square was left unread')
      const light = ofHearts.map((c, i) => c + ofDigits[i]) as Rgb
      if (Math.max(...ofDigits) >= LEAST) found.digits.push({ spot, light })
      else if (Math.max(...ofHearts) >= LEAST) found.hearts.push({ spot, light })
    }
  }
  for (const [what, pixels] of Object.entries(found)) {
    const { lit, bare } = await page.evaluate(
      ({ eye, at, spots }) => {
        const { pow } = window
        if (!pow || !pow.debug) throw new Error('no battle scene is up')
        const { debug } = pow
        debug.paintPigs(false)
        debug.paintColouredPuffs(false)
        debug.paintEffects(false)
        debug.paintHurtSmoke(false)
        debug.paintTrails(false)
        debug.paintNumbers(true)
        const lit = debug.pixelsFrom(eye, at, spots)
        debug.paintNumbers(false)
        const bare = debug.pixelsFrom(eye, at, spots)
        debug.paintNumbers(true)
        debug.paintTrails(true)
        debug.paintHurtSmoke(true)
        debug.paintEffects(true)
        debug.paintColouredPuffs(true)
        debug.paintPigs(true)
        return { lit, bare }
      },
      { eye, at, spots: pixels.map(({ spot }) => spot) }
    )
    const { off, added, expected } = offTheArt(
      pixels.map(({ light }) => light),
      lit,
      bare
    )
    const wrong = off.filter((by) => by > WITHIN).length
    const said = `${pixels.length} pixels, ${off.length} channels short of white: added ${added} of ${expected}, ${wrong} off by more than ${WITHIN}`
    console.log(`the ${what}: ${said}`)
    expect.soft(pixels.length, `the ${what} on the picture`).toBeGreaterThan(FLOOR)
    expect.soft(wrong / off.length, `the ${what} are not the art's own: ${said}`).toBeLessThanOrEqual(SHARE)
  }

  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
