// Where a see-through model's faces fall in three's draw order (#353, round 1).
//
// `[exe]` The library draws one model whole, its opaque faces and then its
// keyed ones (library/coplanar-faces.md, dll 0x1000D6C7..0x1000D72E opaque,
// 0x1000D730..0x1000D797 keyed), and its flush walks the depth buckets far to
// near, models and sprites among each other (weapons/fire/mark-over-
// projectile.md § The order, dll 0x10003BEF..0x10003C24): a puff nearer than
// a fir is drawn after the fir and lands on it. The canvas is asserted in
// e2e/002/model-filter-paint.spec.ts (R3, R4); here, three's own render list
// with the order the battle's renderer is given. Pure, no Electron.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'
import { WebGLRenderList } from 'three/src/renderers/webgl/WebGLRenderLists.js'
import type { RenderItem } from 'three'

import { opaqueOrder } from '../src/renderer/src/three/drawOrder'
import { textureMaterial } from '../src/renderer/src/three/modelMesh'

const SIZE = 8

/** An 8×8 model texture, every texel opaque but — if asked — one of alpha 0. */
function texture(holes: boolean): { name: string; width: number; height: number; rgba: Uint8Array } {
  const rgba = new Uint8Array(SIZE * SIZE * 4).fill(200)
  for (let alpha = 3; alpha < rgba.length; alpha += 4) rgba[alpha] = 255
  if (holes) rgba.fill(0, 4 * 9, 4 * 10)
  return { name: holes ? 'leaf' : 'bark', width: SIZE, height: SIZE, rgba }
}

/** Blended and writing no depth, as the water sheet (three/terrain.ts) and the
 * effects' puffs (three/effects.ts) are. */
const blendedLayer = (): THREE.Material => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })

/** What three draws, in order: the opaque list, then the transparent one. */
function drawn(push: (list: WebGLRenderList) => void): THREE.Object3D[] {
  const list = new WebGLRenderList(undefined as never)
  list.init()
  push(list)
  // The transparent list's own order is not what is asserted: kept as pushed.
  list.sort(opaqueOrder, () => 0, false)
  return [...list.opaque, ...list.transparent].map((item: RenderItem) => item.object)
}

test('R3 (#353) a fir is drawn before the water and the smoke in front of it', { tag: '@nodata' }, () => {
  // The leaf material made FIRST, so its id is the lower: three's own sort
  // would put it ahead of the bark within the record.
  const leaf = textureMaterial(texture(true), false)
  const bark = textureMaterial(texture(false), false)
  const fir = new THREE.Mesh()
  // A record's own slot in the order (three/props.ts): record 28, a CAMP fir.
  fir.renderOrder = 28
  const firLeaf = new THREE.Mesh()
  firLeaf.renderOrder = 28
  const water = new THREE.Mesh()
  const smoke = new THREE.Sprite()
  const order = drawn((list) => {
    // Nearest first, as the reviewer measured: smoke at 100, water at 150, the fir at 400.
    list.push(smoke, null, blendedLayer(), 0, 100, null)
    list.push(water, null, blendedLayer(), 0, 150, null)
    list.push(firLeaf, null, leaf, 0, 400, null)
    list.push(fir, null, bark, 0, 400, null)
  })
  // exe: library/coplanar-faces.md, 0x1000D6C7 then 0x1000D730 — the record's
  // opaque faces, then its keyed ones…
  expect(order.indexOf(fir)).toBeLessThan(order.indexOf(firLeaf))
  // …weapons/fire/mark-over-projectile.md, 0x10003BEF — and what is nearer
  // than the fir after the whole of it.
  expect(order.indexOf(firLeaf)).toBeLessThan(order.indexOf(water))
  expect(order.indexOf(firLeaf)).toBeLessThan(order.indexOf(smoke))
})

test('R3 (#353) the records keep their fixed order, each one whole', { tag: '@nodata' }, () => {
  const leaf = textureMaterial(texture(true), false)
  const bark = textureMaterial(texture(false), false)
  const meshes = [1, 2].flatMap((id) => {
    const solid = new THREE.Mesh()
    const keyed = new THREE.Mesh()
    solid.renderOrder = id
    keyed.renderOrder = id
    return [solid, keyed]
  })
  const order = drawn((list) => {
    // Pushed far record first and keyed before solid: the sort alone orders them.
    list.push(meshes[3], null, leaf, 0, 10, null)
    list.push(meshes[2], null, bark, 0, 10, null)
    list.push(meshes[1], null, leaf, 0, 900, null)
    list.push(meshes[0], null, bark, 0, 900, null)
  })
  // The map's own order, one per record (three/props.ts, the flicker fix),
  // and within a record its opaque faces first (dll 0x1000D6C7..0x1000D797).
  expect(order).toEqual(meshes)
})
