// PHASE 001 (frame) — the debrief's spinning tokens, read off the CANVAS.
//
// The page is drawn twice at one angle, with its tokens and without, and what
// changed is where the tokens were painted. Each painted box is held to the
// exe's own projection of the PROPOINT model's vertices: the model as the file
// has it (Chars/PROPOINT.MAD), turned by the draw's matrix (0x480BC0), stood
// where the page's calls stand it (0x484C06, 0x484C52, 0x484D05), seen by the
// page's camera — 50 up, looking along +z, focal length the screen's height
// (0x481BB0; `_d3d.dll` 0x10008205..0x10008253) — `debrief/token.md`.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { GAME_DIR } from '../launch'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import { halfTurned, tokenRows, turned } from '../../src/renderer/src/three/tokenTurn'
import type { Direction } from '../../src/renderer/src/three/objectLight'

type Box = { left: number; top: number; right: number; bottom: number }
type Pixel = { x: number; y: number; under: number[]; over: number[] }
/** The page's debug surface, as far as this spec reaches into it (input/pow.ts). */
type Pow = {
  debrief?: { open(position: number, earned: number): Promise<void>; paint(angle: number, tokens: boolean, rows: boolean): void; close(): void }
}

/** The model's corners, as the file has them. */
const CORNERS = ((): Direction[] => {
  const data = readFileSync(path.join(GAME_DIR, 'Chars', 'PROPOINT.MAD'))
  const { entries } = parseArchive(data)
  const slice = (ext: string): Uint8Array => {
    const entry = entries.find((one) => one.name.toLowerCase() === `propoint${ext}`)
    if (!entry) throw new Error(`no propoint${ext}`)
    return data.subarray(entry.offset, entry.offset + entry.size)
  }
  const model = parseModel(slice('.vtx'), slice('.no2'), slice('.fac'))
  const corners: Direction[] = []
  for (let at = 0; at < model.positions.length; at += 3) {
    corners.push([model.positions[at], model.positions[at + 1], model.positions[at + 2]])
  }
  return corners
})()

/** The 640×480 page's centre and focal length (debrief/token.md § The camera). */
const CX = 320
const CY = 240
const F = 480
const EYE = 50

/** Where a world point lands on the page: sx = cx + f·x/z, sy = cy − f·y/z. */
const project = (x: number, y: number, z: number): [number, number] => [
  CX + (F * x) / z,
  CY - (F * (y - EYE)) / z
]

/** The exe's box for a token at (x, y, z) turned to `angle`. */
const boxOf = (spot: { x: number; y: number; z: number }, angle: number): Box => {
  const rows = tokenRows(angle)
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const corner of CORNERS) {
    const [x, y, z] = turned(halfTurned(corner), rows)
    const [sx, sy] = project(spot.x + x, spot.y + y, spot.z + z)
    box.left = Math.min(box.left, sx)
    box.right = Math.max(box.right, sx)
    box.top = Math.min(box.top, sy)
    box.bottom = Math.max(box.bottom, sy)
  }
  return box
}

// exe: 0x484C06, 0x484C52; 0x484D05 with n = 2 — x = 1950 ∓ 375.
const FINISHING = { x: 1950, y: 700, z: 7000 }
const SURVIVAL = { x: 1950, y: -500, z: 7000 }
const ROW = [
  { x: 1575, y: -1700, z: 7000 },
  { x: 2325, y: -1700, z: 7000 }
]

/** A position whose level holds two special bonuses (0x4D3560: 16..20)… */
const TWO_BONUSES = 16
/** …and one whose level holds one (9..15). */
const ONE_BONUS = 9
// exe: 0x484D05 with n = 1 — the lone token stands at x 1950.
const LONE = { x: 1950, y: -1700, z: 7000 }

/** BAY's position (the order at 0x4D17F0, `army/notes.md`), one bonus too. */
const BAY = 15

/** The box around both. */
const union = (a: Box, b: Box): Box => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom)
})

/**
 * Draw the page at `angle` without its tokens and with them, and inside each of
 * `boxes` (grown by a margin) return the box of the pixels that changed, and
 * every changed pixel's colour with and without.
 */
async function painted(
  page: Page,
  angle: number,
  boxes: Box[]
): Promise<{ box: Box | null; pixels: Pixel[] }[]> {
  return page.evaluate(
    ({ angle, boxes }) => {
      const pow = (window as unknown as { pow: Pow }).pow
      const debrief = pow.debrief
      if (!debrief) throw new Error('no pow.debrief')
      const canvas = document.getElementById('debrief-screen') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no 2d context')
      // measured: the same bare page reads back otherwise, by up to 15 a channel, once
      // within the first two reads after it opens, and the same from then on. Both
      // pictures are taken past that.
      for (let warm = 0; warm < 2; warm++) {
        debrief.paint(angle, false, true)
        context.getImageData(0, 0, canvas.width, canvas.height)
      }
      debrief.paint(angle, false, true)
      const under = context.getImageData(0, 0, canvas.width, canvas.height).data
      debrief.paint(angle, true, true)
      const over = context.getImageData(0, 0, canvas.width, canvas.height).data
      return boxes.map((wanted) => {
        let box: { left: number; top: number; right: number; bottom: number } | null = null
        const pixels: { x: number; y: number; under: number[]; over: number[] }[] = []
        for (let y = Math.floor(wanted.top) - 6; y <= Math.ceil(wanted.bottom) + 6; y++) {
          for (let x = Math.floor(wanted.left) - 6; x <= Math.ceil(wanted.right) + 6; x++) {
            const at = (y * canvas.width + x) * 4
            const a = [under[at], under[at + 1], under[at + 2]]
            const b = [over[at], over[at + 1], over[at + 2]]
            if (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]) continue
            pixels.push({ x, y, under: a, over: b })
            box = box
              ? {
                  left: Math.min(box.left, x),
                  top: Math.min(box.top, y),
                  right: Math.max(box.right, x + 1),
                  bottom: Math.max(box.bottom, y + 1)
                }
              : { left: x, top: y, right: x + 1, bottom: y + 1 }
          }
        }
        return { box, pixels }
      })
    },
    { angle, boxes }
  )
}


test('the tokens stand where the exe projects them, about 53 px tall', async ({ app }) => {
  const { page } = app
  await page.evaluate(
    (position) => (window as unknown as { pow: Pow }).pow.debrief?.open(position, 2),
    TWO_BONUSES
  )
  await expect(page.locator('#debrief')).toBeVisible()

  // The centres the issue names: the page's calls through the page's camera.
  // exe: debrief/token.md § The camera — (454, 195), (454, 278), row at y 360
  // and 51.4 px apart.
  expect(project(FINISHING.x, FINISHING.y, FINISHING.z).map(Math.round)).toEqual([454, 195])
  expect(project(SURVIVAL.x, SURVIVAL.y, SURVIVAL.z).map(Math.round)).toEqual([454, 278])
  expect(project(ROW[0].x, ROW[0].y, ROW[0].z)[1]).toBeCloseTo(360, 5)
  expect(project(ROW[1].x, 0, 7000)[0] - project(ROW[0].x, 0, 7000)[0]).toBeCloseTo(51.43, 2)

  // The row's two tokens are each wider than the 51.4 px between them, so
  // they touch at every angle and are boxed together.
  for (const angle of [0, 0x400, 0x900]) {
    const wanted = [
      boxOf(FINISHING, angle),
      boxOf(SURVIVAL, angle),
      union(boxOf(ROW[0], angle), boxOf(ROW[1], angle))
    ]
    const seen = await painted(page, angle, wanted)
    seen.forEach(({ box }, index) => {
      const want = wanted[index]
      expect(box, `box ${index} at angle ${angle} is painted`).not.toBeNull()
      if (!box) return
      // A pixel is painted when its centre is inside: a box edge is within a
      // pixel and a half of the projected one.
      for (const side of ['left', 'top', 'right', 'bottom'] as const) {
        expect(Math.abs(box[side] - want[side]), `box ${index} ${side} at angle ${angle}`).toBeLessThanOrEqual(1.5)
      }
      // exe: debrief/token.md § Size — about 53 px tall (766 units at z 7000),
      // a few more where the perspective of the low row stretches it, and up
      // to 75 across.
      expect(box.bottom - box.top).toBeGreaterThanOrEqual(50)
      expect(box.bottom - box.top).toBeLessThanOrEqual(60)
      if (index < 2) expect(box.right - box.left).toBeLessThanOrEqual(75)
    })
  }
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.close())
})

test("BAY's special token is lit with nothing picked up", async ({ app }) => {
  const { page } = app
  const angle = 0x300
  const token = async (position: number, earned: number): Promise<Pixel[]> => {
    await page.evaluate(
      ({ position, earned }) =>
        (window as unknown as { pow: Pow }).pow.debrief?.open(position, earned),
      { position, earned }
    )
    const [seen] = await painted(page, angle, [boxOf(LONE, angle)])
    return seen.pixels
  }
  const lit = await token(ONE_BONUS, 1)
  const dim = await token(ONE_BONUS, 0)
  const bay = await token(BAY, 0)
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.close())

  // exe: debrief/notes.md § The award, 0x484846 — BAY's sum starts at one, so
  // the first token of its row is earned (0x484CEB) whoever took what.
  expect(lit.length).toBeGreaterThan(100)
  expect(dim).not.toEqual(lit)
  expect(bay).toEqual(lit)
})

test("#1669 R4: BAY won with its PROMOTION POINT taken shows one token, lit", async ({ app }) => {
  const { page } = app
  const angle = 0x300
  /** Every pixel of the row's height the tokens paint, across the page. */
  const row = async (position: number, tally: number): Promise<Pixel[]> => {
    await page.evaluate(
      ({ position, tally }) =>
        (window as unknown as { pow: Pow }).pow.debrief?.open(position, tally),
      { position, tally }
    )
    const lone = boxOf(LONE, angle)
    const [seen] = await painted(page, angle, [{ ...lone, left: 200, right: 630 }])
    return seen.pixels
  }
  const one = await row(ONE_BONUS, 1)
  const bay = await row(BAY, 1)
  await page.locator('#debrief-screen').screenshot({ path: 'test-results/debrief-token/bay-point-taken.png' })
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.close())

  // exe: debrief/token.md, 0x484D05, 0x484D0E — the row is as long as the level's own
  // count (0x4D3560), 1 on BAY, though the free one and the point make two earned.
  expect(one.length).toBeGreaterThan(100)
  expect(bay).toEqual(one)
})

test("#732 R1: BAY's free token is see-through once its roof took a medal back", async ({ app }) => {
  const { page } = app
  const angle = 0x300
  const token = async (position: number, tally: number): Promise<Pixel[]> => {
    await page.evaluate(
      ({ position, tally }) =>
        (window as unknown as { pow: Pow }).pow.debrief?.open(position, tally),
      { position, tally }
    )
    const [seen] = await painted(page, angle, [boxOf(LONE, angle)])
    return seen.pixels
  }
  const dim = await token(ONE_BONUS, 0)
  const lit = await token(BAY, 0)
  const takenBack = await token(BAY, -1)
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.close())

  // exe: debrief/notes.md § The award — 0x484846 seeds BAY's sum with 1 and
  // 0x48488B adds the five tallies as signed words, the roof's −1 among them
  // (script/notes.md, 0x4AA3B0): the sum is 0, so the row's one token is
  // unearned (`collected <= i`, debrief/token.md, 0x484CEB).
  expect(lit).not.toEqual(dim)
  expect(takenBack).toEqual(dim)
})

test('an unearned special token is see-through, its colours unchanged', async ({ app }) => {
  const { page } = app
  const open = (earned: number): Promise<void> =>
    page.evaluate(
      ({ position, earned }) =>
        (window as unknown as { pow: Pow }).pow.debrief?.open(position, earned),
      { position: ONE_BONUS, earned }
    )
  const angle = 0x300
  const wanted = [boxOf(LONE, angle)]

  await open(1)
  const [solid] = await painted(page, angle, wanted)
  await open(0)
  const [dim] = await painted(page, angle, wanted)
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.close())

  // The same pixels change, and each moves 100/255 of the way from the page to
  // the solid token's colour: alpha, not a darker colour.
  // exe: 0x480C84..0x480CA0 writes 100; _d3d.dll 0x10008303 puts it in the
  // vertex colour's alpha byte. That the byte blends is the remake's choice:
  // the original's blend state on this draw is unread
  // (debrief/token.md § What is still open, senyaak/pigs-disasm#739).
  expect(dim.box).not.toBeNull()
  expect(solid.box).not.toBeNull()
  if (!dim.box || !solid.box) return
  for (const side of ['left', 'top', 'right', 'bottom'] as const) {
    expect(Math.abs(dim.box[side] - solid.box[side]), side).toBeLessThanOrEqual(1)
  }
  const solidAt = new Map(solid.pixels.map((pixel) => [`${pixel.x},${pixel.y}`, pixel]))
  const ratios: number[] = []
  dim.pixels.forEach((pixel) => {
    const full = solidAt.get(`${pixel.x},${pixel.y}`)
    if (!full) return
    for (let channel = 0; channel < 3; channel++) {
      const swing = full.over[channel] - full.under[channel]
      if (Math.abs(swing) < 60) continue
      ratios.push((pixel.over[channel] - pixel.under[channel]) / swing)
    }
  })
  expect(ratios.length).toBeGreaterThan(100)
  ratios.sort((a, b) => a - b)
  const median = ratios[Math.floor(ratios.length / 2)]
  expect(median).toBeGreaterThan(100 / 255 - 0.03)
  expect(median).toBeLessThan(100 / 255 + 0.03)
})
