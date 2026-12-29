// 34 HOMING MISSILE's TARGETING, in the battle: the view that opens when the
// missile comes into the trotters, the pad it takes while it is up, and the
// press that puts the target down. 58 AIR STRIKE takes the same view, its
// PAGE keys turn the strike's bearing, and its press puts the strike down
// and fires (`weapons/fire/airstrike-press.md`).
//
// The parts are read and built apart — which press does what and the snap in
// lib/game/targeting.ts, camera mode 9 and its cursor in lib/game/targetView.ts
// — and this is what holds them for the battle (`weapons/targeting.md`,
// `weapons/fire/targeting-camera.md`, the disasm repo). What the player sees:
//
// - taking the missile in hand sends the camera up over the pig from the
//   view it stood in (0x493C29, 0x493C6C), and putting it away closes the
//   view and places nothing (0x493CFC);
// - the view it stood in is mode 4 behind the pig, on the row last stamped
//   (lib/game/handRow.ts): every turn opens on it, and nothing in a turn
//   leaves the chase standing when the pig can move
//   (`weapons/fire/empty-hand-camera.md`); a player chooses 34 from the
//   skill menu, whose opening puts the drawn skill away first and stamps the
//   blade row (0x492A6E, 0x493D2A), while a computer pig puts nothing away
//   (0x49064F);
// - while the view is up the walk keys are its pad and nothing of the pig's
//   own is driven — the battle runs 0x495690 instead of the ordinary input
//   handler (0x4916DA);
// - the first FIRE press takes the point the view looks at, snaps it onto a
//   pig within 1024 — which squeals — turns the pig to face it, and closes
//   the view (0x4938C0..0x493A47).
//
// The camera is stepped one exe frame at a time, `FRAME_SECONDS`, the
// per-picture update every camera of this remake runs on
// (`targeting-camera.md`: "a camera frame here is a 25th of a second").
//
// Pure, game space (Y-down), like the rest of lib/game; the view's own frame
// is height-up, and the two meet here.

import { FRAME_SECONDS } from './ballistics'
import { originY } from './body'
import type { KeyPairs } from './controls'
import type { Emit } from './events'
import type { Pig } from './game'
import type { Point } from './pose'
import type { GroundAt, Spot } from './pressCamera'
import {
  STRIKES,
  createTargeting,
  place,
  pressOf,
  putAway,
  strike,
  takeInHand,
  turnBearing,
  yawOfHeading
} from './targeting'
import type { Placement, StrikeOrder, TargetPress } from './targeting'
import { HAND_ROWS } from './handRow'
import type { HandRow } from './handRow'
import type { StickBytes } from './stick'
import {
  groundPoint,
  openTargetView,
  padTargetView,
  restingCamera,
  stepTargetView,
  stickTargetView,
  word
} from './targetView'
import type { Pad, TargetView } from './targetView'

export interface HomingAimWorld {
  /** The ground's height at a point, game space (Y-down) — what the view's
   * sight line is bisected onto (`Map::SampleHeight`, 0x4A0473). */
  height(x: number, z: number): number
  /** Every pig on the field: what the target snaps onto first (0x497B40). */
  pigs(): readonly Pig[]
  /** …and with no pig in reach, the vehicles, buildings, breakable props and
   * pickups, each by its own position, in the order the exe made them
   * (0x497D67, 0x497E23, lib/game/snapObjects.ts). */
  things(): readonly Point[]
}

/** Where the camera stands and how it looks, for whoever draws it. The view's
 * own frame: x and z the game's, y HEIGHT, up-positive; yaw and pitch in
 * 4096ths, the pitch with 0x400 added being 0 straight down and 0x400
 * level (lib/game/targetView.ts). */
export interface TargetPose {
  camera: Spot
  yaw: number
  pitch: number
}

export interface HomingAim {
  /** `now` was taken in the acting pig's hand, the camera standing in mode 4
   * on `row`: the weapon-in-hand handler's take-in-hand (0x493BB0 with 1). */
  hand(pig: Pig, now: Pig['holding'], row: HandRow): void
  /** …and put away with nothing taken in its place (0x493CFC): the view
   * closes and nothing is placed. */
  putAway(): void
  /** One battle step: the walk keys as the pad, the aim keys as PAGE UP and
   * PAGE DOWN on an air strike's bearing, then the camera, a whole exe frame
   * at a time. `walk` −1 back, +1 forward; `turn` −1 left, +1 right; `aim`
   * −1 down (PAGE UP), +1 up (PAGE DOWN). `walkKeys` is whether any walk key
   * is down, a cancelling pair included, `pairs` which pair is held together,
   * and `stick` the stick's bytes this pass: the stick moves the cursor only
   * with no walk key down (0x49643F, lib/game/targetView.ts
   * `stickTargetView`). */
  update(
    delta: number,
    pig: Pig,
    walk: number,
    turn: number,
    aim: number,
    walkKeys: boolean,
    pairs: KeyPairs,
    stick: StickBytes
  ): void
  /** Which press a fresh FIRE is for a pig holding `skill`. */
  press(skill: Pig['holding']): TargetPress
  /** The placing press: the target put down, the view closed. Null when the
   * view is not up. The caller turns the pig to `facing`. */
  place(pig: Pig): Placement | null
  /** The air strike's press: the strike put down where the view looks, the
   * view closed. Null when the view is not up. The caller turns the pig to
   * `facing` and sends the airship. */
  strike(pig: Pig): StrikeOrder | null
  /** What a pig's hands are told of the view while it is up: the ground point
   * it looks at now (0x4A0380) and the strike's bearing, or null. */
  sight(): { x: number; z: number; bearing: number } | null
  /** The cursor moved by the computer, past the pad's slots and their bounds
   * (0x49F2A0, 0x49F2B0; lib/game/targetingArm.ts). */
  slide(x: number, z: number): void
  /** Whether `update(delta)` will step the view: the computer's word is asked
   * once for each of the view's own frames. */
  due(delta: number): boolean
  /** Where the missile will go, or null while nothing is placed. */
  target(): Point | null
  /** Whether the view is up. */
  open(): boolean
  /** Where the view's camera is, or null when it is not up. */
  pose(): TargetPose | null
  /** A turn handed over, or a warp: the view and the target go. */
  reset(): void
}

/** The pig as the camera's subject: its body origin (lib/game/body.ts), the
 * point the snap and every blow are measured against, height up. */
const subjectOf = (pig: Pig): Spot => ({
  x: pig.position.x,
  y: -originY(pig.position.y, pig.body),
  z: pig.position.z
})

/**
 * The walk keys as the targeting arm's d-pad (0x49620A): forward is UP, along
 * the camera's yaw; back is DOWN; the turn keys are LEFT and RIGHT, across it
 * — the same keys that fly the guided missile, in the same control set
 * (lib/game/controls.ts, `steering`). A pair held together is both of its keys
 * down: which of them moves the cursor is the arm's to say (`padTargetView`).
 */
const padOf = (walk: number, turn: number, pairs: KeyPairs): Pad => ({
  up: walk > 0 || pairs.walk,
  down: walk < 0 || pairs.walk,
  left: turn < 0 || pairs.turn,
  right: turn > 0 || pairs.turn
})

export function createHomingAim(world: HomingAimWorld, emit: Emit): HomingAim {
  let targeting = createTargeting()
  let view: TargetView | null = null
  /** Real time not yet stepped, against `FRAME_SECONDS`. */
  let carry = 0
  /** The view's ground, height up. */
  const ground: GroundAt = (x, z) => -world.height(x, z)

  return {
    hand(pig, now, row) {
      takeInHand(targeting, now)
      if (!targeting.open) {
        view = null
        return
      }
      // `Camera::SetMode(9, 0)` from mode 4 at rest on its row, behind the pig
      // along its own facing (0x493C6C).
      const from = restingCamera(subjectOf(pig), yawOfHeading(pig.heading), HAND_ROWS[row])
      view = openTargetView(from.camera, from.look, from.tilt, subjectOf(pig))
      carry = 0
    },
    putAway() {
      putAway(targeting)
      view = null
    },
    update(delta, pig, walk, turn, aim, walkKeys, pairs, stick) {
      if (view === null) return
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        padTargetView(view, padOf(walk, turn, pairs), ground)
        // The PAGE keys, for 57..59 alone (0x49633F).
        if (pig.holding !== null && STRIKES.has(pig.holding)) turnBearing(targeting, aim)
        // …and the stick, on a frame no walk key is down (0x49643F).
        if (!walkKeys) stickTargetView(view, stick, ground)
        stepTargetView(view, subjectOf(pig))
      }
    },
    press: (skill) => pressOf(targeting, skill),
    place(pig) {
      if (view === null) return null
      const at = groundPoint(view, ground)
      // `0 −`, not `−`: ground at 0 is the point's 0, never a −0.
      const placed = place(targeting, pig, { x: at.x, y: 0 - at.y, z: at.z }, world.pigs(), world.things())
      view = null
      emit({ kind: 'targetPlaced', at: placed.target, pig: placed.pig === null ? null : placed.pig.id })
      return placed
    },
    strike(pig) {
      if (view === null) return null
      const at = groundPoint(view, ground)
      const order = strike(targeting, pig, { x: at.x, y: 0 - at.y, z: at.z })
      view = null
      // No snap, so nobody squeals (0x497B40 is not called).
      emit({ kind: 'targetPlaced', at: order.target, pig: null })
      return order
    },
    sight() {
      if (view === null) return null
      const at = groundPoint(view, ground)
      return { x: at.x, z: at.z, bearing: targeting.bearing }
    },
    slide(x, z) {
      if (view === null) return
      view.cursor = { x: word(view.cursor.x + x), z: word(view.cursor.z + z) }
    },
    due: (delta) => view !== null && carry + delta >= FRAME_SECONDS,
    target: () => targeting.target,
    open: () => view !== null,
    pose: () => (view === null ? null : { camera: { ...view.camera }, yaw: view.yaw, pitch: view.pitch }),
    reset() {
      targeting = createTargeting()
      view = null
      carry = 0
    }
  }
}
