// THE CAMERA ON A LAID CHARGE: where the view goes when the turn's time runs
// out with a TNT still lying.
//
// Read in `turns/run-out-camera.md` (the disasm repo):
//
// - the clock's run-out arm, once a turn and with the camera on the acting pig,
//   hands the camera the pig's parked shot (0x49008F) and asks for the press
//   view, mode 0x10, on it (0x49009D). What a pig can have parked with the
//   clock running is a charge it laid: 37 TNT or 38 SUPER TNT. The one other,
//   the jetpack's pack, the arm refuses (0x490085);
// - the view frames the charge as it frames a pig (lib/game/pressCamera.ts):
//   1500 out, never under 768 over the ground, gliding there from where it
//   stood. It looks at the middle of the charge (0x4A0A99) and comes round by
//   the charge's own turn, which its landing put back to none (0x437FBD): to
//   the same side of it on the map whichever way the pig faced (0x4A3965);
// - the turn's end finds the charge and not the pig for the camera's subject and
//   leaves the view up (0x494456), and the wait holds until the charge is over
//   (0x436DD0);
// - ended, burst or doused, it leaves its destructor through one join, which
//   hands the camera on in mode 2 from where it stands (0x4357F9..0x435886;
//   lib/game/blastCamera.ts, `burst`).
//
// Every other way a turn ends goes past that arm, and leaves a lying charge
// alone. Pure, game space (Y-down), like the rest of lib/game.

import type { BlastCamera } from './blastCamera'
import type { Pig } from './game'
import { lobOf } from './grenade'
import type { Lobbed } from './grenade'
import type { Lobs } from './lobs'
import type { Point } from './pose'
import { lobPose } from './projectilePose'
import { bodyCentre } from './shellShove'
import { headingOfYaw } from './targeting'

/** The charge the camera is on, as whoever draws it needs it. */
export interface ChargeView {
  lob: Lobbed['id']
  /** The middle of its box, game space: what the view looks at. */
  at: Point
  /** The way the view takes it to face, this engine's radians. */
  heading: number
}

export interface ChargeCamera {
  /** The run-out's arm: the camera on `charge`, which `pig` laid. */
  take(charge: Lobbed, pig: Pig): void
  /** Once a step, after the lobs have moved: a charge that is over hands the
   * camera on. */
  update(lobs: Pick<Lobs, 'all'>): void
  /** The charge it is on, or null. */
  view(): ChargeView | null
  /** The turn is handed over, or the battle warped. */
  clear(): void
}

export interface ChargeCameraWorld {
  /** Camera mode 2, which a charge ended under the camera hands it to. */
  blast: Pick<BlastCamera, 'burst'>
}

export function createChargeCamera(world: ChargeCameraWorld): ChargeCamera {
  let on: { charge: Lobbed; pig: Pig } | null = null

  return {
    take(charge, pig) {
      on = { charge, pig }
    },
    update(lobs) {
      if (on === null || lobs.all().includes(on.charge)) return
      world.blast.burst(on.pig)
      on = null
    },
    view() {
      if (on === null) return null
      const { charge } = on
      const row = lobOf(charge.skill)
      if (row === null) {
        console.warn(`chargeCamera: skill ${charge.skill} is no lob`)
        return null
      }
      return {
        lob: charge.id,
        at: bodyCentre(charge, row.kind),
        heading: headingOfYaw(lobPose(charge).yaw)
      }
    },
    clear() {
      on = null
    }
  }
}
