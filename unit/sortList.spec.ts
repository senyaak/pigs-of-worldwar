// Which prop is drawn over which (#1043): the exe's sort list, far to near by
// buckets of the view's depth, and within a bucket the one filed later first.
//
// `[exe]` library/coplanar-faces.md § One model, one entry on the sort list
// (`_d3d.dll` 0x10008CA0..0x10008DAB) and weapons/fire/mark-over-projectile.md
// § The order (dll 0x10003BEF..0x10003C24). The depth test is less-or-equal
// (dll 0x1000639B), so of two faces in one plane the later drawn one shows:
// "shows" below is "drawn later". The canvas is asserted in
// e2e/002/prop-order-paint.spec.ts. Pure, no Electron.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'
import { WebGLRenderList } from 'three/src/renderers/webgl/WebGLRenderLists.js'
import type { RenderItem } from 'three'

import { opaqueOrder } from '../src/renderer/src/three/drawOrder'
import { buildMapProps } from '../src/renderer/src/three/props'
import type { MapProps } from '../src/renderer/src/three/props'
import { bucketOf, createSortList, drawnAt } from '../src/renderer/src/three/sortList'
import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'

/** Game space, as the props' positions are. */
const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)

/** A camera at a game-space point, looking at another: the battle's root is a
 * half turn about x, so game (x, y, z) is world (x, -y, -z). */
function looking(eye: THREE.Vector3, toward: THREE.Vector3): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(eye.x, -eye.y, -eye.z)
  camera.lookAt(toward.x, -toward.y, -toward.z)
  camera.updateMatrixWorld(true)
  return camera
}

/** Field 3 is the record's own number, 0..2 its x, y, z. */
const record = (id: number, x: number, z: number): MapObject => {
  const fields = new Int16Array(32)
  ;[fields[0], fields[2], fields[3]] = [x, z, id]
  return objectFromFields('CARD', fields)
}

/** Props of one model, a single opaque card, at these records. */
const placed = (...records: MapObject[]): MapProps =>
  buildMapProps(records, [
    {
      name: 'CARD',
      model: {
        positions: new Float32Array([0, 0, 0, 64, 0, 0, 0, 64, 0]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
        uvs: new Float32Array(6),
        bones: new Uint8Array(3),
        groups: [{ texture: 0, start: 0, count: 3 }]
      },
      textures: [{ name: 'CARD', width: 1, height: 1, rgba: new Uint8Array([9, 9, 9, 255]) }],
      boards: []
    }
  ] as unknown as Parameters<typeof buildMapProps>[1])

/** The record ids in the order three draws them through this camera. */
function drawn(props: MapProps, camera: THREE.Camera, ids: readonly number[]): number[] {
  props.group.updateMatrixWorld(true)
  props.order(camera)
  const list = new WebGLRenderList(undefined as never)
  list.init()
  const byMesh = new Map<THREE.Object3D, number>()
  for (const id of ids) {
    const mesh = props.meshOf(id)
    if (!(mesh instanceof THREE.Mesh)) throw new Error(`no record ${id} is drawn`)
    byMesh.set(mesh, id)
    list.push(mesh, null, mesh.material[0], 0, 0, null)
  }
  list.sort(opaqueOrder, () => 0, false)
  return list.opaque.map((item: RenderItem) => byMesh.get(item.object) ?? -1)
}

test('R1 (#1043) of two props in different buckets the nearer one shows, from either side', { tag: '@nodata' }, () => {
  const props = placed(record(1, 0, 0), record(2, 0, 512))
  // exe: library/coplanar-faces.md, dll 0x10008D14..0x10008D19 (the bucket);
  // weapons/fire/mark-over-projectile.md, dll 0x10003BEF..0x10003C24 (far to
  // near); LESSEQUAL dll 0x1000639B — the nearer one is drawn last. From
  // beyond z = 0 that is record 1, from beyond z = 512 it is record 2.
  expect(drawn(props, looking(at(0, 0, -1000), at(0, 0, 0)), [1, 2])).toEqual([2, 1])
  expect(drawn(props, looking(at(0, 0, 2000), at(0, 0, 0)), [1, 2])).toEqual([1, 2])
})

test('R1 (#1043) a bucket is eight whole units of |depth| along the view', { tag: '@nodata' }, () => {
  const along = at(0, 0, 1)
  const bucket = (z: number, eye = 0): number => bucketOf(at(5000, 300, z), at(0, 0, eye), along)
  // exe: library/coplanar-faces.md, dll 0x10008CA5..0x10008D19 — the depth
  // along the view alone, cut to a whole number, its sign dropped, over 8.
  expect([bucket(0), bucket(7), bucket(8), bucket(15), bucket(16), bucket(-8)]).toEqual([0, 0, 1, 1, 2, 1])
  // exe: the object's position (0x45E145..0x45E19A) and the eye
  // (0x44E327..0x44E398) are cut to whole units before that.
  expect(bucket(8.9, 0.9)).toBe(1)
  expect(bucket(8, 1)).toBe(0)
})

test('R2 (#1043) within one bucket the prop filed earlier shows', { tag: '@nodata' }, () => {
  // 7 units apart in depth, both in the bucket 1000..1007; the LATER record is
  // the nearer in the first pair and the farther in the second.
  // exe: library/coplanar-faces.md, dll 0x10008D7D..0x10008D9C — a node goes in
  // at the head of its bucket, so the one filed later is drawn first; the filing
  // is in record order (0x44E42B; objects/load-order.md).
  const from = looking(at(0, 0, -1000), at(0, 0, 0))
  expect(drawn(placed(record(1, 0, 7), record(2, 0, 0)), from, [1, 2])).toEqual([2, 1])
  expect(drawn(placed(record(1, 0, 0), record(2, 0, 7)), from, [1, 2])).toEqual([2, 1])
  // One unit more and it is the next bucket: the nearer shows, whichever.
  expect(drawn(placed(record(1, 0, 8), record(2, 0, 0)), from, [1, 2])).toEqual([1, 2])
})

test('R2 (#1043) a crate the battle makes is filed after every record, a taken one no more', { tag: '@nodata' }, () => {
  const from = looking(at(0, 0, -1000), at(0, 0, 0))
  const props = placed(record(1, 0, 0), record(2, 0, 0))
  props.add(3, 'CARD', { x: 0, y: 0, z: 0, turn: { x: 0, y: 0, z: 0, w: 1 } })
  // exe: 0x4A7DB0 appends (objects/load-order.md § So).
  expect(drawn(props, from, [1, 2, 3])).toEqual([3, 2, 1])
  props.take(1)
  props.add(4, 'CARD', { x: 0, y: 0, z: 0, turn: { x: 0, y: 0, z: 0, w: 1 } })
  expect(drawn(props, from, [2, 3, 4])).toEqual([4, 3, 2])
})

test('R1 (#1043) a prop that has moved is sorted where it now stands', { tag: '@nodata' }, () => {
  const from = looking(at(0, 0, -1000), at(0, 0, 0))
  const props = placed(record(1, 0, 0), record(2, 0, 512))
  expect(drawn(props, from, [1, 2])).toEqual([2, 1])
  // exe: 0x45E122..0x45E19A — the body's own position, read afresh each frame.
  props.pose(1, { x: 0, y: 0, z: 1024, turn: { x: 0, y: 0, z: 0, w: 1 } })
  expect(drawn(props, from, [1, 2])).toEqual([1, 2])
})

test('(#1043) a barrel stands in its own bucket, right behind its carrier in the filing', { tag: '@nodata' }, () => {
  const list = createSortList()
  const [carrier, barrel, next] = [new THREE.Object3D(), new THREE.Object3D(), new THREE.Object3D()]
  list.file(carrier)
  list.file(next)
  list.fileOn(carrier, barrel)
  carrier.add(barrel)
  // A quarter turn of the carrier: its +x, down which the barrel hangs, is
  // game −z, toward the eye.
  carrier.rotation.y = Math.PI / 2
  barrel.position.set(320, 0, 0)
  carrier.updateMatrix()
  const from = looking(at(0, 0, -1000), at(0, 0, 0))
  list.order(from)
  // exe: objects/load-order.md § The extra objects a record's constructor makes
  // (the barrel is appended before the next record's object); bucket 1000 / 8 of
  // the carrier's centre, 680 / 8 of the hinge.
  expect(carrier.renderOrder).toBe(drawnAt(125, 0))
  expect(barrel.renderOrder).toBe(drawnAt(85, 1))
  expect(next.renderOrder).toBe(drawnAt(125, 2))
  // Off the list with its carrier: the next one moves up.
  list.remove(carrier)
  list.order(from)
  expect(next.renderOrder).toBe(drawnAt(125, 0))
})

test('(#1043) no two props share a place in the drawing order', { tag: '@nodata' }, () => {
  // Coplanar faces would flicker again if two did: three would fall back to its
  // own distance (docs/facts/prop-order.md). The last place of a bucket is
  // still after the first of the next one off; 8000 nodes, dll 0x10008D2D.
  expect(drawnAt(4, 7999)).toBeGreaterThan(drawnAt(5, 0))
  expect(drawnAt(4, 0)).toBeGreaterThan(drawnAt(4, 1))
})
