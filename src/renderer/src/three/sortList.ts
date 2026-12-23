// THE SORT LIST — in what order the props are drawn over each other, far to
// near.
//
// `[exe]` Once a frame the draw walks the world's object list, in the order the
// objects were made (0x44E42B, effects/child-first-update.md), and files each
// placed one on the library's sort list as ONE node (0x45E246,
// objects/prop-texturing.md). Its bucket is the depth of the object's own
// position along the view, eight units to a bucket (library/coplanar-faces.md
// § One model, one entry on the sort list, dll 0x10008CA0..0x10008D19), and a
// node goes in at the HEAD of its bucket (dll 0x10008D7D..0x10008D9C). The
// flush draws the buckets far to near (weapons/fire/mark-over-projectile.md
// § The order, dll 0x10003BEF..0x10003C24), each model whole. The depth test is
// less-or-equal (dll 0x1000639B), so where two models have a face in one plane
// the one drawn LATER shows: the nearer model's, and within one bucket the one
// filed EARLIER.
//
// Here: the arts in the order they were made, and before every view each one's
// `renderOrder`, which is the first key of three's opaque sort
// (three/drawOrder.ts, `opaqueOrder`). Nothing is allocated for it.

import * as THREE from 'three'

/** How deep a bucket is, in world units (dll 0x10008D19). */
const BUCKET_DEPTH = 8
/** The farthest bucket (the test at dll 0x10008D1C). Past it the original files
 * nothing; it is 80000 units off, and no map is half as wide. */
const LAST_BUCKET = 9999
/** The most nodes the original's list holds (dll 0x10008D2D), and so the room
 * each bucket needs in the drawing order. */
const NODES = 8000
/** The props' first place in the drawing order: after the sky, the water grid,
 * the ground, and what is laid or flies at 0 and 1 (three/mineGround.ts,
 * three/shots.ts). The order among those and the props is
 * https://github.com/senyaak/pigs-of-worldwar/issues/1133. */
const FIRST = 2

type RenderOrder = THREE.Object3D['renderOrder']

/**
 * The bucket of an object standing at `at`, seen from `eye` along the unit
 * vector `along`, all in one space. The position and the eye are cut to whole
 * units first (0x45E145..0x45E19A and 0x44E327..0x44E398), then the depth.
 */
export function bucketOf(at: THREE.Vector3, eye: THREE.Vector3, along: THREE.Vector3): number {
  const depth =
    (Math.trunc(at.x) - Math.trunc(eye.x)) * along.x +
    (Math.trunc(at.y) - Math.trunc(eye.y)) * along.y +
    (Math.trunc(at.z) - Math.trunc(eye.z)) * along.z
  return Math.floor(Math.trunc(Math.abs(depth)) / BUCKET_DEPTH)
}

/** When the object filed `place`th this frame, into `bucket`, is drawn: a
 * nearer bucket after a farther one, and within one the earlier filed last. */
export const drawnAt = (bucket: number, place: number): RenderOrder =>
  FIRST + (LAST_BUCKET - bucket) * NODES + (NODES - 1 - place)

export interface SortList {
  /** Put an art at the end of the list, as an object just made is. It hangs
   * straight in game space: its own position is the object's. */
  file(art: THREE.Object3D): void
  /** Put `art`, a child of `carrier`, right behind it: a barrel is an object of
   * its own, made by its carrier's constructor (objects/load-order.md § The
   * extra objects a record's constructor makes). */
  fileOn(carrier: THREE.Object3D, art: THREE.Object3D): void
  /** Take an art off the list, and what was filed on it. */
  remove(art: THREE.Object3D): void
  /** Set every art's `renderOrder` for one view of it. Once a view, when the
   * camera's matrices and the arts' are up to date. */
  order(camera: THREE.Camera): void
}

/** One art, and the carrier it hangs on. */
interface Filed {
  art: THREE.Object3D
  carrier: THREE.Object3D | null
}

export function createSortList(): SortList {
  /** In the order they were made, so an entry's index is its place in the
   * frame's filing: the original's list only ever appends (0x4A7DB0). */
  const filed: Filed[] = []
  const at = new THREE.Vector3()
  const eye = new THREE.Vector3()
  const along = new THREE.Vector3()

  return {
    file(art) {
      filed.push({ art, carrier: null })
    },
    fileOn(carrier, art) {
      const owner = filed.findIndex((one) => one.art === carrier)
      if (owner < 0) throw new Error(`${art.name} hangs on ${carrier.name}, which is not on the sort list`)
      filed.splice(owner + 1, 0, { art, carrier })
    },
    remove(art) {
      for (let place = filed.length - 1; place >= 0; place--) {
        if (filed[place].art === art || filed[place].carrier === art) filed.splice(place, 1)
      }
    },
    order(camera) {
      // Into game space, where the arts' positions are whole units as the map
      // has them: the battle's root is a half turn about x, so game (x, y, z)
      // is world (x, -y, -z).
      const view = camera.matrixWorld.elements
      along.set(view[8], -view[9], -view[10])
      eye.set(view[12], -view[13], -view[14])
      for (let place = 0; place < filed.length; place++) {
        const { art, carrier } = filed[place]
        at.copy(art.position)
        if (carrier) at.applyMatrix4(carrier.matrix)
        art.renderOrder = drawnAt(bucketOf(at, eye, along), place)
      }
    }
  }
}

/** Run `order` before every view of `scene`, whichever camera it is through,
 * until disposed. */
export function orderEachView(scene: THREE.Scene, order: (camera: THREE.Camera) => void): { dispose(): void } {
  const before = scene.onBeforeRender
  scene.onBeforeRender = (_renderer, _scene, camera) => order(camera)
  return {
    dispose() {
      scene.onBeforeRender = before
    }
  }
}
