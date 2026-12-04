// THE SHADOWS, drawn: one small mesh per laid shadow, its pieces on the ground
// the engine's arithmetic put them on (lib/game/shadow.ts).
//
// What the exe hands its library is a square of `Shad_org` per piece, every
// vertex white at alpha 0x40, blended SRCALPHA:INVSRCALPHA with the texture's
// own alpha, the alpha test at 8, the depth buffer tested and written, and
// drawn after the landscape among the models by distance (`library/shadow.md`
// § What the library does with it). Here that is an unlit, see-through
// material, so three draws it in its transparent pass — after the ground, and
// sorted by distance with the rest of what blends — with the disc's centre as
// the mesh's own place, which is what that sort measures. No light touches it,
// and none is added to the ground (docs/facts/terrain.md).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { SHADOW_ALPHA, SHADOW_ALPHA_CUT } from '../../../lib/game/shadow'
import type { LaidShadow } from '../../../lib/game/shadow'
import type { TimImage } from '../api'

/** One drawn shadow, as a spec reads it back: who cast it, the centre of its
 * square on the ground (game space) and its side. */
export interface DrawnShadow {
  of: string
  x: number
  y: number
  z: number
  side: number
}

/** A shadow to draw this frame: whose it is, and where it was laid. */
export interface ShadowCast {
  of: string
  laid: LaidShadow
  /** The ground at the square's centre, game space — where its mesh stands. */
  ground: number
}

export interface ShadowArt {
  /** Draw exactly these and nothing else. Once a frame. */
  draw(casts: readonly ShadowCast[]): void
  /** The shadows on the scene now — the scene's own word, read off its meshes. */
  drawn(): DrawnShadow[]
  /** Take every shadow off the picture, or put them back; it stays until put
   * back — a paint check's with and without over one frozen frame. */
  show(visible: boolean): void
  dispose(): void
}

/** Four pieces at most, two triangles each. */
const MOST_VERTICES = 4 * 6

/** The fan from a piece's first corner (0x100042D6): (0,1,2) and (0,2,3). */
const FAN = [0, 1, 2, 0, 2, 3]

/**
 * `art` is `Shad_org` out of `EXPLTIMS.MAD`; null is a battle that failed to load
 * it, which draws no shadow rather than anything standing in for one.
 */
export function createShadowArt(root: THREE.Object3D, art: TimImage | null): ShadowArt {
  const map = art ? new THREE.DataTexture(art.rgba, art.width, art.height, THREE.RGBAFormat) : null
  if (map) {
    map.flipY = false
    // The library's linear filters on stage 0 (0x10006521, 0x10006535).
    map.magFilter = THREE.LinearFilter
    map.minFilter = THREE.LinearFilter
    map.colorSpace = THREE.SRGBColorSpace
    map.needsUpdate = true
  }
  const material = map
    ? new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        opacity: SHADOW_ALPHA,
        alphaTest: SHADOW_ALPHA_CUT,
        depthWrite: true,
        side: THREE.DoubleSide,
        // The pieces sit 5 up, but a piece's fan need not split its tile along
        // the ground's own diagonal; the bias keeps the two from fighting where
        // they meet.
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      })
    : null

  const pool: { mesh: THREE.Mesh; of: string; side: number }[] = []
  let shown = true

  const make = (): THREE.Mesh | null => {
    if (!material) return null
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(MOST_VERTICES * 3), 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(MOST_VERTICES * 2), 2))
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    root.add(mesh)
    return mesh
  }

  const lay = (mesh: THREE.Mesh, cast: ShadowCast): void => {
    const { laid, ground } = cast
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

  return {
    draw(casts) {
      for (let i = 0; i < casts.length; i++) {
        if (i >= pool.length) {
          const mesh = make()
          if (!mesh) return
          pool.push({ mesh, of: '', side: 0 })
        }
        const slot = pool[i]
        lay(slot.mesh, casts[i])
        slot.of = casts[i].of
        slot.side = 2 * casts[i].laid.r
        slot.mesh.visible = shown
      }
      // The slots left over are drawn by nobody until a frame needs them again.
      for (let i = casts.length; i < pool.length; i++) {
        pool[i].mesh.visible = false
        pool[i].of = ''
      }
    },
    drawn() {
      return pool
        .filter((slot) => slot.of !== '' && slot.mesh.visible)
        .map((slot) => ({
          of: slot.of,
          x: slot.mesh.position.x,
          y: slot.mesh.position.y,
          z: slot.mesh.position.z,
          side: slot.side
        }))
    },
    show(visible) {
      shown = visible
      for (const slot of pool) if (slot.of !== '') slot.mesh.visible = visible
    },
    dispose() {
      for (const slot of pool) {
        root.remove(slot.mesh)
        slot.mesh.geometry.dispose()
      }
      pool.length = 0
      if (material) material.dispose()
      if (map) map.dispose()
    }
  }
}
