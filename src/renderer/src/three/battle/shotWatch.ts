// THE CAMERA ON A SHOT that has left, and on what it leaves: a thrown weapon
// ridden, a round or a shell's piece turned after, a refused mine from mode
// 0x0A's row, or nobody, and the camera stands (lib/game/shotCamera.ts says
// which).

import type { FlightShot } from '../../../../lib/game/snapshot'
import { ShotKind, ShotLook } from '../../../../lib/game/shotCamera'
import type { ShotView } from '../../../../lib/game/shotCamera'
import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { drawActing, drawnAt, stanceAt } from './drawn'

/** The shot the camera is on as it flies, or undefined for one that lies on the
 * ground, with nothing to ride or turn after. */
const flightOf = (core: SceneCore, view: Extract<ShotView, { of: ShotKind }>): FlightShot | undefined => {
  const { bullets, lobs } = core.state.now
  return (view.of === ShotKind.Round ? bullets : lobs).find((one) => one.id === view.id)
}

/**
 * Put the camera where the shot has it; false when no shot has it, and the
 * ordinary chain goes on. `active` is the acting pig, whose visibility the
 * ordinary chain keeps, or none when it is off the field.
 */
export const watchShot = (core: SceneCore, active: Soldier | undefined, delta: number): boolean => {
  const { chase, state } = core
  const view = state.now.shot
  if (view === null) return false
  drawActing(core, active)
  if (view.look === ShotLook.Jet) {
    const at = drawnAt(core, `lob:${view.mine}`, view.at)
    // From a BIG_GUN's MINE SHELL the acting pig still sits in the gun.
    const { carried } = state.now
    chase.follow({ x: at.x, y: at.y, z: at.z, heading: view.heading, swimming: false, carried }, at.y, 0, delta, 'rideJet')
    state.lastView = 'rideJet'
    return true
  }
  const shot = view.look === ShotLook.Still ? undefined : flightOf(core, view)
  if (shot === undefined || view.look === ShotLook.Still) {
    chase.rest(delta)
    state.lastView = 'rest'
    return true
  }
  const at = drawnAt(core, `${view.of === ShotKind.Round ? 'shot' : 'lob'}:${shot.id}`, shot)
  // The ride is round the shot, but by the ACTING PIG's facing and distance, on a
  // piece it burst into as on the shot itself (0x4A3C2F..0x4A3C40).
  if (view.look === ShotLook.Ride) chase.pursue(at, stanceAt(core, core.engine.alpha()), shot.id, delta)
  else chase.watch(at, delta)
  state.lastView = view.look === ShotLook.Ride ? 'pursue' : 'watch'
  return true
}
