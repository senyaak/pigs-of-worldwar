// WHAT AN EFFECT PARTICLE ADDS TO THE PICTURE, worked out from its art and the draw's law:
// the puffs of `EXPLTIMS.MAD`, read out of the player's own installation, or the soft blob
// that stands for them until #1568 (three/softBlob.ts). A paint check holds the canvas to it, texel by texel,
// so a puff in any other image is off by dozens.
//
// exe: effects/particle-sprite.md in the disasm repo — a square facing the screen at its
// centre's one depth, a whole and even number of pixels a side (0x1000F1B4..0x1000F2BE),
// each texel times the particle's colour, added whole (0x1000ECD3), no fog; the colour by
// 0x489CD7..0x489D90. One hides, transparent texels and all, what is on a farther value
// of the depth buffer and is drawn after it (§ What a square hides).
//
// The sum is right while a particle is young and dim ones are few: the card rounds each
// one to a byte as it lays it.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { Page } from '@playwright/test'

import { parseArchive } from '../src/lib/formats/mad'
import { parseTim } from '../src/lib/formats/tim'
import { EXPLTIMS_ARCHIVE } from '../src/lib/game/explTims'
import { GAME_DIR } from './launch'

export type Rgb = [number, number, number]
export type Pixel = [number, number]

export interface Spot {
  x: number
  y: number
  z: number
}

export interface Puff {
  name: string
  width: number
  height: number
  rgba: Uint8Array
}

/** The entries of the digits 0 to 9. */
export type DigitEntry = 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13

/** Entry `n` of the archive, as the repo's reader decodes it (exe: library/notes.md
 * § `expltims.mad`): 0 is `ptp0`, 1 is `ptp1`, 3 the heart and 4..13 the digits. */
export const puffArt = (n: 0 | 1 | 3 | DigitEntry): Puff => {
  const data = readFileSync(path.join(GAME_DIR, EXPLTIMS_ARCHIVE))
  const entry = parseArchive(data).entries[n]
  return { name: entry.name, ...parseTim(data.subarray(entry.offset, entry.offset + entry.size)) }
}

/** A particle on the screen: where it stands, world space (Y up), how wide it is, the
 * colour it is drawn in, 0..1 a channel, and what it wears. */
export interface LitPuff extends Spot {
  width: number
  colour: Rgb
  art: Puff
}

/** The colour the draw makes of five-bit `colour` at brightness a10 and `age`, 0..1 a
 * channel (exe: 0x489CD7..0x489D90). */
export const drawnColour = (colour: Rgb, brightness: number, age: number): Rgb =>
  colour.map((c) => ((c * ((brightness * (100 - age)) >> 4)) >> 4) / 255) as Rgb

/** Take the snow and the rain off the picture for the rest of the battle. The flakes are
 * drawn after the squares far from the eye, which cut those behind them (exe:
 * sky/snow-rain.md § The depth, effects/particle-sprite.md § What a square hides), so a look
 * with an effect and one without differ by the flakes too. */
export const noWeather = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    pow.debug.paintWeather(false)
  })

export interface Lens {
  view: number[]
  projection: number[]
  width: number
  height: number
}

/** What the image gives at a place on its square, 0..1 from the top left, 0..255 a
 * channel: linear between texel centres, the square's edges half a texel inside the
 * image's (exe: dll 0x10006521, 0x1000EED2..0x1000EF39). */
function texelAt({ width, height, rgba }: Puff, across: number, down: number): Rgb {
  const x = across * (width - 1)
  const y = down * (height - 1)
  const [x0, y0] = [Math.floor(x), Math.floor(y)]
  const [fx, fy] = [x - x0, y - y0]
  const at = (col: number, row: number, c: number): number =>
    rgba[(Math.min(row, height - 1) * width + Math.min(col, width - 1)) * 4 + c]
  return [0, 1, 2].map(
    (c) =>
      (at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx) * (1 - fy) +
      (at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx) * fy
  ) as Rgb
}

/** A puff's square in one view: its left and top edge and its side, whole pixels, and its
 * depth, a whole number of the buffer's steps. */
export interface PuffSquare {
  puff: LitPuff
  left: number
  top: number
  side: number
  step: number
}

/** The squares of `puffs`, given in the order they are filed, in the order they are drawn:
 * by their bucket of the sort list, 8 units deep and a hundred nearer than they stand (exe:
 * 0x10009193..0x100091A7), far to near, and the last filed first in it (0x1000926A). */
export function squaresOf(puffs: readonly LitPuff[], { view, projection, width, height }: Lens): PuffSquare[] {
  return puffs
    .map((puff, place) => {
      const [cx, cy, cz] = [0, 1, 2].map(
        (row) => view[row] * puff.x + view[row + 4] * puff.y + view[row + 8] * puff.z + view[row + 12]
      )
      const depth = -cz
      // The size over the depth, cut, and its half cut again; the centre's pixel cut from
      // the top left (exe: 0x1000F1B4..0x1000F2BE, 0x1000F177, 0x1000F19C).
      const half = depth > 0 ? Math.floor(Math.floor((puff.width * height) / depth) / 2) : 0
      const across = Math.floor((((projection[0] * cx) / depth - projection[8] + 1) / 2) * width)
      const down = Math.floor(((1 - (projection[5] * cy) / depth + projection[9]) / 2) * height)
      const bucket = Math.max(0, Math.floor(Math.floor(depth) / 8) - 100)
      // z is the depth × 2e-6 in 16 bits (exe: library/coplanar-faces.md § Depth).
      const step = Math.round(depth * 2e-6 * 0xffff)
      return { puff, left: across - half, top: down - half, side: 2 * half, step, bucket, place }
    })
    .filter(({ side }) => side > 0)
    .sort((a, b) => b.bucket - a.bucket || b.place - a.place)
}

/** The light the squares should add to the pixel at `x`, `y`: each one's texel times its
 * colour, a whole byte at a time, as each is blended in turn, where no nearer one was drawn
 * before it. With `upperOnly`, null where a puff shows its LOWER half: there the ground may
 * stand in front of it. */
export function lightAt(squares: readonly PuffSquare[], [x, y]: Pixel, upperOnly = false): Rgb | null {
  const light: Rgb = [0, 0, 0]
  let nearest = Infinity
  for (const { puff, left, top, side, step } of squares) {
    const across = (x + 0.5 - left) / side
    const down = (y + 0.5 - top) / side
    if (across < 0 || across > 1 || down < 0 || down > 1) continue
    if (upperOnly && down > 0.5) return null
    if (step > nearest) continue
    nearest = step
    const texel = texelAt(puff.art, across, down)
    for (let i = 0; i < 3; i++) light[i] += Math.round(texel[i] * puff.colour[i])
  }
  return light
}

/** `puffs`, in the order they are filed: every `step`th pixel they should light by `least` or more in some channel, and
 * the light. */
export function litPixels(
  puffs: readonly LitPuff[],
  lens: Lens,
  { step, least, upperOnly }: Omit<Reading, 'within'>
): { spot: Pixel; light: Rgb }[] {
  const found: { spot: Pixel; light: Rgb }[] = []
  const squares = squaresOf(puffs, lens)
  for (let y = 0; y < lens.height; y += step) {
    for (let x = 0; x < lens.width; x += step) {
      const light = lightAt(squares, [x, y], upperOnly)
      if (light !== null && Math.max(...light) >= least) found.push({ spot: [x, y], light })
    }
  }
  return found
}

/** A sum past this may have been cut short at white. */
const WHITE = 250

/** How far the light the puffs did add, channel by channel, is off the light they should,
 * where no channel runs into white; and the two sums. */
export function offTheArt(
  light: readonly Rgb[],
  lit: readonly Rgb[],
  bare: readonly Rgb[]
): { off: number[]; added: Rgb; expected: Rgb } {
  const off: number[] = []
  const added: Rgb = [0, 0, 0]
  const expected: Rgb = [0, 0, 0]
  light.forEach((one, i) => {
    for (let c = 0; c < 3; c++) {
      if (bare[i][c] + one[c] > WHITE) continue
      off.push(Math.abs(lit[i][c] - bare[i][c] - one[c]))
      added[c] += lit[i][c] - bare[i][c]
      expected[c] += one[c]
    }
  })
  return { off, added, expected }
}

/** Whether a pixel is the bare one with `light` added, cut at white as the card cuts it,
 * each channel within `within`. */
export const litBy = (light: Rgb, lit: Rgb, bare: Rgb, within: number): boolean =>
  light.every((one, c) => Math.abs(Math.min(255, bare[c] + one) - lit[c]) <= within)

/** How the light is read: every `step`th pixel the puffs should give `least` or more in
 * some channel; `within`, how far a channel may be off; and `upperOnly`, whether the ground
 * may stand in front of a puff's lower half, so that half is not read; and `without`, the
 * map's records left off both draws, by their ids: a model a puff can be behind. */
export interface Reading {
  step: number
  least: number
  within: number
  upperOnly?: boolean
  without?: readonly number[]
}

/** The debug surface's own switch for one kind of effect: laid out as it is, or as if
 * none were up (three/debug.ts). */
type Switch = 'paintEffects' | 'paintTrails' | 'paintDropletFlame' | 'paintColouredPuffs'

interface Looks {
  pow: {
    debug: Record<Switch | 'paintPigs' | 'paintLobs' | 'paintMarks' | 'paintHurtSmoke', (live: boolean) => void> & {
      lensFrom(eye: Spot, at: Spot): Lens
      pixelsFrom(eye: Spot, at: Spot, spots: readonly Pixel[], without?: readonly number[]): Rgb[]
    }
  }
}

/** The channels a paint check reads at the least. */
const READ = 200

/**
 * Hold a frozen picture to the art: from `eye` at `at`, drawn with the effect and without
 * it, no frame between the two and the pigs, their smoke, the lobs, their trails and
 * their counts off both, the light added is `puffs`' own. The share of the channels off by more than `within`, and what to say of it.
 */
export async function shareOffTheArt(
  page: Page,
  paint: Switch,
  puffs: readonly LitPuff[],
  { eye, at }: { eye: Spot; at: Spot },
  { within, without = [], ...where }: Reading
): Promise<{ share: number; said: string }> {
  const lens = await page.evaluate(({ eye, at }) => (window as unknown as Looks).pow.debug.lensFrom(eye, at), { eye, at })
  const pixels = litPixels(puffs, lens, where)
  const { lit, bare } = await page.evaluate(
    ({ paint, eye, at, spots, without }) => {
      const { debug } = (window as unknown as Looks).pow
      debug.paintPigs(false)
      debug.paintHurtSmoke(false)
      debug.paintLobs(false)
      debug.paintMarks(false)
      debug.paintTrails(false)
      debug[paint](true)
      const lit = debug.pixelsFrom(eye, at, spots, without)
      debug[paint](false)
      const bare = debug.pixelsFrom(eye, at, spots, without)
      debug[paint](true)
      debug.paintTrails(true)
      debug.paintMarks(true)
      debug.paintLobs(true)
      debug.paintHurtSmoke(true)
      debug.paintPigs(true)
      return { lit, bare }
    },
    { paint, eye, at, spots: pixels.map(({ spot }) => spot), without }
  )
  const { off, added, expected } = offTheArt(
    pixels.map(({ light }) => light),
    lit,
    bare
  )
  const wrong = off.filter((by) => by > within).length
  const said = `${puffs.length} puffs, ${pixels.length} pixels, ${off.length} channels short of white: added ${added} of ${expected}, ${wrong} off by more than ${within}, ${off.reduce((a, b) => Math.max(a, b), 0)} at most`
  if (off.length < READ) throw new Error(`too little of the picture to read: ${said}`)
  return { share: wrong / off.length, said }
}
