// PHASE 002 (app) — THE AMBIENT AIRSHIP CAN BE HIT, in the app: a round that
// reaches it downs it, and it is gone from the picture.
//
// `[exe]` `objects/airship.md` § The ambient airship and `objects/airship-hits.md`
// (the disasm repo): its body stays in the physics (0x499ECA), so a round stops
// in its box; the round's row comes off its one point through TakeDamage
// (0x43832D, 0x49A2D8), and on its next update the wreck arm ends it
// (0x49ABB9..0x49AFE5). The numbers are pinned headless
// (unit/ambientHits.spec.ts, unit/ambientAirships.spec.ts); this is what the
// player sees.
//
// A PAINT check (docs/testing.md): the frozen frame drawn with the airship and
// without it differs where it projects before the round; after it, nothing of
// it is drawn. The round is a RIFLE's let go from no muzzle under it
// (`looseRound`, lib/game/bullets.ts `Bullets.release`): no pig's aim reaches
// 4608 over the ground in a spec's time. A picture of each look is written to
// test-results/ for the reviewer to open; no assertion reads it.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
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
}
interface Flying {
  id: number
  x: number
  y: number
  z: number
}

interface Debug {
  ambientDrawn(): Drawn[]
  paintAmbient(live: boolean): void
  ambient(): Flying | null
  sounds(): string[]
  looseRound(skill: number, at: Spot, aim: number): boolean
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): [number, number, number][]
}

/** 7 RIFLE: kind 0x0D, a hull's 0xA00 (0x4C2244). */
const RIFLE = 7
/** The exe's aim straight up (0x400 of 4096). */
const UP = 0x400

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

/** A look at `at` from three radii off and a little over. */
const eyeOn = (at: Spot, radius: number): Spot => ({ x: at.x + radius * 3, y: at.y + radius * 1.2, z: at.z })

/** The frozen frame from `eye` at a grid of pixels over where `at` projects,
 * drawn with the ambient airship and without: how many changed, of how many. */
const withAndWithout = (page: Page, eye: Spot, at: Spot, radius: number): Promise<{ spots: number; changed: number }> =>
  page.evaluate(
    ({ eye, at, radius }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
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
      return { spots: spots.length, changed }
    },
    { eye, at, radius }
  )

/** That look drawn once on the canvas and written out as a picture, for the
 * reviewer: a helper, never read back by the spec (docs/testing.md). */
const picture = async (page: Page, eye: Spot, at: Spot, name: string): Promise<void> => {
  const data = await page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      debug.pixelsFrom(eye, at, [])
      const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
      return canvas === null ? null : canvas.toDataURL('image/png')
    },
    { eye, at }
  )
  if (data === null) throw new Error('no canvas to take a picture of')
  const folder = join('test-results', 'ambient-airship-hit')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, name), Buffer.from(data.replace(/^data:image\/png;base64,/, ''), 'base64'))
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('#671 R1, R2: a rifle round that reaches the ambient airship downs it, and it is drawn no more', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  // exe: 0x4916AD — it comes once a pig is in hand (unit/ambientAirships.spec.ts).
  await expect.poll(async () => (await drawn(page)).length, { timeout: 30_000, message: 'the ambient airship drawn' }).toBe(1)
  await expect.poll(async () => (await sounds(page)).includes('EN_BIP'), { timeout: 5000, message: 'EN_BIP' }).toBe(true)

  await pause(page, true)
  let ship: Drawn
  let eye: Spot
  let engine: Flying
  try {
    ;[ship] = await drawn(page)
    const now = await flying(page)
    if (now === null) throw new Error('no ambient airship in the engine')
    engine = now
    eye = eyeOn(ship, ship.radius)
    const seen = await withAndWithout(page, eye, ship, ship.radius)
    expect(seen.changed, `pixels the airship changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
    await picture(page, eye, ship, 'before.png')
    // exe: 0x499ECA, 0x499D5B — its box, 1024 each way about the body, game
    // space Y-down: 200 under it, a round straight up meets its underside.
    const loosed = await page.evaluate(
      ({ skill, at, aim }) => (window as unknown as { pow: { debug: Debug } }).pow.debug.looseRound(skill, at, aim),
      { skill: RIFLE, at: { x: engine.x, y: engine.y + 1224, z: engine.z }, aim: UP }
    )
    expect(loosed).toBe(true)
  } finally {
    await pause(page, false)
  }

  // exe: 0x43832D → 0x49A2D8 — the round's twenty points off its one; 0x49AFE5 —
  // gone on its next update. The gate may send the next one soon after
  // (0x49A0EA, 0x4916AD), under a name of its own.
  const downed = engine.id
  await expect
    .poll(
      async () => {
        const now = await flying(page)
        return now === null || now.id !== downed
      },
      { timeout: 5000, message: 'the airship downed' }
    )
    .toBe(true)
  await pause(page, true)
  try {
    // Nothing drawn where it flew: a next one comes in on the map's edge.
    const near = (await drawn(page)).filter((one) => Math.hypot(one.x - ship.x, one.z - ship.z) < 4 * ship.radius)
    expect(near).toEqual([])
    // The same look, where it was: nothing of it painted.
    const seen = await withAndWithout(page, eye, ship, ship.radius)
    expect(seen.changed, `pixels an airship changes there now, of ${seen.spots}`).toBe(0)
    await picture(page, eye, ship, 'after.png')
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})
