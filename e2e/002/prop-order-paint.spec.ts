// PHASE 002 — WHERE TWO PROPS HAVE FACES IN ONE PLANE, the exe's winner is on
// the canvas (#1043): the nearer prop's, and of two at one depth the one the map
// lists first.
//
// `[exe]` library/coplanar-faces.md § One model, one entry on the sort list
// (`_d3d.dll` 0x10008CA0..0x10008D9C) and weapons/fire/mark-over-projectile.md
// § The order (dll 0x10003BEF..0x10003C24): the models are drawn far to near by
// the depth of each one's own position, eight units to a bucket, the earlier
// filed last within one; and the depth test is less-or-equal (dll 0x1000639B),
// so the later drawn covers the other. The order alone is unit/sortList.spec.ts.
//
// THE PAINT CHECK (docs/testing.md): two sections of one of RUMBLE's bridges,
// records 14 and 43, both `BRIDG_C2`, overlap by a strip of their decks. A look
// at the strip is drawn three times, with both sections and with either left
// out, and every pixel of the strip where the two sections alone differ is asked
// which of them the picture with both shows. The strip is looked at from over
// one section, from over the other, and from beside the seam, where the two
// stand at one depth to the unit.

import type { Page } from '@playwright/test'
import path from 'node:path'
import * as THREE from 'three'

import { expect, test } from '../app'
import { holdClock, letClockGo } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { loadMapObjects } from '../../src/main/assets'
import type { MapObject } from '../../src/lib/formats/pog'
import { DetailLevel } from '../../src/lib/game/detailLevel'
import { buildMapProps } from '../../src/renderer/src/three/props'

// The largest Display Mode: the strip is a few units wide.
test.use({ launch: { adaptor: 0, mode: { width: 1024, height: 768 }, detail: DetailLevel.Medium } })

const FIRST: MapObject['id'] = 14
const SECOND: MapObject['id'] = 43

type Rgb = readonly [number, number, number]
type Triangle = readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3]

/** A look at the world: the eye, and the point it looks at. */
interface Look {
  eye: THREE.Vector3
  at: THREE.Vector3
}

/** One section's deck: the triangles facing up, world space. */
function deckOf(mesh: THREE.Object3D | null): Triangle[] {
  if (!(mesh instanceof THREE.Mesh)) throw new Error('the section has no art')
  mesh.updateMatrix()
  const position = mesh.geometry.getAttribute('position')
  // Game (x, y, z) is world (x, -y, -z), the battle root's half turn about x.
  const corner = (index: number): THREE.Vector3 => {
    const at = new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(mesh.matrix)
    return at.set(at.x, -at.y, -at.z)
  }
  const triangles: Triangle[] = []
  for (const group of mesh.geometry.groups) {
    for (let start = group.start; start < group.start + group.count; start += 3) {
      triangles.push([corner(start), corner(start + 1), corner(start + 2)])
    }
  }
  const up = new THREE.Vector3(0, 1, 0)
  return triangles.filter((corners) => new THREE.Triangle(...corners).getNormal(new THREE.Vector3()).dot(up) > 0.99999)
}

/** How many points along each side of the strip are looked at. */
const ACROSS = 48
const ALONG = 1024

/** Points of the strip the two decks have in common, on one plane: every one is
 * inside a triangle of each. */
function stripOf(one: readonly Triangle[], other: readonly Triangle[]): THREE.Vector3[] {
  const boxOf = (deck: readonly Triangle[]): THREE.Box3 => new THREE.Box3().setFromPoints(deck.flat())
  const strip = boxOf(one).intersect(boxOf(other))
  const on = (deck: readonly Triangle[], at: THREE.Vector3): boolean =>
    deck.some((corners) => Math.abs(corners[0].y - at.y) < 0.1 && THREE.Triangle.containsPoint(at, ...corners))
  const points: THREE.Vector3[] = []
  for (let i = 0; i <= ALONG; i++) {
    for (let j = 0; j <= ACROSS; j++) {
      const at = new THREE.Vector3(
        THREE.MathUtils.lerp(strip.min.x, strip.max.x, i / ALONG),
        strip.max.y,
        THREE.MathUtils.lerp(strip.min.z, strip.max.z, j / ACROSS)
      )
      if (on(one, at) && on(other, at)) points.push(at)
    }
  }
  return points
}

const apart = (a: Rgb, b: Rgb): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

/** The two sections' colours at a pixel differ by at least this, over the three
 * channels, for the pixel to tell them apart… */
const DIFFERENT = 30
/** …and a pixel this near to one of them shows it. */
const SAME = 10

const plain = ({ eye, at }: Look): { eye: { x: number; y: number; z: number }; at: { x: number; y: number; z: number } } => ({
  eye: { x: eye.x, y: eye.y, z: eye.z },
  at: { x: at.x, y: at.y, z: at.z }
})

/** The pixels of a look whose every neighbour lies on the strip too: at its edge
 * a pixel is a mix of what is on both sides. */
async function pixelsOf(page: Page, look: Look, strip: readonly THREE.Vector3[]): Promise<[number, number][]> {
  const lens = await page.evaluate(({ eye, at }) => {
    if (!window.pow?.debug) throw new Error('no battle scene is up')
    return window.pow.debug.lensFrom(eye, at)
  }, plain(look))
  const through = new THREE.Matrix4()
    .fromArray(lens.projection)
    .multiply(new THREE.Matrix4().fromArray(lens.view))
  const hit = new Set<number>()
  for (const point of strip) {
    const at = point.clone().applyMatrix4(through)
    const x = Math.floor(((at.x + 1) / 2) * lens.width)
    const y = Math.floor(((1 - at.y) / 2) * lens.height)
    if (Math.abs(at.z) < 1 && x > 0 && y > 0 && x < lens.width - 1 && y < lens.height - 1) hit.add(y * lens.width + x)
  }
  const inner = [...hit].filter((pixel) =>
    [-1, 0, 1].every((row) => [-1, 0, 1].every((column) => hit.has(pixel + row * lens.width + column)))
  )
  return inner.map((pixel) => [pixel % lens.width, Math.floor(pixel / lens.width)])
}

/** How many of these pixels show each section, of those that can tell. */
async function shown(page: Page, look: Look, pixels: [number, number][]): Promise<{ first: number; second: number; told: number }> {
  const read = (without: MapObject['id'][]): Promise<Rgb[]> =>
    page.evaluate(
      ({ eye, at, wanted, left }) => {
        if (!window.pow?.debug) throw new Error('no battle scene is up')
        return window.pow.debug.pixelsFrom(eye, at, wanted, left)
      },
      { ...plain(look), wanted: pixels, left: without }
    )
  const both = await read([])
  const first = await read([SECOND])
  const second = await read([FIRST])
  const telling = both.map((_, i) => i).filter((i) => apart(first[i], second[i]) >= DIFFERENT)
  return {
    first: telling.filter((i) => apart(both[i], first[i]) < SAME).length,
    second: telling.filter((i) => apart(both[i], second[i]) < SAME).length,
    told: telling.length
  }
}

test("(#1043) a bridge seam shows the nearer section, and at one depth the map's first", async ({ app }) => {
  const { page } = app
  const { objects, props } = await loadMapObjects(path.join(GAME_DIR, 'Maps', 'RUMBLE.POG'))
  const sections = objects.filter(({ id }) => id === FIRST || id === SECOND)
  expect(sections.map(({ name }) => name)).toEqual(['BRIDG_C2', 'BRIDG_C2'])
  const built = buildMapProps(sections, props.filter(({ name }) => name === 'BRIDG_C2'))
  const strip = stripOf(deckOf(built.meshOf(FIRST)), deckOf(built.meshOf(SECOND)))
  const middle = new THREE.Box3().setFromPoints(strip).getCenter(new THREE.Vector3())
  // The sections stand in a row along z, at one x and one height.
  expect(sections[0]).toMatchObject({ x: sections[1].x, y: sections[1].y })
  const toFirst = Math.sign(-sections[0].z - middle.z)
  const from = (x: number, z: number): Look => ({
    eye: middle.clone().add(new THREE.Vector3(x, 150, z)),
    at: middle
  })

  await openBattle(page, 'RUMBLE')
  await holdClock(page)
  try {
    for (const [where, look, winner] of [
      // exe: library/coplanar-faces.md, dll 0x10008D14..0x10008D19 (the bucket),
      // weapons/fire/mark-over-projectile.md, dll 0x10003BEF..0x10003C24 (far to
      // near), dll 0x1000639B (less-or-equal) — the nearer section's deck.
      ['R1 over the first', from(0, 250 * toFirst), 'first'],
      ['R1 over the second', from(0, -250 * toFirst), 'second'],
      // exe: library/coplanar-faces.md, dll 0x10008D7D..0x10008D9C (in at the
      // head of the bucket) — the one filed earlier, the map's first
      // (objects/load-order.md).
      ['R2 beside the seam', from(250, 0), 'first']
    ] as const) {
      const seen = await shown(page, look, await pixelsOf(page, look, strip))
      expect.soft(seen.told, `${where}: pixels that tell the sections apart`).toBeGreaterThan(50)
      expect.soft(seen[winner], `${where}: ${JSON.stringify(seen)}`).toBe(seen.told)
    }
  } finally {
    await letClockGo(page)
  }
  expect(app.errors()).toEqual([])
})
