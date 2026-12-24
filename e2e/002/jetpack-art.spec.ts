// PHASE 002 — 50 JETPACK on screen, in the app: the pack on the rider's back
// and its exhaust under it, the ride watched in camera mode 0x0A, and the
// pack drawn on its own once let go.
//
// exe: weapons/jetpack.md — the pig wears `RPACK` in its back slot while it
// holds 50 (`[pig+0x5C]` = 0x19, weapons/notes.md 0x4702E9; drawn on the
// spine, bone 1, weapons/notes.md "Where a held model hangs"), the flying pack
// is not drawn until it is let go (0x432557, 0x435DE9), the exhaust hangs off
// it (effects/jetpack-exhaust.md) and the camera is mode 0x0A on the pig
// (0x47C857). The numbers themselves are pinned by unit/jetpackScreen.spec.ts;
// this is the paint check (docs/testing.md: a debug read is not a paint check):
// the same frozen frame drawn with each picture and without it must differ
// where it projects. Its smoke, exhaust and let-go's puff, is the engine's list's
// (#807), drawn by three/packSmokeArt.ts.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { holding, tap, warp, weaponOut } from '../controller'
import { openBattle } from '../load'
import { cloudOf, exhaustOf, packSmoke } from '../packSmoke'
import type { PackSmokeDebug } from '../packSmoke'
import { picture } from '../picture'
import { parseArchive } from '../../src/lib/formats/mad'
import { DARK_MOTES, DARK_PUFF_ID } from '../../src/lib/game/darkPuff'
import { ExhaustId } from '../../src/lib/game/packSmoke'

const JETPACK = 50
/** The spine: the bone the back slot's matrix is copied from (0x440D89). */
const SPINE = 1
/** ESTU's hillside, the headless jetpack spec's own spot — open ground. */
const FROM = { x: 6400, z: -8600 }

type Spot = { x: number; y: number; z: number }
type Part = 'worn' | 'exhaust' | 'pack'

interface Drawn {
  worn: { name: string; x: number; y: number; z: number; radius: number; bone: number } | null
  pack: { name: string; x: number; y: number; z: number; radius: number } | null
}

interface Debug extends PackSmokeDebug {
  paintPigs(live: boolean): void
  paintTrails(live: boolean): void
  paintHurtSmoke(live: boolean): void
  paintEffects(live: boolean): void
  jetpackDrawn(): Drawn
  paintJetpack(part: Exclude<Part, 'exhaust'>, live: boolean): void
  view(): string
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): [number, number, number][]
}

const drawn = (page: Page): Promise<Drawn> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.jetpackDrawn())

const view = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.view())

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: { battle: { pause(on: boolean): boolean } } }).pow.battle.pause(wanted)
  }, wanted)

/**
 * The frozen frame drawn with one of the jetpack's pictures and without it,
 * from six sides in turn, at a grid of pixels over where its bounds project:
 * the most pixels any one side saw change, of how many it looked at.
 */
const withAndWithout = (page: Page, part: Part, at: Spot, radius: number): Promise<{ spots: number; changed: number }> =>
  page.evaluate(
    ({ part, at, radius }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const distance = radius * 4 + 60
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
        const reach = Math.max(4, Math.abs(cy - top) / 2)
        const spots: [number, number][] = []
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const x = Math.round(cx + (dx / 4) * reach)
            const y = Math.round(cy + (dy / 4) * reach)
            if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
          }
        }
        const paint = (live: boolean): void => {
          if (part === 'exhaust') debug.paintPackSmoke(live)
          else debug.paintJetpack(part, live)
        }
        // Every puff adds light, and under enough of it a pixel is white with the pack or
        // without: the pack's own pictures are read without the smoke and the trails. And the
        // pack let go is beside its pilot, who hides it from some sides.
        const others = (live: boolean): void => {
          debug.paintHurtSmoke(live)
          if (part === 'exhaust') return
          debug.paintPackSmoke(live)
          debug.paintTrails(live)
          debug.paintEffects(live)
          if (part === 'pack') debug.paintPigs(live)
        }
        others(false)
        paint(true)
        const lit = debug.pixelsFrom(eye, at, spots)
        paint(false)
        const bare = debug.pixelsFrom(eye, at, spots)
        paint(true)
        others(true)
        let changed = 0
        for (let i = 0; i < spots.length; i++) {
          const gap = lit[i].map((channel, c) => channel - bare[i][c])
          // Smoke is light added, and takes none (exe: 0x489D9D, flags 0x5A).
          if (part === 'exhaust' && Math.min(...gap) < 0) continue
          if (gap.reduce((sum, by) => sum + Math.abs(by), 0) > 30) changed++
        }
        if (best.spots === 0 || changed > best.changed) best = { spots: spots.length, changed }
      }
      return best
    },
    { part, at, radius }
  )

/** Seen on the canvas: a good share of the grid over it changes from at least
 * one side. */
const painted = async (page: Page, part: Part, at: Spot, radius: number): Promise<void> => {
  const seen = await withAndWithout(page, part, at, radius)
  expect(seen.changed, `pixels the ${part} changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
}

/** Where a picture of it is taken from: aside and a little over it. */
const off = (at: Spot): Spot => ({ x: at.x + 1200, y: at.y + 400, z: at.z + 900 })

/** Freeze the battle in the frame the let-go's puff is on the picture with the grey jet
 * off it, a frame of the pack later. `puffFrozen` waits for it. */
const freezeAtThePuff = (page: Page): Promise<void> =>
  page.evaluate(
    ({ puff, jet }) => {
      const { debug, battle } = (window as unknown as {
        pow: { debug: Debug; battle: { pause(on: boolean): boolean } }
      }).pow
      const w = window as unknown as { __puff?: Promise<void> }
      w.__puff = new Promise<void>((resolve) => {
        const sample = (): void => {
          const up = debug.packSmoke().map((one) => one.effect)
          if (!up.includes(puff) || up.includes(jet)) {
            requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          resolve()
        }
        requestAnimationFrame(sample)
      })
    },
    { puff: DARK_PUFF_ID, jet: ExhaustId.Jet }
  )

const puffFrozen = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { __puff } = window as unknown as { __puff?: Promise<void> }
    if (__puff === undefined) throw new Error('nobody is watching for the puff')
    return __puff
  })

test('RPACK is the 25th model of Chars/WEAPONS.MAD', () => {
  // exe: weapons/hand-models.md — `[pig+0x5C]` = 0x19 is the 25th triple of
  // the archive the loader 0x4863C1..0x4864AD fills the slots from.
  const models = parseArchive(readFileSync(path.join(GAME_DIR, 'Chars', 'WEAPONS.MAD')))
    .entries.filter((entry) => /\.vtx$/i.test(entry.name))
    .map((entry) => entry.name.replace(/\.vtx$/i, ''))
  expect(models[24]).toBe('RPACK')
})

test('every map archive carries RPACK, the pack drawn once let go', () => {
  // exe: weapons/emplaced.md — 50's object is row 435, `RPACK`, built off the
  // MAP's archive (weapons/laid-mine-draw.md, 0x45E3D3 → 0x4A6D00). Measured
  // over all 61 (lib/game/ammo.ts, SPAWNED_MODELS).
  const maps = path.join(GAME_DIR, 'Maps')
  const archives = readdirSync(maps).filter((name) => /\.mad$/i.test(name))
  expect(archives).toHaveLength(61)
  for (const name of archives) {
    const names = parseArchive(readFileSync(path.join(maps, name))).entries.map((entry) => entry.name.toUpperCase())
    expect(names, name).toContain('RPACK.VTX')
  }
})

test('the pack on the back, its exhaust, the ride camera, and the pack let go are drawn', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, 'ESTU')
  await warp(page, FROM.x, FROM.z, 0)

  expect(await give(page, JETPACK)).toBe(true)
  await expect.poll(() => holding(page)).toBe(JETPACK)
  // 0x4702E9 — RPACK on the spine as soon as 50 is out.
  await expect.poll(async () => (await drawn(page)).worn?.name ?? null, { message: 'RPACK on the back' }).toBe('RPACK')
  expect((await drawn(page)).worn?.bone).toBe(SPINE)
  await weaponOut(page)

  // The press, the battle cry, the fuse and the take-off (weapons/jetpack.md, 0x47C70A).
  await tap(page, 'fire')
  // 0x47C857 — mode 0x0A on the pig from the take-off (three/chase.ts, 'jet').
  await expect.poll(() => view(page), { message: 'the ride is watched in mode 0x0A', timeout: 15_000 }).toBe('jet')
  // effects/jetpack-exhaust.md — six grey and four dark a frame under it.
  await expect.poll(async () => (await exhaustOf(page))?.count ?? 0, { message: 'the exhaust' }).toBeGreaterThan(20)

  await pause(page, true)
  try {
    const ride = await drawn(page)
    const exhaust = await exhaustOf(page)
    if (ride.worn === null || exhaust === null) throw new Error('the rider lost its pack or its exhaust once paused')
    // Still riding: the pack's picture is the one on its back (0x432557).
    expect(ride.pack, 'the flying pack is not drawn while ridden').toBeNull()
    await painted(page, 'worn', ride.worn, ride.worn.radius)
    await painted(page, 'exhaust', exhaust, Math.min(exhaust.radius, 400))
    await picture(page, off(exhaust), exhaust, 'exhaust.png')
  } finally {
    await pause(page, false)
  }

  await freezeAtThePuff(page)
  // Let go, once it has armed (0x435BB3): the pack is drawn on its own
  // (0x435DE9) as the map's RPACK, and the canopy has the pig's back (0x4716C0).
  await expect
    .poll(
      async () => {
        await tap(page, 'fire')
        return (await drawn(page)).pack?.name ?? null
      },
      { message: 'the pack let go is drawn', timeout: 10_000 }
    )
    .toBe('RPACK')
  await puffFrozen(page)
  try {
    const loose = await drawn(page)
    if (loose.pack === null) throw new Error('the pack let go vanished once paused')
    expect(loose.worn, 'the canopy took the back slot').toBeNull()
    await painted(page, 'pack', loose.pack, loose.pack.radius)
    // effects/jetpack-exhaust.md — effect 6, five where the pack was (0x435C7F, 0x4885A7);
    // the grey jet gone (0x435DF8) and the dark smoke still on the pack.
    const smoke = await packSmoke(page)
    const of = (id: number): number => smoke.filter((one) => one.effect === id).length
    expect(of(DARK_PUFF_ID)).toBe(DARK_MOTES)
    expect(of(ExhaustId.Jet)).toBe(0)
    expect(of(ExhaustId.Smoke)).toBeGreaterThan(0)
    const puff = cloudOf(smoke, [DARK_PUFF_ID])
    if (puff === null) throw new Error('no puff')
    // As wide as one of them is drawn: nearer in, the pilot stands before it from every side.
    const width = Math.max(...smoke.filter((one) => one.effect === DARK_PUFF_ID).map((one) => one.width))
    await painted(page, 'exhaust', puff, width / 2)
    await picture(page, off(puff), puff, 'let-go.png')
  } finally {
    await pause(page, false)
  }

  expect(app.errors()).toEqual([])
})
