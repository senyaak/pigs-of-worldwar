// THE AMBIENT AIRSHIP'S BODY — its box in the collision world, and the one
// point of health a hit takes.
//
// `[exe]` `objects/airship.md` § The ambient airship and `objects/airship-hits.md`
// (the disasm repo): sent with no cargo, the airship's body stays in the physics
// (0x499ECA), where the skills' one is taken out of it (0x499EE1). So it is one
// box among the world's, which a round stops in, a lob bounces off, a pig runs
// into and a blast's sweep finds. The box is the vehicle constructor's for kind
// 5, `HULL_SHAPES[5]`, 1024 each way (0x499D5B), about the body — the point the
// flight moves and the hull is drawn at — turned as the flight turns the hull,
// `0x4A9660(−heading, 2·bank, 0)` (0x49CB25): its yaw and its roll.
//
// Its health is the stat table's for kind 5, 128 — one point (0x4D94DC, read by
// the constructor at 0x49991D) — taken by the vehicle's own TakeDamage
// (lib/game/hullDamage.ts, `takeDamage`).
//
// Pure, game space (Y-down), like the rest of lib/game.

import { modelRotationY } from '../formats/pog'
import { AIRSHIP_KIND } from './airship'
import { ambientRoll } from './ambientAirship'
import type { AmbientAirship } from './ambientAirship'
import { colliderSpan } from './hullCollider'
import type { HullHealth, StandingHull } from './hullDamage'
import { orientedOf } from './obstacles'
import type { Obstacle, ObstaclePose } from './obstacles'
import { exeBox } from './projectileBody'
import { headingOfYaw } from './targeting'
import { HULL_SHAPES, vehicleHealth } from './vehicles'

/** AIRSHIP1's collider, the constructor's resize for kind 5 (0x499D5B). */
const SHAPE = HULL_SHAPES[AIRSHIP_KIND]

/**
 * Where its box is now: about the body, at its heading and roll — the turn its
 * art takes (three/airshipArt.ts: the yaw `modelRotationY` of the heading, then
 * the roll about the hull's own +x), so what is met is what is drawn. The roll
 * is game space's, the exe's `2·bank` turned over with the world
 * (lib/game/ambientAirships.ts, `AmbientView.roll`).
 */
export const ambientPose = (ship: Readonly<AmbientAirship>): ObstaclePose => ({
  x: ship.x,
  z: ship.z,
  turn: modelRotationY(headingOfYaw(ship.heading)),
  ...colliderSpan(ship.y, SHAPE),
  tilt: { pitch: 0, roll: -ambientRoll(ship) }
})

/** …and the box itself, as the collision world first files it
 * (`ObstacleField.add`). */
export function ambientBox(ship: Readonly<AmbientAirship>, id: Obstacle['id']): Obstacle {
  const { x, z, turn, top, bottom, tilt } = ambientPose(ship)
  return { id, x, z, turn, top, bottom, halfX: SHAPE.along, halfZ: SHAPE.across, sloped: false, tilt }
}

/** Its health as it is sent: one point, 128 (0x4D94DC). */
export const ambientHealth = (id: HullHealth['id']): HullHealth => ({
  id,
  kind: AIRSHIP_KIND,
  health: vehicleHealth(AIRSHIP_KIND),
  wrecked: false
})

/** The airship as a blast meets it, the way a ground hull is met
 * (lib/game/hullDamage.ts, `StandingHull`): its body, and its box in the exe's
 * space. */
export const standingAmbient = (ship: Readonly<AmbientAirship>, health: HullHealth): StandingHull => ({
  hull: health,
  at: { x: ship.x, y: ship.y, z: ship.z },
  box: exeBox(orientedOf(ambientBox(ship, health.id)))
})
