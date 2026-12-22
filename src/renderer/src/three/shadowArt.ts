// THE SHADOWS, drawn: one small mesh per laid shadow, its pieces on the ground
// the engine's arithmetic put them on (lib/game/shadow.ts).
//
// Every vertex carries alpha 0x40 (`library/shadow.md` § What the library does
// with it); the mesh and its material are `three/groundPieces.ts`.
//
// Game space (Y-down), under the battle's converted root.

import type * as THREE from 'three'
import type { LaidSquare } from '../../../lib/game/groundSquare'
import { SHADOW_ALPHA } from '../../../lib/game/shadow'
import type { TimImage } from '../api'
import { groundMaterial, groundMesh, groundTexture, layPieces } from './groundPieces'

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
  laid: LaidSquare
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

/**
 * `art` is `Shad_org` out of `EXPLTIMS.MAD`; null is a battle that failed to load
 * it, which draws no shadow rather than anything standing in for one.
 */
export function createShadowArt(root: THREE.Object3D, art: TimImage | null): ShadowArt {
  const map = art ? groundTexture(art) : null
  const material = map ? groundMaterial(map, SHADOW_ALPHA) : null

  const pool: { mesh: THREE.Mesh; of: string; side: number }[] = []
  let shown = true

  const make = (): THREE.Mesh | null => {
    if (!material) return null
    const mesh = groundMesh(material)
    root.add(mesh)
    return mesh
  }

  // The first one stands from the start, hidden: the battle's first frame lays
  // shadows, and what is in the scene before it has its shaders compiled before
  // it (three/shaders.ts). A hoof's print wears the same ones.
  const first = make()
  if (first) {
    first.visible = false
    pool.push({ mesh: first, of: '', side: 0 })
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
        layPieces(slot.mesh, casts[i].laid, casts[i].ground)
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
