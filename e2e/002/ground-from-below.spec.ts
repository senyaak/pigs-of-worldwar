// PHASE 002 — UNDER THE GROUND THERE IS SKY (#1863).
//
// exe: library/ground-from-below.md — the ground's triangles turn clockwise as seen
// from above and the library drops what turns the other way on the screen (_d3d.dll
// 0x10006404), so an eye under the ground does not see it, and the sky dome, laid
// before it all round the eye, stands in its place.
//
// THE PAINT CHECK (docs/testing.md): the throw view as it stands at the end of a held
// BACK on flat ground, its eye 138 under it (weapons/fire/tr-cam.md § The four keys).
// The same look from just over the same ground has nothing but sky beside the pig, so
// beside the pig the two are one picture. unit/groundFromAbove.spec.ts holds each mesh
// to its side, triangle by triangle.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { beginTurn, warp } from '../controller'
import { holdClock } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { TerrainQuery } from '../../src/lib/game/terrain'

const QUERY = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))
const OBJECTS = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))

/** The held BACK's end: the eye this far behind the pig and under the ground
 * (weapons/fire/tr-cam.md, library/ground-from-below.md § Where the throw camera
 * meets it), looking up by this much. */
const BEHIND = 366
const UNDER = 138
const UP = (60.5 * Math.PI) / 180
/** The eye that has nothing but sky in the same look: this far over the ground. */
const OVER = 20

/** The middle of a flat dry square of CAMP, 1200 across, with no object near. */
function flatPlace(): { x: number; z: number } {
  for (let row = 2; row < 62; row++) {
    for (let col = 2; col < 62; col++) {
      const x = -16384 + col * 512 + 256
      const z = -16384 + row * 512 + 256
      const level = QUERY.height(x, z)
      let flat = OBJECTS.every((object) => Math.hypot(object.x - x, object.z - z) >= 1000)
      for (let dx = -600; dx <= 600 && flat; dx += 50) {
        for (let dz = -600; dz <= 600 && flat; dz += 50) {
          const [px, pz] = [x + dx, z + dz]
          flat = QUERY.height(px, pz) === level && QUERY.walkable(px, pz) && !QUERY.isWater(px, pz) && !QUERY.hasMine(px, pz)
        }
      }
      if (flat) return { x, z }
    }
  }
  throw new Error('CAMP has no open flat ground')
}

test('R1 (#1863) the throw view from under flat ground has the sky in the ground\'s place', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await beginTurn(page)
  const place = flatPlace()
  // Heading 0 is along +z, the world's −z: the battle's root is a half turn about x.
  await warp(page, place.x, place.z, 0)
  await holdClock(page)

  const ground = -QUERY.height(place.x, place.z)
  /** The held BACK's look from this far over the ground, or under it. */
  const look = (over: number): { eye: { x: number; y: number; z: number }; at: { x: number; y: number; z: number } } => {
    const eye = { x: place.x, y: ground + over, z: -(place.z - BEHIND) }
    return { eye, at: { x: eye.x, y: eye.y + Math.sin(UP) * 1000, z: eye.z - Math.cos(UP) * 1000 } }
  }
  const under = look(-UNDER)
  await picture(page, under.eye, under.at, 'from-under.png')
  // …and the throw view at rest, 1308 behind the pig and 554 over the ground, level
  // (weapons/fire/tr-cam.md, the table's first row).
  const rest = { x: place.x, y: ground + 554, z: -(place.z - 1308) }
  await picture(page, rest, { ...rest, z: rest.z - 1000 }, 'from-above.png')

  const apart = await page.evaluate(
    ([under, over]) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const { width, height } = debug.lensFrom(under.eye, under.at)
      // The left quarter and the right one: the pig stands between them.
      const spots: [number, number][] = []
      for (let row = 0; row < 20; row++) {
        for (const column of [0.02, 0.08, 0.14, 0.2, 0.8, 0.86, 0.92, 0.98]) {
          spots.push([Math.floor(column * width), Math.floor(((row + 0.5) / 20) * height)])
        }
      }
      const seen = debug.pixelsFrom(under.eye, under.at, spots)
      const sky = debug.pixelsFrom(over.eye, over.at, spots)
      return seen.map((pixel, i) => Math.max(...pixel.map((channel, k) => Math.abs(channel - sky[i][k]))))
    },
    [under, look(OVER)] as const
  )
  test.info().annotations.push({ type: 'apart', description: [...apart].sort((a, b) => b - a).slice(0, 12).join(' ') })
  // The dome is centred on the battle's own eye, so the two looks see it a fraction of a
  // degree apart.
  expect(apart.filter((levels) => levels > 12).length, 'spots that are not the sky').toBe(0)

  expect(app.errors()).toEqual([])
})
