// THE MOUNTS AS THEY MOVE — a hull driven, a gun turned, and the barrel hung on
// each carrier that has one (lib/game/barrel.ts).
//
// The carrier's art is the map record's own mesh (three/props.ts); this module
// moves it to where the engine says its box now is (`BattleSnapshot.mounts`)
// and hangs the barrel's model on it as a child, so the barrel goes round with
// the carrier and tilts about its own hinge. Game space (Y-down), under the
// battle's converted root.

import * as THREE from 'three'
import type { MapObject } from '../api'
import { aimRadians } from '../../../lib/game/aim'
import { barrelOfRecord } from '../../../lib/game/barrel'
import { MODEL_SCALE } from '../../../lib/game/scale'
import type { MountShot } from '../../../lib/game/snapshot'
import type { MapProps } from './props'

/** The vertical a carrier's yaw turns about. */
const UP = new THREE.Vector3(0, 1, 0)

export interface MountArt {
  /** Put every mount where the engine says it is. Once a frame. */
  draw(mounts: readonly MountShot[]): void
  /** The barrel hung on one record's carrier, or null where it has none — the
   * drawn node a spec reads (three/debug.ts). */
  barrelOf(id: number): THREE.Object3D | null
  /** Take every barrel off the picture, or put them back — a paint check
   * draws with and without (three/debug.ts). */
  show(live: boolean): void
  dispose(): void
}

export function createMountArt(objects: readonly MapObject[], props: MapProps): MountArt {
  /** Each carrier's barrel, by the carrier's record id. */
  const barrels = new Map<number, THREE.Mesh>()
  for (const object of objects) {
    const row = barrelOfRecord(object.name)
    if (!row) continue
    const carrier = props.meshOf(object.id)
    if (!carrier) continue
    // A map whose archive lacks the model shows no barrel rather than another
    // archive's — every shipped one carries all four (`objects/barrels.py`).
    const barrel = props.spawn(row.model)
    if (!barrel) continue
    barrel.name = row.model
    // The hinge, in the carrier's own frame: `forward` down the model's +x and
    // `up` up the world's vertical (`objects/barrels.md`, the row at 0x4C2D60).
    // The child sits inside the carrier's own MODEL_SCALE, so a world unit is
    // 1 / MODEL_SCALE of the carrier's model units, and Y counts DOWN. The
    // barrel's model is stored at the same twice-drawn size and inherits the
    // carrier's scale whole.
    barrel.position.set(row.forward / MODEL_SCALE, -row.up / MODEL_SCALE, 0)
    // Drawn in the carrier's slot of the fixed order (three/props.ts says why
    // a record keeps one).
    barrel.renderOrder = carrier.renderOrder
    carrier.add(barrel)
    barrels.set(object.id, barrel)
  }

  return {
    draw(mounts) {
      for (const mount of mounts) {
        const carrier = props.meshOf(mount.id)
        if (!carrier) continue
        carrier.position.x = mount.x
        carrier.position.z = mount.z
        // The same turn the box carries, which is the art's own
        // (lib/game/obstacles.ts, `boxOf`).
        carrier.quaternion.setFromAxisAngle(UP, mount.turn)
        const barrel = barrels.get(mount.id)
        // A positive tilt LIFTS the tip, which in Y-down space is a turn about
        // the carrier's z the other way: (cos a, −sin a) down the barrel's +x
        // (`objects/barrels.md`, attach 0x43E7B0).
        if (barrel) barrel.rotation.z = -aimRadians(mount.tilt)
      }
    },
    barrelOf: (id) => barrels.get(id) ?? null,
    show(live) {
      for (const barrel of barrels.values()) barrel.visible = live
    },
    dispose() {
      // The geometry and materials are the map's shared ones (three/props.ts
      // owns their teardown); only the hanging is this module's.
      for (const barrel of barrels.values()) barrel.removeFromParent()
      barrels.clear()
    }
  }
}
