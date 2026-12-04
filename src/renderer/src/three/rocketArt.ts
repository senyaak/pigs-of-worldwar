// Rockets, DRAWN — the round's own model on each shot that has one, nose
// along its flight.
//
// The 15 ROCKET's round and the 16 GUIDED MISSILE fly as `WE_ROCKT`, rows 434
// and 422 of the object name table (`weapons/missiles.md`, the rows table;
// lib/game/ammo.ts). Where they are and what they hit is the engine's
// (`lib/game/bullets.ts`, `lib/game/guided.ts`); this file owns meshes and
// nothing else. The smoke behind them stays with three/shots.ts, which draws
// no sphere for a shot that wears a model.
//
// The model comes off the MAP's archive and nowhere else, as the engine's
// model builder takes it (0x45E3A0 → 0x4A6D00, lib/game/ammo.ts): a map
// without it draws nothing, never a stand-in.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { FlightShot } from '../../../lib/game/snapshot'
import type { Point } from '../../../lib/game/pose'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { projectileModel } from '../../../lib/game/ammo'
import { NOSE_AXIS, noseAlong } from './noseAlong'

/** A rocket's mesh as it was last drawn: the model's name, off the node
 * itself; where the node stands, where its nose points and where its own +x
 * points (how it stands round the nose), all in the root's game space; and the
 * extent of its geometry in MODEL units. */
export interface DrawnRocket {
  name: string
  at: Point
  nose: Point
  side: Point
  box: { min: Point; max: Point }
}

export interface RocketArt {
  /** Show a model on exactly those of `live` whose round has one, and nothing
   * for the rest. Once a frame. `where` is where to DRAW one — between the
   * last two steps (three/tween.ts). */
  draw(live: readonly FlightShot[], where: (shot: FlightShot) => Point): void
  /** Every rocket's mesh on the scene — what a spec reads to know WHICH model
   * is drawn and which way it points. */
  drawn(): DrawnRocket[]
  /** Take every rocket's mesh off the picture, or put it back: a paint check's
   * with and without. Stays until put back. */
  show(visible: boolean): void
  /** Draw one shot's mesh this solid, 0..1, from now on — the model's alpha
   * out of the draw (a doused jetpack's pack, lib/game/packLook.ts). After
   * `draw` has placed it this frame. */
  fade(id: FlightShot['id'], opacity: number): void
  dispose(): void
}

/** Scratch, reused: reading a pose back must not allocate per mesh. */
const nose = new THREE.Vector3()
const side = new THREE.Vector3()
/** The model's own +x. */
const SIDE_AXIS = new THREE.Vector3(1, 0, 0)

export function createRocketArt(
  root: THREE.Object3D,
  /** A fresh mesh of one of the MAP's models by name (three/props.ts). */
  spawn: (name: string) => THREE.Mesh | null
): RocketArt {
  /** The mesh drawn for each shot, by the shot's own id — a shot keeps its
   * mesh for its whole flight, and one gone takes its mesh with it. */
  const meshes = new Map<FlightShot['id'], THREE.Mesh>()
  /** `show`'s switch. */
  let shown = true
  /** The materials of a mesh drawn faded: its own copies, since the map's are
   * shared with every other copy of the model (three/props.ts). */
  const faded = new Map<FlightShot['id'], THREE.Material[]>()

  const drop = (id: FlightShot['id'], mesh: THREE.Mesh): void => {
    mesh.removeFromParent()
    meshes.delete(id)
    const own = faded.get(id)
    if (own === undefined) return
    for (const one of own) one.dispose()
    faded.delete(id)
  }

  return {
    draw(live, where) {
      const flying = new Set<FlightShot['id']>()
      for (const shot of live) {
        const name = projectileModel(shot.skill)
        if (name === null) continue
        let mesh = meshes.get(shot.id)
        if (mesh === undefined) {
          const made = spawn(name)
          // The map lacks it: nothing is drawn, as the engine draws nothing.
          if (made === null) continue
          made.scale.setScalar(MODEL_SCALE)
          root.add(made)
          meshes.set(shot.id, made)
          mesh = made
        }
        flying.add(shot.id)
        mesh.visible = shown
        noseAlong(mesh, shot.vx, shot.vy, shot.vz)
        const at = where(shot)
        mesh.position.set(at.x, at.y, at.z)
      }
      for (const [id, mesh] of meshes) if (!flying.has(id)) drop(id, mesh)
    },
    drawn: () =>
      [...meshes.values()].flatMap((mesh) => {
        // Shared geometry, so it is measured once and kept.
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        const extent = mesh.geometry.boundingBox
        if (!extent) return []
        nose.copy(NOSE_AXIS).applyQuaternion(mesh.quaternion)
        side.copy(SIDE_AXIS).applyQuaternion(mesh.quaternion)
        const { min, max } = extent
        return [
          {
            name: mesh.name,
            at: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
            nose: { x: nose.x, y: nose.y, z: nose.z },
            side: { x: side.x, y: side.y, z: side.z },
            box: { min: { x: min.x, y: min.y, z: min.z }, max: { x: max.x, y: max.y, z: max.z } }
          }
        ]
      }),
    show(visible) {
      shown = visible
      for (const mesh of meshes.values()) mesh.visible = visible
    },
    fade(id, opacity) {
      const mesh = meshes.get(id)
      if (mesh === undefined) return
      let own = faded.get(id)
      if (own === undefined) {
        const shared = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        own = shared.map((one) => {
          const copy = one.clone()
          copy.transparent = true
          copy.depthWrite = false
          return copy
        })
        faded.set(id, own)
        mesh.material = Array.isArray(mesh.material) ? own : own[0]
      }
      for (const one of own) {
        one.opacity = opacity
        // A model is built with an alpha test to punch its keyed texels out
        // (three/modelMesh.ts), and the shader discards a fragment whose final
        // alpha is under it: it comes down with the fade, or the fade is the
        // model vanishing. A keyed texel, alpha 0, is still cut.
        if ('alphaTest' in one && one.alphaTest > 0) one.alphaTest = opacity / 2
      }
    },
    // The geometry and materials are the map's, shared with every other copy
    // (three/props.ts owns them), so only the meshes go.
    dispose() {
      for (const [id, mesh] of meshes) drop(id, mesh)
    }
  }
}
