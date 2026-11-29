// PHASE 002 — the two LAUNCHERS are drawn in the pig's hand: `rocklau` for the
// rocket, the guided missile and the homing missile, `grenlau` for the grenade
// launcher.
//
// exe: weapons/hand-models.md — the hand model is `[0x51BC04 + 4 * model]`
// (the draw at 0x440D5F, no bound), and the loader 0x4863C1..0x4864AD fills
// 29 slots, one per model triple of `Chars/WEAPONS.MAD`. Skill record +0x0C is
// 29 for 15, 16 and 34 and 28 for 30, and the 29th and 28th triples are
// `rocklau` and `grenlau` (measured: weapons/hand-models.py). Both hang on
// bone 5, like the rifle (weapons/notes.md, "Where a held model hangs").
//
// Read off the DRAWN node, and then on the canvas (docs/testing.md: a debug
// read is not a paint check): the same frozen frame drawn with the held mesh
// and without it, from close by, must differ where the mesh projects.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { beginTurn, holding } from '../controller'
import { openBattle } from '../load'
import { parseArchive } from '../../src/lib/formats/mad'

const ROCKET = 15
const GRENADE_LAUNCHER = 30
/** The hand: the bone `afDrawAnimModel` copies the weapon's matrix from
 * (three/heldWeapon.ts, exe 0x440D55). */
const HAND = 5

interface Held {
  name: string
  x: number
  y: number
  z: number
  radius: number
  bone: number
}

type Spot = { x: number; y: number; z: number }

interface Debug {
  heldWeapon(): Held | null
  paintHeld(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): [number, number, number][]
}

test('Chars/WEAPONS.MAD holds 29 models, and the 28th and 29th are the launchers', () => {
  // measured: weapons/hand-models.py — 87 directory entries, 29 VTX/NO2/FAC
  // triples, and the loader 0x4863C1..0x4864AD stores exactly 29 of them.
  const models = parseArchive(readFileSync(path.join(GAME_DIR, 'Chars', 'WEAPONS.MAD')))
    .entries.filter((entry) => /\.vtx$/i.test(entry.name))
    .map((entry) => entry.name.replace(/\.vtx$/i, ''))
  expect(models).toHaveLength(29)
  expect(models[27], 'slot 28, 0x51BC74').toBe('grenlau')
  expect(models[28], 'slot 29, 0x51BC78').toBe('rocklau')
})

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate(
    (s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s),
    skill
  )

const heldWeapon = (page: Page): Promise<Held | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.heldWeapon())

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: { battle: { pause(on: boolean): boolean } } }).pow.battle.pause(wanted)
  }, wanted)

/**
 * The frozen frame drawn with the held mesh and without it, from six sides of
 * it in turn — the pig's own body hides it from some of them — at a grid of
 * pixels across where its bounds project. The most pixels any one side saw
 * change, of how many it looked at.
 */
const withAndWithout = (page: Page): Promise<{ spots: number; changed: number }> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
    const held = debug.heldWeapon()
    if (!held) throw new Error('nothing in the hand to paint')
    const at = { x: held.x, y: held.y, z: held.z }
    const distance = held.radius * 4 + 60
    const through = (m: number[], v: number[]): number[] =>
      [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
    let best = { spots: 0, changed: 0 }
    for (let side = 0; side < 6; side++) {
      const turn = (side / 6) * 2 * Math.PI
      const eye = {
        x: at.x + Math.cos(turn) * distance,
        y: at.y + distance * 0.4,
        z: at.z + Math.sin(turn) * distance
      }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const toPixel = (point: number[]): [number, number] => {
        const clip = through(projection, through(view, [...point, 1]))
        return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
      }
      const [cx, cy] = toPixel([at.x, at.y, at.z])
      const [, top] = toPixel([at.x, at.y + held.radius, at.z])
      // Half the bounds' projected radius each way: inside the sphere, where a
      // launcher's tube is most likely to be.
      const reach = Math.max(4, Math.abs(cy - top) / 2)
      const spots: [number, number][] = []
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const x = Math.round(cx + (dx / 4) * reach)
          const y = Math.round(cy + (dy / 4) * reach)
          if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
        }
      }
      debug.paintHeld(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintHeld(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintHeld(true)
      let changed = 0
      for (let i = 0; i < spots.length; i++) {
        const gap =
          Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
        if (gap > 30) changed++
      }
      if (best.spots === 0 || changed > best.changed) best = { spots: spots.length, changed }
    }
    return best
  })

/** Put `skill` in the acting pig's hand and check what is drawn there. */
const drawnInHand = async (page: Page, skill: number, model: string): Promise<void> => {
  expect(await give(page, skill)).toBe(true)
  await expect.poll(() => holding(page)).toBe(skill)
  // The model loads on first use; until it lands the hand is empty.
  await expect
    .poll(
      async () => {
        const held = await heldWeapon(page)
        return held === null ? null : held.name
      },
      { message: `${model} in the hand` }
    )
    .toBe(model)
  await pause(page, true)
  try {
    const held = await heldWeapon(page)
    if (held === null) throw new Error(`the hand emptied once paused, holding ${skill}`)
    // The NODE's own name and the bone it hangs off — what the scene wears.
    expect(held.name).toBe(model)
    expect(held.bone, 'hangs off the hand').toBe(HAND)
    // …and it is on the CANVAS: a launcher a hundred-odd model units long, a
    // few dozen pixels across from this close, changes a good share of the
    // grid laid over it from at least one side.
    const seen = await withAndWithout(page)
    expect(seen.changed, `pixels the held mesh changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 8)
  } finally {
    await pause(page, false)
  }
}

test('the rocket launcher and the grenade launcher are drawn in the hand', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page)
  await beginTurn(page)

  // 15 ROCKET — and 16 and 34 hold the same model (record +0x0C is 29 for all
  // three, weapons/missiles.md).
  await drawnInHand(page, ROCKET, 'rocklau')
  // 30 GRENADE LAUNCHER (record +0x0C is 28, weapons/fire/fire-table-sized.md § 30).
  await drawnInHand(page, GRENADE_LAUNCHER, 'grenlau')

  expect(app.errors()).toEqual([])
})
