// THE MOUNTS AS THEY MOVE — a hull driven, a gun turned, and the barrel hung on
// each carrier that has one (lib/game/barrel.ts).
//
// The carrier's art is the map record's own mesh (three/props.ts); this module
// moves it to where the engine says its body now is (`BattleSnapshot.mounts`,
// lib/game/mountCentre.ts) — a hull's art at its body's centre, so on flat
// ground its lowest quarter is under the ground (`objects/vehicle-art.md`) —
// leans a hull the way the engine says it lies on the ground
// (lib/game/hullLean.ts), and hangs the barrel's model on it as a child, so the
// barrel goes round and leans with the carrier and tilts about its own hinge.
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { MapObject } from '../api'
import { aimRadians } from '../../../lib/game/aim'
import { barrelOfRecord } from '../../../lib/game/barrel'
import { MODEL_SCALE } from '../../../lib/game/scale'
import type { MountShot } from '../../../lib/game/snapshot'
import type { MapProps } from './props'

/** The vertical a carrier's yaw turns about… */
const UP = new THREE.Vector3(0, 1, 0)
/** …and the hull's own z and x its lean turns about, after the yaw. */
const ACROSS = new THREE.Vector3(0, 0, 1)
const ALONG = new THREE.Vector3(1, 0, 0)

export interface MountArt {
  /** Put every mount where the engine says it is. Once a frame. */
  draw(mounts: readonly MountShot[]): void
  /** Draw every barrel but this carrier's, or every one of them for null: the
   * barrel cam looks along its own (lib/game/hiddenBarrel.ts). */
  hideBarrel(carrier: MountShot['id'] | null): void
  /** The barrel hung on one record's carrier, or null where it has none — the
   * drawn node a spec reads (three/debug.ts). */
  barrelOf(id: number): THREE.Object3D | null
  /** Take every barrel off the picture, or put them back, until the next
   * frame — a paint check draws with and without (three/debug.ts). */
  show(live: boolean): void
  /** Draw every hull level, or leaning again, at once and until it is put
   * back — a paint check draws with and without (three/debug.ts). */
  showLean(live: boolean): void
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
    carrier.add(barrel)
    // An object of its own, right behind its carrier on the list
    // (objects/load-order.md), and in the bucket of its own hinge.
    props.sorted.fileOn(carrier, barrel)
    barrels.set(object.id, barrel)
  }

  /** What was drawn last, so a paint check's level frame can be put back. */
  let drawn: readonly MountShot[] = []
  /** False while a paint check draws the hulls level. */
  let leaning = true
  const yaw = new THREE.Quaternion()
  const pitch = new THREE.Quaternion()
  const roll = new THREE.Quaternion()

  const place = (mounts: readonly MountShot[]): void => {
    for (const mount of mounts) {
      const carrier = props.meshOf(mount.id)
      if (!carrier) continue
      carrier.position.x = mount.x
      // …at the height of its body: a hull's centre where the engine set it
      // down, 96 over flat ground, with nothing added (`objects/vehicle-art.md`,
      // the draw 0x45E110 reads the body's position at 0x45E122).
      carrier.position.y = mount.y
      carrier.position.z = mount.z
      // The same turn the box carries, which is the art's own
      // (lib/game/obstacles.ts, `boxOf`)…
      yaw.setFromAxisAngle(UP, mount.turn)
      // …then the hull's lean about its own z and x, in the order the engine
      // composes them (lib/game/hullFrame.ts, `leanBasis`).
      pitch.setFromAxisAngle(ACROSS, leaning ? aimRadians(mount.pitch) : 0)
      roll.setFromAxisAngle(ALONG, leaning ? aimRadians(mount.roll) : 0)
      carrier.quaternion.copy(yaw).multiply(pitch).multiply(roll)
      const barrel = barrels.get(mount.id)
      // A positive tilt LIFTS the tip, which in Y-down space is a turn about
      // the carrier's z the other way: (cos a, −sin a) down the barrel's +x
      // (`objects/barrels.md`, attach 0x43E7B0).
      if (barrel) barrel.rotation.z = -aimRadians(mount.tilt)
    }
  }

  return {
    draw(mounts) {
      drawn = mounts
      place(mounts)
    },
    hideBarrel(carrier) {
      for (const [id, barrel] of barrels) barrel.visible = id !== carrier
    },
    barrelOf: (id) => barrels.get(id) ?? null,
    show(live) {
      for (const barrel of barrels.values()) barrel.visible = live
    },
    showLean(live) {
      leaning = live
      place(drawn)
    },
    dispose() {
      // The geometry and materials are the map's shared ones (three/props.ts
      // owns their teardown); only the hanging is this module's.
      for (const barrel of barrels.values()) {
        barrel.removeFromParent()
        props.sorted.remove(barrel)
      }
      barrels.clear()
    }
  }
}
