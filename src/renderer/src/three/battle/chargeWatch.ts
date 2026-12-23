// THE CAMERA ON THE CHARGE THE CLOCK RAN OUT OVER: the press view on a TNT
// still lying, until it goes off (lib/game/chargeCamera.ts says which and
// where, three/chase.ts `charge` how it gets there). After a pause it stands
// where the pause's end cut it to (three/chase.ts, `stand`).

import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { drawActing, drawnAt, pigShot } from './drawn'

/**
 * Put the camera on the charge; false when none has it, and the ordinary chain
 * goes on. `active` is the acting pig, whose visibility the ordinary chain
 * keeps, none when it is off the field. From inside a building or vehicle the
 * pig doubles the view's distance.
 */
export const watchCharge = (core: SceneCore, active: Soldier | undefined, delta: number): boolean => {
  const { charge, chargeCut, lobs } = core.state.now
  if (charge === null) return false
  if (chargeCut !== null) {
    core.chase.stand(chargeCut, delta)
    drawActing(core, active)
    core.state.lastView = 'pressCut'
    return true
  }
  const lob = lobs.find((one) => one.id === charge.lob)
  if (lob === undefined) {
    console.warn(`chargeWatch: the camera is on charge ${charge.lob}, which is not in the lobs`)
    return false
  }
  // Drawn between two steps like the charge itself, which a blast can throw.
  const drawn = drawnAt(core, `lob:${lob.id}`, lob)
  const shot = pigShot(core, core.state.now.acting)
  core.chase.charge(
    { x: drawn.x + charge.at.x - lob.x, y: drawn.y + charge.at.y - lob.y, z: drawn.z + charge.at.z - lob.z },
    charge.heading,
    shot !== undefined && shot.sheltered,
    delta
  )
  drawActing(core, active)
  core.state.lastView = 'press'
  return true
}
