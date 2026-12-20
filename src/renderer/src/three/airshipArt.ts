// The AIRSHIPS, DRAWN: `AIRSHIP1` out of the map's own archive, at half size,
// wherever the engine says each one is — the strike airships
// (lib/game/airships.ts) through one of these, the ambient one
// (lib/game/ambientAirships.ts) through another, so each is measured and
// painted on its own.
//
// The vehicle constructor builds kind 5's art through the map archive's own
// entry for object 450 at a scale of 0x800 (`objects/vehicle-art.md`, 0x45E3A0,
// 0x45E443), and every one of the 61 archives carries it (`vehicle-art.py`); so
// it comes off the map like the rockets and the boots (lib/game/ammo.ts). Its
// hull points along its flight, its +x forward (`objects/vehicles.md`, the
// drive) — the turn every placed record's art takes from its yaw
// (lib/formats/pog.ts, `modelRotationY`), here from the engine's heading —
// and after the yaw a ROLL about that +x, which the ambient airship banks by
// (`objects/airship.md`, 0x4A9660 at 0x49CB25) and the strike airship never
// does, turned about the vertical alone (0x4A95A0 with 0, a, 0).
//
// The rules are the engine's and pure; this file owns meshes.
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { AIRSHIP_MODEL } from '../../../lib/game/ammo'
import type { AirshipView } from '../../../lib/game/airships'
import { ANGLE_UNITS } from '../../../lib/game/targeting'
import { modelRotationY } from '../../../lib/formats/pog'
import type { Point } from '../../../lib/game/pose'
import { MODEL_SCALE } from '../../../lib/game/scale'

const UP = new THREE.Vector3(0, 1, 0)
/** The hull's own forward axis, its roll's (lib/game/ambientAirships.ts). */
const ALONG = new THREE.Vector3(1, 0, 0)

export interface AirshipArt {
  /** Put every airship where it is drawn now, `at` being where between the
   * engine's last two steps (three/tween.ts), rolled by `roll` — 4096ths,
   * game space, positive lifting the hull's +z side
   * (lib/game/ambientAirships.ts, `AmbientView`). Once a frame. */
  draw<Ship extends AirshipView>(ships: readonly Ship[], at: (ship: Ship) => Point, roll: (ship: Ship) => number): void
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
  const banked = new THREE.Quaternion()

  return {
    draw(ships, at, roll) {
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
        mesh.quaternion.multiply(banked.setFromAxisAngle(ALONG, (roll(ship) / ANGLE_UNITS) * 2 * Math.PI))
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
