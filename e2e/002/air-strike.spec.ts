// PHASE 002 (app) — 58 AIR STRIKE on screen, in the app: the press, the
// whistle, the airship drawn and heard, and its bombs let go — and 59 CLUSTER
// AIR STRIKE's three fire bombs, drawn, heard bursting, and burning.
//
// `[exe]` `weapons/fire/airstrike-press.md` and `objects/airship.md` (the
// disasm repo): 58 in hand raises the targeting view (0x493C29); one FIRE
// press puts the strike down and fires (0x493F93); `Pig::Attack`'s arm
// 0x469BC9 whistles, `P_WHISTL`; at the clip's end the airship is sent
// (0x47CD2D → 0x470430), `AIRSHIP1` out of the map's archive at half size
// (`objects/vehicle-art.md`), droning `EN_BIP` (0x49D001); over the target it
// lets five bombs go, `L_MORT` each (0x49B6BD). The numbers are pinned
// headless (unit/airStrike.spec.ts, unit/clusterAirStrike.spec.ts); this is
// what the player sees and hears. 59 is 58 with cargo 2 (0x47CD59): three
// `WE_FIRB` (0x49B286), each bursting in the air with `E_1000P` and no blast
// into four fire-rain droplets (0x434248).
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
const CLUSTER_AIR_STRIKE = 59

type Spot = { x: number; y: number; z: number }
interface Drawn {
  name: string
  x: number
  y: number
  z: number
  radius: number
  along: Spot
}

interface LobMesh {
  name: string
  x: number
  y: number
  z: number
  box: { min: Spot; max: Spot }
}

interface Debug {
  view(): string
  lobMeshes(): LobMesh[]
  paintLobs(live: boolean): void
  dropletFlame(): unknown[]
  camera(): Spot
  facing(): Spot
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

/** The frozen frame drawn with the airships — or the lobs' meshes — and
 * without, from six sides in turn, at a grid of pixels over where `at`
 * projects: the most pixels any one side saw change, of how many it looked
 * at. */
const withAndWithout = (
  page: Page,
  at: Spot,
  radius: number,
  paint: 'paintAirships' | 'paintLobs' = 'paintAirships'
): Promise<{ spots: number; changed: number }> =>
  page.evaluate(
    ({ at, radius, paint }) => {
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
        debug[paint](true)
        const lit = debug.pixelsFrom(eye, at, spots)
        debug[paint](false)
        const bare = debug.pixelsFrom(eye, at, spots)
        debug[paint](true)
        let changed = 0
        for (let i = 0; i < spots.length; i++) {
          const gap = Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
          if (gap > 30) changed++
        }
        if (best.spots === 0 || changed > best.changed) best = { spots: spots.length, changed }
      }
      return best
    },
    { at, radius, paint }
  )

/** Draw the airships, or leave them out of the picture. */
const paintAirships = (page: Page, live: boolean): Promise<void> =>
  page.evaluate((live) => (window as unknown as { pow: { debug: Debug } }).pow.debug.paintAirships(live), live)

/** Where the live camera stands, and how far off the line to `at` it looks,
 * radians. */
const liveLook = (page: Page, at: Spot): Promise<{ eye: Spot; off: number }> =>
  page.evaluate((at) => {
    const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
    const eye = debug.camera()
    const facing = debug.facing()
    const to = { x: at.x - eye.x, y: at.y - eye.y, z: at.z - eye.z }
    const length = Math.hypot(to.x, to.y, to.z)
    const cos = (facing.x * to.x + facing.y * to.y + facing.z * to.z) / length
    return { eye, off: Math.acos(Math.min(1, cos)) }
  }, at)

/** The frozen frame drawn from `eye` looking at `at`, with the airships and
 * without, at a grid of pixels round the middle of the picture: how many of
 * them it changes, of how many. */
const middleWithAndWithout = (page: Page, eye: Spot, at: Spot): Promise<{ spots: number; changed: number }> =>
  page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const { width, height } = debug.lensFrom(eye, at)
      const spots: [number, number][] = []
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) spots.push([Math.round(width / 2 + dx * 3), Math.round(height / 2 + dy * 3)])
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
      return { spots: spots.length, changed }
    },
    { eye, at }
  )

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('every map archive carries AIRSHIP1, WE_BOMB and WE_FIRB', () => {
  // exe: objects/vehicle-art.md — the airship's art is the map archive's own
  // entry for object 450 (0x45E3D3 → 0x4A6D00), and its bombs' row 390,
  // WE_BOMB, the same way (lib/game/ammo.ts, SPAWNED_MODELS); 59's fire
  // bombs' row 391 is WE_FIRB (objects/name-table.md).
  const maps = path.join(GAME_DIR, 'Maps')
  const archives = readdirSync(maps).filter((name) => /\.mad$/i.test(name))
  expect(archives).toHaveLength(61)
  for (const name of archives) {
    const names = parseArchive(readFileSync(path.join(maps, name))).entries.map((entry) => entry.name.toUpperCase())
    expect(names, name).toContain('AIRSHIP1.VTX')
    expect(names, name).toContain('WE_BOMB.VTX')
    expect(names, name).toContain('WE_FIRB.VTX')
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

  // exe: objects/airship-camera.md, 0x4705D1, 0x4705E0 — the sender hands the
  // camera the airship in mode 1, which turns to look straight at it
  // (0x4A11E0..0x4A1318). Read before the pause, whose own view is the map's.
  expect(await view(page)).toBe('strike')
  const live = await liveLook(page, (await airships(page))[0])
  expect(live.off, 'the camera looks straight at the airship').toBeLessThan(0.02)
  await pause(page, true)
  try {
    const [ship] = await airships(page)
    expect(ship.name).toBe('AIRSHIP1')
    // Its hull flat: it turns about the vertical only (0x4A95A0 with 0, a, 0).
    expect(Math.abs(ship.along.y)).toBeLessThan(1e-6)
    const seen = await withAndWithout(page, ship, ship.radius)
    expect(seen.changed, `pixels the airship changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
    // …in the middle of what the live camera saw (below).
    const middle = await middleWithAndWithout(page, live.eye, ship)
    expect(middle.changed, `middle pixels the airship changes, of ${middle.spots}`).toBe(middle.spots)
  } finally {
    await pause(page, false)
  }
  // …and the camera STANDS while the airship flies in: mode 1 writes no
  // position (0x4A11E0..0x4A1318), the seat being written once (0x470649).
  const [was] = await airships(page)
  const seat = (await liveLook(page, was)).eye
  await expect
    .poll(async () => {
      const [now] = await airships(page)
      return now === undefined ? 0 : Math.hypot(now.x - was.x, now.z - was.z)
    }, { timeout: 5000, message: 'the airship to fly on' })
    .toBeGreaterThan(was.radius)
  const later = await liveLook(page, (await airships(page))[0])
  expect(Math.hypot(later.eye.x - seat.x, later.eye.y - seat.y, later.eye.z - seat.z)).toBeLessThan(1e-3)
  expect(later.off, 'still turned onto the airship').toBeLessThan(0.02)

  // Over the target it lets its bombs go, a mortar's report each (0x49B6BD).
  await expect
    .poll(async () => (await sounds(page)).filter((sound) => sound === 'L_MORT').length, {
      timeout: 40_000,
      message: 'five bombs away'
    })
    .toBe(5)
  // exe: objects/airship-camera.md, 0x4341A5..0x434221 — the third bomb's
  // burst hands the camera a marker there in mode 2, the blast view
  // (lib/game/blastCamera.ts, `marker`; three/battle/blastWatch.ts).
  await expect.poll(() => view(page), { timeout: 20_000, message: 'mode 2 after the third bomb' }).toBe('blast')
  expect(app.errors()).toEqual([])
})

test('59: three fire bombs, drawn as WE_FIRB, burst with a bang into burning droplets', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(
    await page.evaluate(
      (skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill),
      CLUSTER_AIR_STRIKE
    )
  ).toBe(true)
  await tap(page, 'skills')
  await tap(page, 'skills')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, CLUSTER_AIR_STRIKE), '59 is not in the menu').toBe(true)
  // exe: weapons/targeting.md — byte map 0x493DC4 sends 59 to 0x493C29 too.
  await expect.poll(() => view(page), { timeout: 5000, message: 'the targeting view' }).toBe('target')
  const count = async (name: string): Promise<number> => (await sounds(page)).filter((one) => one === name).length
  const before = { mortar: await count('L_MORT'), bang: await count('E_1000P') }

  // One press (0x493F93), the whistle (0x469BC9), and at the clip's end the
  // airship (0x47CD59 → 0x470430(5, 2)).
  await tap(page, 'fire')
  await expect.poll(async () => (await sounds(page)).includes('P_WHISTL'), { timeout: 5000, message: 'P_WHISTL' }).toBe(true)
  await expect.poll(async () => (await airships(page)).length, { timeout: 10_000, message: 'an airship drawn' }).toBe(1)

  // Freeze on the first fire bomb drawn: it is in the air for eight to fifteen
  // frames (row 3: arming 3, fuse 5, `rand() & 7`), so the page watches for it.
  const caught = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const { debug, battle } = (window as unknown as { pow: { debug: Debug; battle: { pause(on: boolean): boolean } } }).pow
        const deadline = performance.now() + 40_000
        const sample = (): void => {
          if (debug.lobMeshes().some((mesh) => mesh.name === 'WE_FIRB')) {
            battle.pause(true)
            resolve('caught')
          } else if (performance.now() >= deadline) resolve('no WE_FIRB drawn in forty seconds')
          else requestAnimationFrame(sample)
        }
        sample()
      })
  )
  expect(caught).toBe('caught')
  try {
    const bomb = (await page.evaluate(() =>
      (window as unknown as { pow: { debug: Debug } }).pow.debug.lobMeshes()
    )).find((mesh) => mesh.name === 'WE_FIRB')
    if (bomb === undefined) throw new Error('the fire bomb went while the battle was paused')
    const radius = Math.max(bomb.box.max.x - bomb.box.min.x, bomb.box.max.y - bomb.box.min.y, bomb.box.max.z - bomb.box.min.z) / 2
    // A PAINT check (docs/testing.md): the frozen frame with the lobs' meshes
    // and without differs where the fire bomb projects. It is let go 32 under
    // the airship's hull (0x49B391..0x49B393), so the airship is taken out of both
    // pictures: from beside the bomb it would stand in front of it.
    await paintAirships(page, false)
    const seen = await withAndWithout(page, bomb, radius, 'paintLobs')
    expect(seen.changed, `pixels the fire bomb changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
  } finally {
    await paintAirships(page, true)
    await pause(page, false)
  }

  // Three away, a mortar's report each (0x49B489 → 0x49B6BD), and three
  // bangs, each fire bomb's E_1000P as it bursts (0x43425C..0x434270).
  await expect
    .poll(async () => (await count('L_MORT')) - before.mortar, { timeout: 40_000, message: 'three fire bombs away' })
    .toBe(3)
  await expect
    .poll(async () => (await count('E_1000P')) - before.bang, { timeout: 10_000, message: 'three fire bombs burst' })
    .toBe(3)
  // …and what they let go burns: the droplets' flame, effect 0x23
  // (effects/fire-rain-flame.md; its paint check is e2e/002/droplet-flame.spec.ts).
  await expect
    .poll(
      () => page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.dropletFlame().length),
      { timeout: 5000, message: 'the droplets burning' }
    )
    .toBeGreaterThan(0)
  expect(app.errors()).toEqual([])
})
