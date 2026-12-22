// PHASE 002 — the mark over a projectile, on the canvas (docs/testing.md: a
// debug read is not a paint check): a white "!" over a laid mine, a countdown
// over a thrown grenade, one size near and far, hung off the point 100 units
// over the projectile's centre, and covered by a pig that stands in front of that point.
//
// exe: weapons/fire/mark-over-projectile.md — 0x45E110 prints "!" in state 3
// (0x45E299) and `(fuse − timer) / 25 + 1` in state 1 (0x45E2D5); afDrawText's
// projected arm builds the glyph in screen pixels, 24 of the 480 lines tall, the
// pen 8 above the anchor's projection (dll 0x1000DE2C), depth-tested against the
// scene.
//
// Each look is drawn twice over one frozen frame through `pixelsFrom`, with the
// marks and without, and what changed is the mark.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, holding, press, release, tap, warp, weaponOut } from '../controller'
import { openBattle } from '../load'

const GRENADE = 19
const MINE = 35
const TNT = 37
/** A dark map, so the white of the glyph stands out against all of it — over
 * CAMP's snow white adds nothing (e2e/002/fuse.spec.ts says the same of light). */
const DARK_GROUND = 'TRENCH'

interface Spot {
  x: number
  y: number
  z: number
}

interface Mark extends Spot {
  text: string
}

interface Seen {
  /** Screen pixels per line of the 480-line battle screen. */
  k: number
  /** Where the anchor projects, canvas pixels. */
  cx: number
  cy: number
  /** Pixels the marks changed in the window round the anchor. */
  changed: number
  /** …and the box they fill, or null for none. */
  box: { left: number; top: number; right: number; bottom: number } | null
  /** How many of them the mark made BRIGHTER by a good deal: its white body. */
  brighter: number
}

const marks = (page: Page): Promise<Mark[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.marks()
  })

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

/**
 * The frozen frame looked at from `eye` towards `at`, drawn with the marks and
 * without, and what the marks changed in a window round where `at` projects.
 * `pig` is whether the acting pig is drawn.
 */
const lookAt = (page: Page, eye: Spot, at: Spot, pig = true): Promise<Seen> =>
  page.evaluate(
    ({ eye, at, pig }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const clip = through(projection, through(view, [at.x, at.y, at.z, 1]))
      const cx = ((clip[0] / clip[3] + 1) / 2) * width
      const cy = ((1 - clip[1] / clip[3]) / 2) * height
      const k = height / 480
      const spots: [number, number][] = []
      const x0 = Math.floor(cx - 24 * k)
      const y0 = Math.floor(cy - 24 * k)
      const x1 = Math.ceil(cx + 24 * k)
      const y1 = Math.ceil(cy + 32 * k)
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) spots.push([x, y])
      debug.paintActing(pig)
      debug.paintMarks(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintMarks(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintMarks(true)
      debug.paintActing(true)
      let changed = 0
      let brighter = 0
      let box: { left: number; top: number; right: number; bottom: number } | null = null
      for (let i = 0; i < spots.length; i++) {
        const gap =
          Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
        if (gap <= 30) continue
        changed++
        if (lit[i][0] + lit[i][1] + lit[i][2] > bare[i][0] + bare[i][1] + bare[i][2] + 120) brighter++
        const [x, y] = spots[i]
        box =
          box === null
            ? { left: x, top: y, right: x, bottom: y }
            : {
                left: Math.min(box.left, x),
                top: Math.min(box.top, y),
                right: Math.max(box.right, x),
                bottom: Math.max(box.bottom, y)
              }
      }
      return { k, cx, cy, changed, box, brighter }
    },
    { eye, at, pig }
  )

/** A look at `at` from `distance` above it, a little beyond it from the
 * acting pig, so the pig is behind the mark rather than in front of it.
 * World space: the battle's root is a half turn about x, so a game z is a world
 * −z (docs/facts/space-and-scale.md). */
const fromBeyond = async (page: Page, at: Spot, distance: number): Promise<Spot> => {
  const pig = await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.currentPig()
  })
  const away = { x: at.x - pig.x, z: at.z + pig.z }
  const length = Math.hypot(away.x, away.z) || 1
  // Steeply from above: the mark is a card standing at its anchor's depth,
  // square to the view, and a low look puts the rise of the ground in front of
  // its lower half — which hides it, as it should (the cover test below).
  // From above the card lies over the ground instead.
  const flat = distance * 0.25
  return {
    x: at.x + (away.x / length) * flat,
    y: at.y + distance,
    z: at.z + (away.z / length) * flat
  }
}

/** The mark sits where afDrawText puts it: its top edge 8 lines above the
 * anchor's projection, its left edge on it, 24 lines tall and `wide` lines wide
 * at most — what it changed lies inside that box, give or take a pixel. */
const insideTheGlyph = (seen: Seen, wide: number): void => {
  expect(seen.box, 'the mark changed something').not.toBeNull()
  if (seen.box === null) return
  const slack = 1.5
  expect(seen.box.top).toBeGreaterThanOrEqual(seen.cy - 8 * seen.k - slack)
  expect(seen.box.bottom).toBeLessThanOrEqual(seen.cy + 16 * seen.k + slack)
  expect(seen.box.left).toBeGreaterThanOrEqual(seen.cx - slack)
  expect(seen.box.right).toBeLessThanOrEqual(seen.cx + wide * seen.k + slack)
}

test('R1, R4: a laid mine wears a white "!", one size near and far', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page, DARK_GROUND)
  await beginTurn(page)
  expect(await give(page, MINE)).toBe(true)
  await expect.poll(() => holding(page), { message: 'the mine in hand' }).toBe(MINE)
  await weaponOut(page)
  await tap(page, 'fire')
  // exe: 0x4369C6 — the "!" a second after the mine goes down. The turn ends
  // four seconds after the lay (lib/game/spend.ts) and the mine plants then,
  // so it is caught and frozen as soon as it is up.
  await expect
    .poll(async () => (await marks(page)).map((one) => one.text), {
      timeout: 10_000,
      intervals: [50],
      message: 'a "!" over the laid mine'
    })
    .toEqual(['!'])
  await pause(page, true)
  try {
    const [mark] = await marks(page)
    const near = await lookAt(page, await fromBeyond(page, mark, 250), mark)
    const far = await lookAt(page, await fromBeyond(page, mark, 1000), mark)
    for (const seen of [near, far]) {
      // SMALL's "!" is 4 wide (FEText/SMALL.tab, the note's script).
      insideTheGlyph(seen, 4)
      expect(seen.brighter, 'a white body').toBeGreaterThan(0)
    }
    // One size: four times as far, the same glyph. Its extent in the view, give
    // or take a pixel of where it falls on the grid.
    if (near.box === null || far.box === null) throw new Error('no mark drawn')
    expect(Math.abs(near.box.bottom - near.box.top - (far.box.bottom - far.box.top))).toBeLessThanOrEqual(2)
    expect(near.box.bottom - near.box.top, 'most of 24 lines tall').toBeGreaterThan(12 * near.k)
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})

test('R2: a thrown grenade wears its countdown', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page, DARK_GROUND)
  await beginTurn(page)
  expect(await give(page, GRENADE)).toBe(true)
  await expect.poll(() => holding(page)).toBe(GRENADE)
  await weaponOut(page)
  await press(page, 'fire')
  try {
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const { pow } = window
            if (!pow || !pow.debug) throw new Error('no battle scene is up')
            return pow.debug.charging() ?? 0
          }),
        { timeout: 4000 }
      )
      .toBeGreaterThan(0.3)
  } finally {
    await release(page, 'fire')
  }
  // exe: 0x45E2D5 — 7 down to 1 over the grenade's 150-frame fuse.
  await expect
    .poll(async () => (await marks(page)).map((one) => one.text), { timeout: 5000, intervals: [50] })
    .toEqual([expect.stringMatching(/^[1-7]$/)])
  await pause(page, true)
  try {
    const [mark] = await marks(page)
    const seen = await lookAt(page, await fromBeyond(page, mark, 400), mark)
    // A digit is 5 to 8 wide (FEText/SMALL.tab).
    insideTheGlyph(seen, 8)
    expect(seen.brighter, 'a white body').toBeGreaterThan(0)
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})

test('R4: a pig standing in front of the point covers the mark', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page, DARK_GROUND)
  // Square on to the world's axes, so the look behind the pig is easy to aim.
  const start = await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.currentPig()
  })
  await warp(page, start.x, start.z, 0)
  await beginTurn(page)
  expect(await give(page, TNT)).toBe(true)
  await expect.poll(() => holding(page)).toBe(TNT)
  await weaponOut(page)
  await tap(page, 'fire')
  // TNT counts 6 down to 1 after its fifty frames of arming (lib/game/grenade.ts).
  await expect
    .poll(async () => (await marks(page)).map((one) => one.text), { timeout: 10_000, intervals: [100] })
    .toEqual([expect.stringMatching(/^[1-6]$/)])
  await pause(page, true)
  try {
    const [mark] = await marks(page)
    const pig = await page.evaluate(() => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return pow.debug.currentPig()
    })
    // From behind the pig, at its middle, through it to the point over the charge
    // it laid in front of itself (world z is −game z).
    const ahead = { x: mark.x - pig.x, z: mark.z + pig.z }
    const length = Math.hypot(ahead.x, ahead.z) || 1
    const eye = {
      x: pig.x - (ahead.x / length) * 400,
      y: mark.y + 150,
      z: -pig.z - (ahead.z / length) * 400
    }
    const hidden = await lookAt(page, eye, mark, true)
    const open = await lookAt(page, eye, mark, false)
    // Without the pig the mark is there, clear of the stick it hangs over
    // (docs/facts/weapons/projectile-mark.md); with it, the pig's body covers it.
    expect(open.changed, 'the mark, with nothing in front of it').toBeGreaterThan(20)
    expect(hidden.changed, 'the mark, behind the pig').toBeLessThan(open.changed / 10)
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})
