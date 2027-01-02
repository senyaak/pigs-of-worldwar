// A SQUARE LAID ON THE GROUND, drawn: the mesh and the material a shadow
// (three/shadowArt.ts) and a ground mark (three/groundMarkArt.ts) both wear.
//
// The exe hands both to its library through the same call and the same arm
// (`PlacePolyInWorld`, 0x1000407D; `library/shadow.md` § What the library does
// with it, `effects/hoof-print.md` § The draw and the end): a white vertex at
// the caller's alpha, blended SRCALPHA:INVSRCALPHA with the texture's own alpha,
// the alpha test at 8, the depth buffer tested and written, drawn after the
// landscape among the models by distance. Here that is an unlit, see-through
// material, so three draws it in its transparent pass — after the ground, and
// sorted by distance with the rest of what blends, by the mesh's own place: a
// shadow's is its square's centre, and a mark's piece stands at its first corner,
// which is what the library sorts it by. No light touches it,
// and none is added to the ground (docs/facts/terrain.md).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { SquarePiece } from '../../../lib/game/groundSquare'
import type { Point } from '../../../lib/game/pose'
import type { TimImage } from '../api'
import { TOP_SIDE } from './topSide'

/** The library's alpha test, which drops a fragment under 8 of 255 — an image's
 * filtered rim among it (`library/notes.md` § Sprite TIM transparency,
 * 0x10006540). */
const ALPHA_CUT = 8 / 255

/** The fan from a piece's first corner (0x100042D6): (0,1,2) and (0,2,3), both
 * clockwise as seen from above (three/topSide.ts). */
const FAN = [0, 1, 2, 0, 2, 3]

/** The most a square cut once an axis comes to. */
const CUT_ONCE = 4

/** The image as the pieces wear it: its first row at v 0, the library's linear
 * filters on stage 0 (0x10006521, 0x10006535). */
export function groundTexture(art: TimImage): THREE.DataTexture {
  const map = new THREE.DataTexture(art.rgba, art.width, art.height, THREE.RGBAFormat)
  map.flipY = false
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearFilter
  map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  return map
}

export const groundMaterial = (map: THREE.Texture, opacity: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    opacity,
    alphaTest: ALPHA_CUT,
    depthWrite: true,
    side: TOP_SIDE,
    // The pieces sit 5 up, but a piece's fan need not split its tile along
    // the ground's own diagonal; the bias keeps the two from fighting where
    // they meet.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  })

/** A mesh with room for this many pieces, with none laid on it yet. */
export function groundMesh(material: THREE.Material, pieces = CUT_ONCE): THREE.Mesh {
  const vertices = pieces * FAN.length
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(vertices * 3), 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(vertices * 2), 2))
  return new THREE.Mesh(geometry, material)
}

/** Lay these pieces on the mesh, which stands at `origin`. */
export function layPieces(mesh: THREE.Mesh, pieces: readonly SquarePiece[], origin: Point): void {
  mesh.position.set(origin.x, origin.y, origin.z)
  const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute
  let at = 0
  for (const piece of pieces) {
    for (const index of FAN) {
      const corner = piece[index]
      position.setXYZ(at, corner.x - origin.x, corner.y - origin.y, corner.z - origin.z)
      uv.setXY(at, corner.u, corner.v)
      at++
    }
  }
  position.needsUpdate = true
  uv.needsUpdate = true
  mesh.geometry.setDrawRange(0, at)
  mesh.geometry.computeBoundingSphere()
}
