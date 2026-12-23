// One ring of light, as a mesh: a flat band on the horizontal.
//
// The original draws a ring as `[ring+0x84]` quads — thirty-two — spanning the
// previous angle to the current one, outer radius `[+0x86]` and inner
// `[+0x86] - [+0x8C]`, both in the **XZ plane** at the effect's own y. It is a
// shockwave on the horizontal, not a billboard, and the colour is per vertex with
// alpha 0xff (0x48a0c0). What the radius, the width and the colour are is the
// rules' (`lib/game/effects.ts`); this lays them out, in game space (Y-down).

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { RING_DEAD, RING_SEGMENTS, RING_SWEEP, ringBand, ringColour } from '../../../lib/game/effects'
import type { Ring } from '../../../lib/game/effects'

/** Two rings of vertices, one per segment boundary, closing where the exe's
 * angle step leaves off. */
const VERTS = (RING_SEGMENTS + 1) * 2

/** One ring's mesh: a fixed-size strip whose vertices move every frame. */
export interface RingMesh {
  mesh: THREE.Mesh
  geometry: THREE.BufferGeometry
  material: THREE.MeshBasicMaterial
  position: THREE.BufferAttribute
}

export function buildRing(): RingMesh {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(VERTS * 3), 3)
  position.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  const index: number[] = []
  for (let s = 0; s < RING_SEGMENTS; s++) {
    const a = s * 2
    // Two triangles a segment: outer/inner of this boundary and the next.
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  geometry.setIndex(index)
  const material = new THREE.MeshBasicMaterial({
    // The exe writes alpha 0xff and lets the colour itself carry the fade,
    // which over a dark map means ADDING light rather than covering it.
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  })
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
  for (let s = 0; s <= RING_SEGMENTS; s++) {
    const angle = (s / RING_SEGMENTS) * RING_SWEEP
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
  // Nothing in the exe fades the alpha — the colour going dark IS the fade —
  // but an additive band never quite leaves, so the last tenth of the life
  // takes it out. The remake's own, and the only line here that is.
  band.material.opacity = Math.min(1, (RING_DEAD - one.age) / (RING_DEAD * 0.1))
}
