// PHASE 002 (app) — 58 AIR STRIKE on screen, in the app: the press, the
// whistle, the airship drawn and heard, and its bombs let go.
//
// `[exe]` `weapons/fire/airstrike-press.md` and `objects/airship.md` (the
// disasm repo): 58 in hand raises the targeting view (0x493C29); one FIRE
// press puts the strike down and fires (0x493F93); `Pig::Attack`'s arm
// 0x469BC9 whistles, `P_WHISTL`; at the clip's end the airship is sent
// (0x47CD2D → 0x470430), `AIRSHIP1` out of the map's archive at half size
// (`objects/vehicle-art.md`), droning `EN_BIP` (0x49D001); over the target it
// lets five bombs go, `L_MORT` each (0x49B6BD). The numbers are pinned
// headless (unit/airStrike.spec.ts); this is what the player sees and hears.
//
// A PAINT check (docs/testing.md): the frozen frame drawn with the airship and
// without it must differ where it projects.

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { chooseSkill, holding, tap } from '../controller'
import { openBattle } from '../load'
import { parseArchive } from '../../src/lib/formats/mad'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'

const AIR_STRIKE = 58

type Spot = { x: number; y: number; z: number }
interface Drawn {
  name: string
  x: number
  y: number
  z: number
  radius: number
  along: Spot
}

interface Debug {
  view(): string
  airshipsDrawn(): Drawn[]
  paintAirships(live: boolean): void
  sounds(): string[]
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): [number, number, number][]
}

const view = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.view())

const airships = (page: Page): Promise<Drawn[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.airshipsDrawn())

const sounds = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.sounds())

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: { battle: { pause(on: boolean): boolean } } }).pow.battle.pause(wanted)
  }, wanted)

/** The frozen frame drawn with the airships and without, from six sides in
 * turn, at a grid of pixels over where `at` projects: the most pixels any one
 * side saw change, of how many it looked at. */
const withAndWithout = (page: Page, at: Spot, radius: number): Promise<{ spots: number; changed: number }> =>
  page.evaluate(
    ({ at, radius }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const distance = radius * 3
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      let best = { spots: 0, changed: 0 }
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
        debug.paintAirships(true)
        const lit = debug.pixelsFrom(eye, at, spots)
        debug.paintAirships(false)
        const bare = debug.pixelsFrom(eye, at, spots)
        debug.paintAirships(true)
        let changed = 0
        for (let i = 0; i < spots.length; i++) {
          const gap = Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
          if (gap > 30) changed++
        }
        if (best.spots === 0 || changed > best.changed) best = { spots: spots.length, changed }
      }
      return best
    },
    { at, radius }
  )

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('every map archive carries AIRSHIP1 and WE_BOMB', () => {
  // exe: objects/vehicle-art.md — the airship's art is the map archive's own
  // entry for object 450 (0x45E3D3 → 0x4A6D00), and its bombs' row 390,
  // WE_BOMB, the same way (lib/game/ammo.ts, SPAWNED_MODELS).
  const maps = path.join(GAME_DIR, 'Maps')
  const archives = readdirSync(maps).filter((name) => /\.mad$/i.test(name))
  expect(archives).toHaveLength(61)
  for (const name of archives) {
    const names = parseArchive(readFileSync(path.join(maps, name))).entries.map((entry) => entry.name.toUpperCase())
    expect(names, name).toContain('AIRSHIP1.VTX')
    expect(names, name).toContain('WE_BOMB.VTX')
  }
})

test('58: one press whistles, the airship is drawn and drones, and its bombs go', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), AIR_STRIKE)
  ).toBe(true)
  // Empty the hand, then take 58 out of the menu the way a player does: the
  // taking is what raises the targeting view (0x493C29).
  await tap(page, 'skills')
  await tap(page, 'skills')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, AIR_STRIKE), '58 is not in the menu').toBe(true)
  await expect.poll(() => view(page), { timeout: 5000, message: 'the targeting view' }).toBe('target')

  // One press: the strike is down and fired (0x493F93), the view closes…
  await tap(page, 'fire')
  await expect.poll(() => view(page), { timeout: 3000, message: 'the view to close' }).not.toBe('target')
  // …the pig whistles as its clip starts (0x469BC9)…
  await expect.poll(async () => (await sounds(page)).includes('P_WHISTL'), { timeout: 5000, message: 'P_WHISTL' }).toBe(true)
  // …and at the clip's end the airship comes, AIRSHIP1, droning EN_BIP.
  await expect.poll(async () => (await airships(page)).length, { timeout: 10_000, message: 'an airship drawn' }).toBe(1)
  await expect.poll(async () => (await sounds(page)).includes('EN_BIP'), { timeout: 5000, message: 'EN_BIP' }).toBe(true)

  await pause(page, true)
  try {
    const [ship] = await airships(page)
    expect(ship.name).toBe('AIRSHIP1')
    // Its hull flat: it turns about the vertical only (0x4A95A0 with 0, a, 0).
    expect(Math.abs(ship.along.y)).toBeLessThan(1e-6)
    const seen = await withAndWithout(page, ship, ship.radius)
    expect(seen.changed, `pixels the airship changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
  } finally {
    await pause(page, false)
  }

  // Over the target it lets its bombs go, a mortar's report each (0x49B6BD).
  await expect
    .poll(async () => (await sounds(page)).filter((sound) => sound === 'L_MORT').length, {
      timeout: 40_000,
      message: 'five bombs away'
    })
    .toBe(5)
  expect(app.errors()).toEqual([])
})
