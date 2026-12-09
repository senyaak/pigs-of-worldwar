// Which way a tile is cut into its two triangles (#491): along the diagonal
// from its low corner to its far one, (x0, z0)–(x0 + 512, z0 + 512), for the
// height, the contact a sphere makes with the ground, and the drawn mesh.
//
// `[exe]` `Map::SampleHeight` (0x4A5140, terrain/height.md) counts its rows
// down z (the negation at 0x4A517E) and takes its first plane while
// `fz < 512 − fx` (0x4A51B1), which in the world is `tx < tz`: the planes meet
// on the low–far diagonal. The heightfield's sphere test cuts the same way,
// V0–V3 (0x40C420, movement/heightfield-sphere.md), and so does the library's
// cell (0x1000A910, terrain/notes.md).
//
// The map: flat at 0 but for ONE raised vertex, the far corner (512, 512) of
// the tile whose low corner is (0, 0), at 256. Its four corners are not
// coplanar, so the two diagonals give different heights everywhere off them.
// Pure, no Electron.

import { test, expect } from '@playwright/test'

import { touchGround } from '../src/lib/game/sphereGround'
import { toExeY } from '../src/lib/game/terrain'
import { TILE_CORNERS, TILE_TRIANGLES } from '../src/renderer/src/three/terrain'
import { terrain } from './fixture'

const RAISED = 256
const folded = (): ReturnType<typeof terrain> => terrain((x, z) => (x === 512 && z === 512 ? RAISED : 0))

/** The exe's own sum at (x, z) inside that tile, in its doubled units (0x4A5140):
 * x = 128 is fx 128; z = 256 is −z & 0x1FF = 256 on row 31. The near plane
 * (256 < 512 − 128) is h00 + (h10 − h00)·fz/512 + (h01 − h00)·fx/512 with
 * h00 the vertex (0, 512), h10 (0, 0) and h01 (512, 512): 0 + 0 + 256·128/512
 * = 64, doubled 128. Worked by hand from the routine for each point below. */
const EXE = [
  // tx < tz: the near plane, h01's share is fx/512 of 256.
  { x: 128, z: 256, units: 128 },
  // tx > tz: fz = 512 − 128 = 384 is not below 512 − 256 = 256, so the far
  // plane: h11 (512, 0) + (h01 − h11)·(512 − fz)/512 + (h10 − h11)·(512 − fx)/512
  // = 0 + 256·128/512 + 0 = 64, doubled 128.
  { x: 256, z: 128, units: 128 },
  // The middle of the tile, on the diagonal: 256·256/512 = 128, doubled 256.
  { x: 256, z: 256, units: 256 },
  // tx > tz again: 512 − fz = 384, 256·384/512 = 192, doubled 384.
  { x: 384, z: 384 - 128, units: 256 },
  // Under the other diagonal this one would be (0.75 + 0.5 − 1)·256 = 64,
  // doubled 128; the exe's far plane gives 256·256/512 = 128, doubled 256.
  { x: 384, z: 256, units: 256 }
]

test('R1 (#491) a height inside a tile is the plane of the low–far diagonal it falls beside', { tag: '@nodata' }, () => {
  const query = folded()
  for (const { x, z, units } of EXE) {
    // exe: terrain/height.md, 0x4A5140 — `height` is game Y-down, so the
    // elevation is its negation; toExeY doubles it into the exe's units.
    expect(toExeY(-query.height(x, z)), `ground at (${x}, ${z})`).toBe(units)
  }
  // Off the tile the map is flat at 0, and the vertex itself is the stored 256
  // doubled (UNCHANGED: heights at the vertices).
  expect(toExeY(-query.height(-256, -256))).toBe(0)
  expect(toExeY(-query.height(512, 512))).toBe(2 * RAISED)
})

test('R1 (#491) the slope under a point is its own triangle\'s', { tag: '@nodata' }, () => {
  const query = folded()
  // exe: 0x4A5140's near plane rises along x only (h10 − h00 is 0), its far
  // plane along z only (h01 − h11 is 0): 256 over 512 is half a unit a unit.
  const slope = 0.5
  const length = Math.hypot(slope, 1)
  // tx < tz: rising +x, so the upward normal leans −x (game space, Y down).
  const zSide = query.normal(128, 256)
  expect(zSide.x).toBeCloseTo(-slope / length, 9)
  expect(zSide.y).toBeCloseTo(-1 / length, 9)
  expect(zSide.z).toBeCloseTo(0, 9)
  // tx > tz: rising +z, leaning −z.
  const xSide = query.normal(256, 128)
  expect(xSide.x).toBeCloseTo(0, 9)
  expect(xSide.y).toBeCloseTo(-1 / length, 9)
  expect(xSide.z).toBeCloseTo(-slope / length, 9)
})

test('R1 (#491) a sphere touches the triangles of the same diagonal', { tag: '@nodata' }, () => {
  const query = folded()
  // exe: movement/heightfield-sphere.md, 0x40C420 — the cell is cut along
  // V0–V3, (x0, z0)–(x0 + 512, z0 + 512), into V2 V0 V3 and V1 V0 V3. Over
  // (128, 256) the ground is the plane rising x/2 (the height above): 64 there.
  // A centre 40 above it is 40/√1.25 from the face, inside a radius of 64.
  const radius = 64
  const centre = { x: 128, y: -(64 + 40), z: 256 }
  const found = touchGround(query, centre, radius)
  if (found === null) throw new Error('the face of V1 V0 V3 is in reach, and nothing was touched')
  // The face's own upward normal (0x40DBC8, 0x40E369): (−1/2, up, 0) made unit.
  const length = Math.hypot(0.5, 1)
  expect(found.touch.normal.x).toBeCloseTo(-0.5 / length, 9)
  expect(found.touch.normal.y).toBeCloseTo(-1 / length, 9)
  expect(found.touch.normal.z).toBeCloseTo(0, 9)
  // The point on the face, `C − s·n` (0x40DBC8): s = 40/√1.25, so 16 along +x
  // and 32 down from the centre.
  expect(found.point.x).toBeCloseTo(144, 9)
  expect(found.point.y).toBeCloseTo(-72, 9)
  expect(found.point.z).toBeCloseTo(256, 9)
})

test('UNCHANGED-unless-it-differs (#491) the drawn tile is two triangles sharing its low and far corners', { tag: '@nodata' }, () => {
  // exe: terrain/notes.md — 0x1000A910 emits A B C, C D A, the draw loop hands
  // it the far record first and the low one third (0x10003877,
  // 0x1000396D..0x10003975), and `afSetMap` gives record +1 a z 512 on and
  // record +65 an x 512 on (0x100024FD..0x10002514, 0x10002564..0x10002593).
  const low = TILE_CORNERS.findIndex(([a, b]) => a === 0 && b === 0)
  const far = TILE_CORNERS.findIndex(([a, b]) => a === 1 && b === 1)
  const triangles = [TILE_TRIANGLES.slice(0, 3), TILE_TRIANGLES.slice(3, 6)]
  for (const triangle of triangles) {
    expect(triangle, 'each triangle has the low corner and the far one').toEqual(
      expect.arrayContaining([low, far])
    )
  }
  // …and between them every corner, the one along x in one and along z in the other.
  expect(new Set(TILE_TRIANGLES).size).toBe(4)
  // Both counter-clockwise seen from up (−Y in the game's Y-down space): the
  // cross of the two edges in (a, b) has the same sign as before the change.
  for (const [i, j, k] of triangles) {
    const [ax, az] = TILE_CORNERS[i]
    const [bx, bz] = TILE_CORNERS[j]
    const [cx, cz] = TILE_CORNERS[k]
    const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az)
    expect(crossY, `triangle ${i} ${j} ${k} faces the way the models do`).toBeGreaterThan(0)
  }
})
