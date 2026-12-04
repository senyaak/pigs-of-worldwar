// The STRIKE AIRSHIPS, DRAWN: `AIRSHIP1` out of the map's own archive, at
// half size, wherever the engine says each one is (lib/game/airships.ts).
//
// The vehicle constructor builds kind 5's art through the map archive's own
// entry for object 450 at a scale of 0x800 (`objects/vehicle-art.md`, 0x45E3A0,
// 0x45E443), and every one of the 61 archives carries it (`vehicle-art.py`); so
// it comes off the map like the rockets and the boots (lib/game/ammo.ts). Its
// hull points along its flight, its +x forward (`objects/vehicles.md`, the
// drive) — the turn every placed record's art takes from its yaw
// (lib/formats/pog.ts, `modelRotationY`), here from the engine's heading.
//
// The rules are the engine's and pure; this file owns meshes.
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { AIRSHIP_MODEL } from '../../../lib/game/ammo'
import type { AirshipView } from '../../../lib/game/airships'
import { modelRotationY } from '../../../lib/formats/pog'
import type { Point } from '../../../lib/game/pose'
import { MODEL_SCALE } from '../../../lib/game/scale'

const UP = new THREE.Vector3(0, 1, 0)

export interface AirshipArt {
  /** Put every airship where it is drawn now, `at` being where between the
   * engine's last two steps (three/tween.ts). Once a frame. */
  draw(ships: readonly AirshipView[], at: (ship: AirshipView) => Point): void
  /** The meshes up, by airship — what a spec measures. */
  drawn(): readonly THREE.Mesh[]
  /** Take them off the picture, or put them back — a paint check draws with
   * and without. */
  paint(live: boolean): void
  dispose(): void
}

export function createAirshipArt(root: THREE.Object3D, spawn: (name: string) => THREE.Mesh | null): AirshipArt {
  const meshes = new Map<number, THREE.Mesh>()
  let live = true

  return {
    draw(ships, at) {
      const seen = new Set<number>()
      for (const ship of ships) {
        seen.add(ship.id)
        let mesh = meshes.get(ship.id) ?? null
        if (mesh === null) {
          mesh = spawn(AIRSHIP_MODEL)
          // A map whose archive lacks the model flies its airship unseen;
          // every shipped one carries it.
          if (mesh === null) {
            console.warn(`airshipArt: no ${AIRSHIP_MODEL} in this map's archive`)
            continue
          }
          mesh.scale.setScalar(MODEL_SCALE)
          meshes.set(ship.id, mesh)
          root.add(mesh)
        }
        const where = at(ship)
        mesh.position.set(where.x, where.y, where.z)
        mesh.quaternion.setFromAxisAngle(UP, modelRotationY(ship.heading))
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
