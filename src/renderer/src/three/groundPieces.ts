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
// sorted by distance with the rest of what blends — with the square's centre as
// the mesh's own place, which is what that sort measures. No light touches it,
// and none is added to the ground (docs/facts/terrain.md).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { LaidSquare } from '../../../lib/game/groundSquare'
import type { TimImage } from '../api'

/** The library's alpha test, which drops a fragment under 8 of 255 — an image's
 * filtered rim among it (`library/notes.md` § Sprite TIM transparency,
 * 0x10006540). */
const ALPHA_CUT = 8 / 255

/** Four pieces at most, two triangles each. */
const MOST_VERTICES = 4 * 6

/** The fan from a piece's first corner (0x100042D6): (0,1,2) and (0,2,3). */
const FAN = [0, 1, 2, 0, 2, 3]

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
    side: THREE.DoubleSide,
    // The pieces sit 5 up, but a piece's fan need not split its tile along
    // the ground's own diagonal; the bias keeps the two from fighting where
    // they meet.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  })

/** A mesh with room for any square's pieces, with none laid on it yet. */
export function groundMesh(material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(MOST_VERTICES * 3), 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(MOST_VERTICES * 2), 2))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  return mesh
}

/** Lay the square's pieces on the mesh, which stands at the square's centre on
 * `ground`, the terrain there. */
export function layPieces(mesh: THREE.Mesh, laid: LaidSquare, ground: number): void {
  mesh.position.set(laid.x, ground, laid.z)
  const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute
  let at = 0
  for (const piece of laid.pieces) {
    for (const index of FAN) {
      const corner = piece[index]
      position.setXYZ(at, corner.x - laid.x, corner.y - ground, corner.z - laid.z)
      uv.setXY(at, corner.u, corner.v)
      at++
    }
  }
  position.needsUpdate = true
  uv.needsUpdate = true
  mesh.geometry.setDrawRange(0, at)
  mesh.geometry.computeBoundingSphere()
}
