// PHASE 002 (app) — THE AMBIENT AIRSHIP on screen, in the app: the airship the
// battle sends over the map by itself, drawn, banked into its turn, and heard.
//
// `[exe]` `objects/airship.md` § "The ambient airship — 0x470630, sent by
// nobody" (the disasm repo): NORMAL MODE's gate sends it (0x4916D5), on the
// proving ground too, the gate reading no map; it is kind 5, AIRSHIP1, whose
// art is the map archive's own entry for object 450 at half size
// (`objects/vehicle-art.md`); its flight turns the hull by
// `0x4A9660(−heading, 2·bank, 0)` (0x49CB25), a roll into its turns; and its
// drone starts `EN_BIP` looping (0x49C930). The numbers are pinned headless
// (unit/ambientAirship.spec.ts, unit/ambientAirships.spec.ts); this is what
// the player sees and hears.
//
// A PAINT check (docs/testing.md): the frozen frame drawn with the airship and
// without it must differ where it projects.

import { existsSync } from 'node:fs'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'

type Spot = { x: number; y: number; z: number }
interface Drawn {
  name: string
  x: number
  y: number
  z: number
  radius: number
  along: Spot
  across: Spot
}
interface Flying {
  id: number
  x: number
  y: number
  z: number
  heading: number
  roll: number
}

interface Debug {
  ambientDrawn(): Drawn[]
  paintAmbient(live: boolean): void
  ambient(): Flying | null
  sounds(): string[]
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): [number, number, number][]
}

const drawn = (page: Page): Promise<Drawn[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.ambientDrawn())

const flying = (page: Page): Promise<Flying | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.ambient())

const sounds = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.sounds())

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: { battle: { pause(on: boolean): boolean } } }).pow.battle.pause(wanted)
  }, wanted)

/** The frozen frame drawn with the ambient airship and without, from six sides
 * in turn, at a grid of pixels over where `at` projects: the most pixels any
 * one side saw change, of how many it looked at. */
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
        debug.paintAmbient(true)
        const lit = debug.pixelsFrom(eye, at, spots)
        debug.paintAmbient(false)
        const bare = debug.pixelsFrom(eye, at, spots)
        debug.paintAmbient(true)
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

test('#670 R1, R2: the ambient airship comes over the proving ground, AIRSHIP1 drawn banked into its turn, droning', async ({
  app
}) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  // exe: 0x4916AD — one NORMAL MODE frame in sixteen sends it once a pig is in
  // hand, two thirds of a second on average; the proving ground's opening
  // comes first.
  await expect.poll(async () => (await drawn(page)).length, { timeout: 30_000, message: 'the ambient airship drawn' }).toBe(1)
  // exe: 0x49C930 — its drone, EN_BIP looping, a few frames after it comes.
  await expect.poll(async () => (await sounds(page)).includes('EN_BIP'), { timeout: 5000, message: 'EN_BIP' }).toBe(true)
  // exe: 0x49CA39..0x49CAA1 — the bank eases up a step a frame while it turns,
  // which it does from its first frame unless it is already on its waypoint.
  await expect
    .poll(async () => (await flying(page))?.roll ?? 0, { timeout: 20_000, message: 'the airship banking' })
    .toBeLessThan(-16)

  await pause(page, true)
  let before: Drawn
  try {
    const [ship] = await drawn(page)
    const engine = await flying(page)
    if (engine === null) throw new Error('no ambient airship in the engine')
    expect(ship.name).toBe('AIRSHIP1')
    // exe: 0x4A9660 at 0x49CB25 — Ry(−heading)·Rx(2·bank): a roll about the
    // hull's own forward axis, which stays level, and its +z side tipped by
    // the engine's roll — DOWN, Y-down being positive (lib/game/ambientAirships.ts).
    expect(Math.abs(ship.along.y)).toBeLessThan(1e-6)
    expect(ship.across.y).toBeCloseTo(-Math.sin((engine.roll / 4096) * 2 * Math.PI), 5)
    expect(ship.across.y, 'the +z side dips').toBeGreaterThan(0)
    const seen = await withAndWithout(page, ship, ship.radius)
    expect(seen.changed, `pixels the airship changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
    before = ship
  } finally {
    await pause(page, false)
  }

  // exe: 0x49CAA7..0x49CAD2 — the heading only grows: it turns toward the side
  // it dips, into its turn.
  await expect
    .poll(
      async () => {
        const [now] = await drawn(page)
        return now === undefined ? 0 : Math.hypot(now.along.x - before.along.x, now.along.z - before.along.z)
      },
      { timeout: 10_000, message: 'the airship to come round' }
    )
    .toBeGreaterThan(0.05)
  const [after] = await drawn(page)
  const swung = (after.along.x - before.along.x) * before.across.x + (after.along.z - before.along.z) * before.across.z
  expect(swung, 'it turns toward its dipped side').toBeGreaterThan(0)
  expect(app.errors()).toEqual([])
})
