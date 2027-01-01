// PHASE 002 — A BUILDING IN A BATTLE HAS A WARM SIDE AND A COOL ONE (#1894).
//
// `[exe]` The library draws every object under one fixed light: the texture is
// multiplied, byte by byte, by a colour a corner gets from its normal, (136, 147,
// 167) turned away to (249, 215, 167) fully lit (dll 0x10011600,
// 0x100082CB..0x10008333; docs/facts/model-light.md).
//
// THE PAINT CHECK (docs/testing.md): walls of CAMP's house are looked at face
// on and close, and the canvas is read at the centres of their texels. Which
// shade each wall is due comes from the game's own normals (e2e/modelFaces.ts).
// A wall's texel drawn bare, or under any other light, is neither shade.

import { expect, test } from '../app'
import { debugState, warp } from '../controller'
import { openBattle } from '../load'
import { CAMP, facesOf, fadedNow, lit, pixelsFrom, texelAt } from '../modelFaces'
import type { Look, Rgb, Vector } from '../modelFaces'
import { picture } from '../recordLook'
import { DetailLevel } from '../../src/lib/game/detailLevel'
import { HEIGHT_SCALE } from '../../src/lib/game/terrain'

test.use({ launch: { adaptor: 0, mode: { width: 1024, height: 768 }, detail: DetailLevel.Medium } })

// exe: dll 0x10011600, 0x100082CB..0x10008333.
const WARM: Rgb = [249, 215, 167]
const COOL: Rgb = [136, 147, 167]

/** Where the pig is put out of the way, so nothing is faded and he stands in no look. */
const ASIDE = { x: 3000, z: 3000 }
/** How far out from the wall the eye stands, world units: nearer than anything
 * that stands by the house. */
const OUT = 60
/** The middle of the picture, where the look's own point lies. */
const MIDDLE: readonly [number, number] = [512, 384]
/** How far a channel may be off texel times light: the rounding of both and the
 * neighbour texels the filter mixes in, which are nearly the same colour. */
const SLACK = 8
/** A texel is read only where every one around it is this near to it: the eye is
 * so close that one covers many pixels, and its middle is its own colour. */
const FLAT = 30
/** …and is this bright at the least, so that the two shades are told apart. */
const BRIGHT = 90
/** Walls read of each shade. */
const WALLS = 6
/** The share of them that must show it: a wall may have a drainpipe before it. */
const SHARE = 0.8

const same = (a: Rgb, b: Rgb): boolean => a.every((value, k) => value === b[k])
const near = (a: Rgb, b: Rgb, by: number): boolean => a.every((value, k) => Math.abs(value - b[k]) <= by)

/** One texel to read: where it lies, which way the wall faces, its own colour. */
interface Spot {
  at: Vector
  normal: Vector
  rgb: Rgb
}

/** The brightest flat texel of every wall lit in this one shade all over. */
function wallsIn(shade: Rgb): Spot[] {
  const spots: Spot[] = []
  for (const face of CAMP.filter((record) => /^STW/.test(record.name)).flatMap(facesOf)) {
    if (Math.abs(face.normal[1]) > 0.1 || !face.lights.every((light) => same(light, shade))) continue
    let best: Spot | null = null
    for (let y = face.spans.y[0] + 1; y < face.spans.y[1]; y++) {
      for (let x = face.spans.x[0] + 1; x < face.spans.x[1]; x++) {
        const here = face.at(x, y)
        if (!here) continue
        const { rgb } = texelAt(face.tim, x, y)
        const flat = [-1, 0, 1].every((dy) =>
          [-1, 0, 1].every((dx) => {
            const beside = texelAt(face.tim, x + dx, y + dy)
            return beside.alpha === 255 && near(beside.rgb, rgb, FLAT)
          })
        )
        if (!flat || rgb[0] < BRIGHT) continue
        if (best === null || rgb[0] > best.rgb[0]) best = { at: here.world, normal: face.normal, rgb }
      }
    }
    if (best !== null) spots.push(best)
  }
  return spots.sort((a, b) => b.rgb[0] - a.rgb[0]).slice(0, WALLS)
}

test('R1 (#1894) the walls of a house in a battle are drawn in the warm shade and in the cool one', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  await warp(page, ASIDE.x, ASIDE.z, 0)
  await expect.poll(() => fadedNow(page), { message: 'nothing to be faded' }).toBe(0)

  for (const [name, shade, other] of [['warm', WARM, COOL], ['cool', COOL, WARM]] as const) {
    const spots = wallsIn(shade)
    expect(spots.length, `the house has walls in the ${name} shade`).toBe(WALLS)
    const said: string[] = []
    let shown = 0
    let wrong = 0
    for (const { at, normal, rgb } of spots) {
      const look: Look = {
        eye: { x: at[0] + normal[0] * OUT, y: at[1] + normal[1] * OUT, z: at[2] + normal[2] * OUT },
        at: { x: at[0], y: at[1], z: at[2] }
      }
      const [pixel] = await pixelsFrom(page, look, [MIDDLE], [])
      if (near(pixel, lit(rgb, shade), SLACK)) shown++
      if (near(pixel, lit(rgb, other), SLACK) || near(pixel, rgb, SLACK)) wrong++
      said.push(`texel ${rgb} is drawn ${pixel}, due ${lit(rgb, shade).map(Math.round)}`)
    }
    test.info().annotations.push({ type: `${name} walls`, description: said.join('; ') })
    expect(shown, `walls in the ${name} shade: ${said.join('; ')}`).toBeGreaterThanOrEqual(WALLS * SHARE)
    expect(wrong, `none in the other shade, nor bare: ${said.join('; ')}`).toBe(0)
  }

  // For the reviewer: the house from above two of its corners, and the pig.
  const house = CAMP.filter((record) => /^STW/.test(record.name))
  const mean = (of: (record: (typeof house)[number]) => number): number =>
    house.reduce((sum, record) => sum + of(record), 0) / house.length
  const middle = { x: mean((one) => one.x), y: mean((one) => one.y) * HEIGHT_SCALE, z: -mean((one) => one.z) }
  for (const [name, x, z] of [['a', -1, 1], ['b', 1, -1]] as const) {
    await picture(page, { x: middle.x + x * 2200, y: middle.y + 1500, z: middle.z + z * 2200 }, middle, `play-1894-${name}.png`)
  }
  const acting = await debugState(page)
  const pig = { x: acting.x, y: -acting.nodeY, z: -acting.z }
  await picture(page, { x: pig.x - 250, y: pig.y + 250, z: pig.z + 250 }, { ...pig, y: pig.y }, 'play-1894-pig.png')
  expect(app.errors()).toEqual([])
})
