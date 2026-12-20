// The ANIMALS, DRAWN: each bird, bee, butterfly and leaping fish the engine
// holds (lib/game/animalFlock.ts) as the model its draw shows now, out of the
// map's own archive, at half size, where the engine says it is.
//
// The draw 0x45E110 puts the model at the body's point and turns it by the
// body's 3×3 (`objects/animals.md` § Drawn); a model the map's MAD lacks draws
// nothing (0x45E1BD), and so does a map without it here: DEMO, DEMO2, EASY,
// HILLBASE and the six GEN maps have BYRD2 alone. No shadow is laid for one.
//
// The 3×3 is the last builder the animal called (`AnimalTurn`): its birth's
// `Rx·Ry·Rz` or its update's `Ry·Rx·Rz` (`movement/turned-bodies.md`). Each exe
// turn becomes this scene's the way the ambient airship's does
// (three/airshipArt.ts): the turn about the vertical as it is, in radians, the
// turn about the model's own x the other way, flipped into Y-down; the turn
// about its z, which only a fish's tumble has, as it is.
//
// The rules are the engine's and pure; this file owns meshes.
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { AnimalView } from '../../../lib/game/animalFlock'
import type { AnimalTurn } from '../../../lib/game/animals'
import { ANGLE_UNITS } from '../../../lib/game/targeting'
import type { Point } from '../../../lib/game/pose'
import { MODEL_SCALE } from '../../../lib/game/scale'

const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)

const radians = (units: number): number => (units / ANGLE_UNITS) * 2 * Math.PI

export interface AnimalArt {
  /** Put every animal where it is drawn now, `at` being where between the
   * engine's last two steps (three/tween.ts). Once a frame. */
  draw(animals: readonly AnimalView[], at: (animal: AnimalView) => Point): void
  /** The meshes up, by animal — what a spec measures. */
  drawn(): readonly THREE.Mesh[]
  /** Take them off the picture, or put them back — a paint check draws with
   * and without. */
  paint(live: boolean): void
  dispose(): void
}

/** The exe's turn as this scene's quaternion. */
function turnOf(turn: AnimalTurn, into: THREE.Quaternion): THREE.Quaternion {
  const y = new THREE.Quaternion().setFromAxisAngle(Y, radians(turn.y))
  const x = new THREE.Quaternion().setFromAxisAngle(X, -radians(turn.x))
  const z = new THREE.Quaternion().setFromAxisAngle(Z, radians(turn.z))
  if (turn.order === 'yxz') return into.copy(y).multiply(x).multiply(z)
  return into.copy(x).multiply(y).multiply(z)
}

export function createAnimalArt(root: THREE.Object3D, spawn: (name: string) => THREE.Mesh | null): AnimalArt {
  /** One mesh per animal and model: a bird's wings swap its mesh. */
  const meshes = new Map<AnimalView['id'], THREE.Mesh>()
  /** Models the archive lacks, said once each. */
  const missing = new Set<string>()
  let live = true

  const meshFor = (animal: AnimalView): THREE.Mesh | null => {
    const had = meshes.get(animal.id)
    if (had !== undefined && had.name === animal.model) return had
    if (had !== undefined) {
      root.remove(had)
      meshes.delete(animal.id)
    }
    const mesh = spawn(animal.model)
    if (mesh === null) {
      // The exe's draw with no model draws nothing (0x45E1BD): ten maps' bees
      // and butterflies, and their birds' BYRD21 frames.
      if (!missing.has(animal.model)) console.warn(`animalArt: no ${animal.model} in this map's archive`)
      missing.add(animal.model)
      return null
    }
    mesh.scale.setScalar(MODEL_SCALE)
    meshes.set(animal.id, mesh)
    root.add(mesh)
    return mesh
  }

  return {
    draw(animals, at) {
      const seen = new Set<AnimalView['id']>()
      for (const animal of animals) {
        const mesh = meshFor(animal)
        if (mesh === null) continue
        seen.add(animal.id)
        const where = at(animal)
        mesh.position.set(where.x, where.y, where.z)
        turnOf(animal.turn, mesh.quaternion)
        mesh.visible = live
      }
      for (const [id, mesh] of meshes) {
        if (seen.has(id)) continue
        root.remove(mesh)
        meshes.delete(id)
      }
    },
    drawn: () => [...meshes.values()],
    paint(on) {
      live = on
      for (const mesh of meshes.values()) mesh.visible = on
    },
    dispose() {
      for (const mesh of meshes.values()) root.remove(mesh)
      meshes.clear()
    }
  }
}
