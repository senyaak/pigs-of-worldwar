// PHASE 000 (formats) — the game's own two-faced cards show ONE face from each
// side (#170).
//
// exe: library/coplanar-faces.md § Culling, `_d3d.dll` 0x10006404 — the library
// culls one winding for good, so a face shows only from the side −n points to
// (n worked on the file's corners in the file's order). Every two faces of a
// shipped model that overlap in one plane with opposite windings are the two
// sides of one card, on the same corners (§ So: two faces in one plane), so one
// shows from each side and the depth buffer never meets the other.
//
// The rule itself is unit/modelSides.spec.ts, on a card built to order. This pins
// it on the art the note names: OASIS's TANK and a TREEG, read out of the
// installation, built by the remake's own reader and mesh builder, hung as the
// battle hangs a prop, and asked which faces three.js draws from each side
// (unit/drawnFaces.ts, three's own culling rule).

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import { GAME_DIR } from '../launch'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import type { Model } from '../../src/lib/formats/model'
import { MODEL_SCALE } from '../../src/lib/game/scale'
import { buildModelGeometry, buildTextureMaterials } from '../../src/renderer/src/three/modelMesh'
import type { Texture } from '../../src/renderer/src/api'
import { drawnFrom, trianglesOf } from '../../unit/drawnFaces'

type Vector = [number, number, number]

interface Read {
  model: Model
  /** The texture names of the map's own .mtd, in entry order. */
  names: string[]
  /** The VTX's own corners, before the reader de-indexes them. */
  vertex: (index: number) => Vector
}

/** A model out of a map's archive, its paired texture names, and its raw VTX. */
function readModel(map: string, name: string): Read {
  const dir = path.join(GAME_DIR, 'Maps')
  const file = (wanted: string): Buffer => {
    const found = readdirSync(dir).find((one) => one.toLowerCase() === wanted.toLowerCase())
    if (!found) throw new Error(`no ${wanted} in Maps`)
    return readFileSync(path.join(dir, found))
  }
  const mad = file(`${map}.MAD`)
  const { entries } = parseArchive(mad)
  const part = (suffix: string): Buffer => {
    const entry = entries.find((one) => one.name.toUpperCase() === `${name}${suffix}`)
    if (!entry) throw new Error(`${map}.MAD has no ${name}${suffix}`)
    return mad.subarray(entry.offset, entry.offset + entry.size)
  }
  const vtx = part('.VTX')
  return {
    model: parseModel(vtx, part('.NO2'), part('.FAC')),
    names: parseArchive(file(`${map}.MTD`)).entries.map((entry) => entry.name.replace(/\.tim$/i, '').toUpperCase()),
    vertex: (index) => [vtx.readInt16LE(index * 8), vtx.readInt16LE(index * 8 + 2), vtx.readInt16LE(index * 8 + 4)]
  }
}

/** The model hung as the battle hangs a prop: half size, under the root's half
 * turn about x (three/props.ts, three/battle.ts). Only the faces' sides matter
 * here, so every texture is one white texel under its own name. */
function hung({ model, names }: Read): THREE.Mesh {
  const textures: Texture[] = names.map((name) => ({ name, width: 1, height: 1, rgba: new Uint8Array([255, 255, 255, 255]) }))
  const mesh = new THREE.Mesh(buildModelGeometry(model, textures), buildTextureMaterials(model, textures, { lit: false }))
  mesh.scale.setScalar(MODEL_SCALE)
  const root = new THREE.Group()
  root.rotation.x = Math.PI
  root.add(mesh)
  root.updateMatrixWorld(true)
  return mesh
}

const near = (a: Vector, b: Vector): boolean => a.every((value, axis) => value === b[axis])

/** One card: its corners, the point between them, and its plane's normal. */
interface Card {
  corners: Vector[]
  middle: Vector
  normal: Vector
}

function cardOf(read: Read, indices: readonly number[]): Card {
  const corners = indices.map(read.vertex)
  const middle = [0, 1, 2].map((axis) => corners.reduce((sum, at) => sum + at[axis], 0) / corners.length) as Vector
  const [a, b, c] = corners.map((at) => new THREE.Vector3(...at))
  const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize()
  return { corners, middle, normal: [normal.x, normal.y, normal.z] }
}

/** The texture names of the card's faces three draws, seen from `away` model
 * units off the card's middle along `direction`. */
function seen(read: Read, mesh: THREE.Mesh, card: Card, direction: Vector, away: number): string[] {
  const at = card.middle.map((value, axis) => value + direction[axis] * away) as Vector
  const eye = new THREE.Vector3(...at).applyMatrix4(mesh.matrixWorld)
  const positions = mesh.geometry.getAttribute('position')
  const onCard = (corner: number): boolean => {
    const at3: Vector = [positions.getX(corner), positions.getY(corner), positions.getZ(corner)]
    return card.corners.some((one) => near(one, at3))
  }
  const names = trianglesOf(mesh)
    .filter((triangle) => [0, 1, 2].every((k) => onCard(triangle.corner + k)))
    .filter((triangle) => drawnFrom(mesh, triangle, eye))
    .map((triangle) => read.names[read.model.groups[triangle.group].texture])
  return [...new Set(names)].sort()
}

const negate = (v: Vector): Vector => [-v[0], -v[1], -v[2]]

test('the TANK shows the light plate at its track ends from outside, the dark one only from inside', () => {
  // exe: library/coplanar-faces.md § So: two faces in one plane — OASIS's TANK has
  // Q107 `TANK1001` and Q110 `TANK1011` on corners 131, 133, 134, 135 (the sloping
  // plate at the +x end of the +z track), and Q113 `TANK1011` and Q115 `TANK1001` on
  // 159..162 (the plate at its −x end). Every `TANK1001` face's −n points out of the
  // tank and every `TANK1011` face's into it, so from outside the light plate shows,
  // never the dark one, and nothing flickers (_d3d.dll 0x10006404).
  const read = readModel('OASIS', 'TANK')
  const mesh = hung(read)
  const count = read.model.positions.length / 3
  const centre = [0, 1, 2].map((axis) => {
    let sum = 0
    for (let corner = 0; corner < count; corner++) sum += read.model.positions[corner * 3 + axis]
    return sum / count
  })
  for (const [where, indices] of [
    ['+x end', [131, 133, 134, 135]],
    ['−x end', [159, 160, 161, 162]]
  ] as const) {
    const card = cardOf(read, indices)
    // Away from the hull: the normal's sign that points from the tank's middle out.
    const toward = card.middle.map((value, axis) => value - centre[axis])
    const out = toward.reduce((sum, value, axis) => sum + value * card.normal[axis], 0) > 0 ? card.normal : negate(card.normal)
    expect(seen(read, mesh, card, out, 2000), `${where}, from outside`).toEqual(['TANK1001'])
    // Between the plate and the hull: a few units in.
    expect(seen(read, mesh, card, negate(out), 10), `${where}, from inside`).toEqual(['TANK1011'])
  }
})

test('a TREEG leaf card shows TREE1B from −z and TREE1A from +z', () => {
  // exe: library/coplanar-faces.md § So: two faces in one plane — TREEG's Q0 `TREE1B`
  // and Q1 `TREE1A` lie on corners 0..3, a card in the model's plane z = 7: `TREE1B`
  // is drawn from the −z side, `TREE1A` from the +z side (_d3d.dll 0x10006404). BAY
  // is one of the 23 maps that ship it.
  const read = readModel('BAY', 'TREEG')
  const mesh = hung(read)
  const card = cardOf(read, [0, 1, 2, 3])
  expect(card.corners.every((at) => at[2] === 7), 'the card lies in z = 7').toBe(true)
  expect(seen(read, mesh, card, [0, 0, -1], 2000), 'from −z').toEqual(['TREE1B'])
  expect(seen(read, mesh, card, [0, 0, 1], 2000), 'from +z').toEqual(['TREE1A'])
})
