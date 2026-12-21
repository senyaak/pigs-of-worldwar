// PHASE 002 (app) — #728: THE ANIMALS on screen, in the app: the birds, bees
// and butterflies the battle's start sends in, and a fish leaping from the
// water while a turn plays, drawn, and the fish heard landing.
//
// `[exe]` `objects/animals.md` (the disasm repo): the battle's start sends ten
// rounds of BYRD2, BEE and BUTTFLY (0x496A19..0x496BAF), a map's first two FISH
// records are fish that leap one frame in 128 in the turn's modes
// (0x438C96..0x438CD9), the draw shows each at its body's point (0x45E110),
// and a fish back in the water plays FT_WATER (0x43900B). The numbers are
// pinned headless (unit/animals.spec.ts, unit/birdFlight.spec.ts,
// unit/hoverFlight.spec.ts, unit/fishLeap.spec.ts, unit/animalFlock.spec.ts);
// this is what the player sees and hears. ESTU: ten FISH records, and every
// animal model in its archive.
//
// A PAINT check (docs/testing.md): the frozen frame drawn with the animals and
// without them must differ where each projects.

import { existsSync, writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { openBattle } from '../load'

type Spot = { x: number; y: number; z: number }
interface Drawn {
  name: string
  x: number
  y: number
  z: number
  radius: number
}
interface Held {
  id: number
  species: number
  aloft: boolean
  drawn: boolean
}

interface Debug {
  animalsDrawn(): Drawn[]
  paintAnimals(live: boolean): void
  animals(): Held[]
  sounds(): string[]
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): [number, number, number][]
}

/** lib/game/animals.ts `Species.Fish`. */
const FISH = 0

const drawn = (page: Page): Promise<Drawn[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.animalsDrawn())

const held = (page: Page): Promise<Held[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.animals())

const sounds = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.sounds())

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: { battle: { pause(on: boolean): boolean } } }).pow.battle.pause(wanted)
  }, wanted)

/** The frozen frame drawn with the animals and without, from six sides in
 * turn, at a grid of pixels over where `at` projects: the most pixels any one
 * side saw change, of how many it looked at, and that side's picture with
 * the animals, as a PNG data URL. */
const withAndWithout = (
  page: Page,
  at: Spot,
  radius: number
): Promise<{ spots: number; changed: number; picture: string }> =>
  page.evaluate(
    ({ at, radius }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
      if (canvas === null) throw new Error('no battle canvas')
      const distance = radius * 4
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      let best = { spots: 0, changed: 0, picture: '' }
      for (let side = 0; side < 6; side++) {
        const turn = (side / 6) * 2 * Math.PI
        const eye = { x: at.x + Math.cos(turn) * distance, y: at.y + distance * 0.4, z: at.z + Math.sin(turn) * distance }
        const { view, projection, width, height } = debug.lensFrom(eye, at)
        const toPixel = (point: number[]): [number, number] => {
          const clip = through(projection, through(view, [...point, 1]))
          return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
        }
        const [cx, cy] = toPixel([at.x, at.y, at.z])
        const [, top] = toPixel([at.x, at.y + radius, at.z])
        const reach = Math.max(4, Math.abs(cy - top) / 3)
        const spots: [number, number][] = []
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const x = Math.round(cx + (dx / 4) * reach)
            const y = Math.round(cy + (dy / 4) * reach)
            if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
          }
        }
        debug.paintAnimals(true)
        const lit = debug.pixelsFrom(eye, at, spots)
        // The canvas still holds this drawing in the same task.
        const picture = canvas.toDataURL('image/png')
        debug.paintAnimals(false)
        const bare = debug.pixelsFrom(eye, at, spots)
        debug.paintAnimals(true)
        let changed = 0
        for (let i = 0; i < spots.length; i++) {
          const gap = Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
          if (gap > 30) changed++
        }
        if (best.spots === 0 || changed > best.changed) best = { spots: spots.length, changed, picture }
      }
      return best
    },
    { at, radius }
  )

/** Keep a picture for the reviewer's Play; no spec judges it. */
const keep = (name: string, picture: string): void => {
  writeFileSync(test.info().outputPath(name), Buffer.from(picture.replace(/^data:image\/png;base64,/, ''), 'base64'))
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('#728 R1, R3: ESTU\'s birds, bees and butterflies are drawn, each where it flies', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, 'ESTU')
  // exe: 0x496A19..0x496BAF — ten rounds of BYRD2, BEE and BUTTFLY after the
  // map's two fish (0x4A5A87..0x4A5AF9).
  const all = await held(page)
  expect(all.filter((one) => one.species === FISH)).toHaveLength(2)
  expect(all).toHaveLength(32)
  // exe: 0x45E110 — each drawn at its body's point; a butterfly is BUTTFLY or
  // BUTTFLY1 on any one frame, a bird BYRD2 or BYRD21 (0x45E1A8..0x45E1BA).
  await expect
    .poll(async () => new Set((await drawn(page)).map((one) => one.name.replace(/1$/, ''))), {
      timeout: 10_000,
      message: 'every flier drawn'
    })
    .toEqual(new Set(['BYRD2', 'BEE', 'BUTTFLY']))

  await pause(page, true)
  try {
    const meshes = await drawn(page)
    for (const name of ['BYRD2', 'BEE']) {
      const one = meshes.find((mesh) => mesh.name === name)
      if (one === undefined) throw new Error(`no ${name} drawn`)
      const seen = await withAndWithout(page, one, one.radius)
      expect(seen.changed, `pixels the ${name} changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
      keep(`animals-${name.toLowerCase()}.png`, seen.picture)
    }
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})

test('#728 R5: a fish leaps out of ESTU\'s water while a turn plays, drawn, and lands with FT_WATER', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, 'ESTU')
  // exe: 0x438C96 — one frame in 128 for each of two fish: some 2.6 s apart
  // on average at 25 frames a second.
  await expect
    .poll(async () => (await held(page)).some((one) => one.species === FISH && one.aloft), {
      timeout: 60_000,
      intervals: [100],
      message: 'a fish in the air'
    })
    .toBe(true)
  await pause(page, true)
  try {
    // exe: 0x438E1C — drawn while it leaps.
    const fish = (await drawn(page)).find((mesh) => mesh.name === 'FISH')
    if (fish === undefined) throw new Error('no FISH drawn')
    const seen = await withAndWithout(page, fish, fish.radius)
    expect(seen.changed, `pixels the fish changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
    keep('animals-fish.png', seen.picture)
  } finally {
    await pause(page, false)
  }
  // exe: 0x43900B — FT_WATER as it goes back in.
  await expect.poll(async () => (await sounds(page)).includes('FT_WATER'), { timeout: 5000, message: 'FT_WATER' }).toBe(true)
  await page.screenshot({ path: test.info().outputPath('animals-estu.png') })
  expect(app.errors()).toEqual([])
})
