// THE CAMERA THAT FLIES OVER THE MAP: the pause's and the pregame card's
// (lib/game/mapFlight.ts, lib/game/mapView.ts).

import { unseen } from '../../../../lib/game/snapshot'
import type { BattleSnapshot, PigShot } from '../../../../lib/game/snapshot'
import { FRAME_SECONDS } from '../../../../lib/game/ballistics'
import { drawnPose, stepOn, steppedFrom } from '../../../../lib/game/cameraSteps'
import { openCardFlight, openPauseFlight, stepFlight } from '../../../../lib/game/mapFlight'
import type { FlightField, FlownOver } from '../../../../lib/game/mapFlight'
import { pigMiddle } from '../../../../lib/game/pigBox'
import type { GroundAt, Spot } from '../../../../lib/game/pressCamera'
import { lookAlong } from '../lookAlong'
import type { SceneCore } from './core'

/** A pig's body in the cameras' frame, height up. */
export const bodySpot = (pig: PigShot): Spot => {
  const { x, y, z } = pigMiddle(pig)
  return { x, y: -y, z }
}

/** The collision ground, `Map::SampleHeight` (0x4A5140), height up. */
export const groundOf =
  ({ query }: SceneCore): GroundAt =>
  (x, z) =>
    -query.height(x, z)

/** The pigs the flight can look at, the drawn ones. */
export const flownOver = (now: BattleSnapshot): FlownOver[] =>
  now.pigs.filter((pig) => !pig.dead && !unseen(pig)).map((pig) => ({ id: pig.id, body: bodySpot(pig) }))

/**
 * THE FLIGHT — the exe's camera mode 7. The pause enters it at 0x49205F and puts
 * back what was on the way out; the pregame card stands under it from the
 * battle's first frame (0x496C47; lib/game/pregameCard.ts), and a pause over the
 * card goes on with the same flight.
 *
 * A paused mission is not a still picture in the original: the world stops
 * and the camera goes FLYING, a figure-eight about the world origin at the
 * height of the map's own highest ground. What it LOOKS at is a pig, and a
 * change of pig is a sweep, not a cut.
 *
 * Play caught the first attempt at this: switching subject pig by pig with
 * a still camera is the VICTORY camera (lib/game/endOfGame.ts), not this.
 */
export const survey = (core: SceneCore, delta: number): void => {
  const { host, query, state } = core
  const field: FlightField = { pigs: flownOver(state.now), peak: -query.peak, ground: groundOf(core) }
  if (field.pigs.length === 0) return
  if (state.flight === null) {
    state.flight = steppedFrom(state.now.pregame === null ? openPauseFlight(field) : openCardFlight(field))
  } else stepOn(state.flight, delta / FRAME_SECONDS, (view) => stepFlight(view, field))
  const { camera, yaw, pitch } = drawnPose(state.flight)
  host.camera.position.set(camera.x, camera.y, -camera.z)
  lookAlong(host.camera, host.camera.position, yaw, pitch)
  state.lastView = 'map'
}
