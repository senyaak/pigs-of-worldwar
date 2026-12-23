// One ring of light, as a mesh: a flat band on the horizontal.
//
// The original draws a ring as thirty-three quads, one more than `[ring+0x84]`
// (`RING_QUADS`), each from the last angle to the next, the thirty-third past a
// whole turn and over the start of the first: outer radius `[+0x86]` and inner
// `[+0x86] - [+0x8C]`, both in the **XZ plane** at the effect's own y. It is a
// shockwave on the horizontal, not a billboard, and the colour is per vertex with
// alpha 0xff (0x48a0c0). What the radius, the width and the colour are is the
// rules' (`lib/game/effects.ts`); this lays them out, in game space (Y-down).

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { RING_QUADS, RING_STEP, ringBand, ringColour } from '../../../lib/game/effects'
import type { Ring } from '../../../lib/game/effects'

/** An outer and an inner vertex at each quad's start, and at the last one's end. The
 * strip is not joined to its start: its end lies over it. */
const VERTS = (RING_QUADS + 1) * 2

/** One ring's mesh: a fixed-size strip whose vertices move every frame. */
export interface RingMesh {
  mesh: THREE.Mesh
  geometry: THREE.BufferGeometry
  material: THREE.MeshBasicMaterial
  position: THREE.BufferAttribute
}

/**
 * A ring's material: light, seen from one side.
 *
 * The exe writes alpha 0xff and lets the colour itself carry the fade, which over a
 * dark map means ADDING light rather than covering it (ONE : ONE, _d3d.dll
 * 0x10003FB3, 0x10003FC2). Nothing thins it besides, to its last frame.
 *
 * **Of each triangle the one side is drawn whose corners turn clockwise on the
 * screen** (the culling state at _d3d.dll 0x10006404; `effects/ring.md` § Only one
 * side of it is drawn). three.js calls the other one the front, and the battle's root
 * is a rotation, which turns no triangle over, so with the corners in the exe's order
 * (`buildRing`) that is the back.
 */
const ringLight = (): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide
  })

/**
 * A ring's mesh, its corners not yet laid out.
 *
 * **Which two triangles a segment is cut into, and which way round each goes, is the
 * exe's**: a fan of the outer corner at its start, the outer and the inner one at its
 * end and the inner one at its start (0x48A296..0x48A37D; _d3d.dll 0x10004066). It is
 * seen: with the radius between 0 and the width the two triangles of a segment face
 * opposite ways, and either side shows a star of needles.
 */
export function buildRing(): RingMesh {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(VERTS * 3), 3)
  position.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  const index: number[] = []
  for (let s = 0; s < RING_QUADS; s++) {
    // Outer, then inner, at this boundary and at the next.
    const [outer, inner, nextOuter, nextInner] = [0, 1, 2, 3].map((corner) => s * 2 + corner)
    index.push(outer, nextOuter, nextInner, outer, nextInner, inner)
  }
  geometry.setIndex(index)
  const material = ringLight()
  return { mesh: new THREE.Mesh(geometry, material), geometry, material, position }
}

/**
 * Lay one ring's vertices out, at the exe's own radius and width: world units,
 * with no scale.
 *
 * The exe adds the radius straight to the effect's position, no matrix involved
 * (`effects/ring.md`, 0x48a0c0), and that world holds the same pig as this one:
 * its models are drawn at half size too (docs/facts/space-and-scale.md, 0x45de90,
 * 0x45e443), and a pig stands 320 in both (`PIG_HEIGHT`, `lib/game/obstacles.ts`).
 * So a bayonet's ring, out to 175 (`effects/melee-and-breaking.md`, row 0x0A), is
 * over half a pig across its radius in both (e2e/002/bayonet-ring.spec.ts).
 */
export function shapeRing(band: RingMesh, one: Ring): void {
  const { outer, inner } = ringBand(one)
  const array = band.position.array as Float32Array
  for (let s = 0; s <= RING_QUADS; s++) {
    const angle = s * RING_STEP
    const sin = Math.sin(angle)
    const cos = Math.cos(angle)
    const at = s * 6
    array[at] = one.x + cos * outer
    array[at + 1] = one.y
    array[at + 2] = one.z + sin * outer
    array[at + 3] = one.x + cos * inner
    array[at + 4] = one.y
    array[at + 5] = one.z + sin * inner
  }
  band.position.needsUpdate = true
  band.geometry.computeBoundingSphere()
  setByteColour(band.material.color, ringColour(one))
}
