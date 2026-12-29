// THE PLACER, 0x4A0B50: the tail every camera mode that follows something ends
// in. It is handed the place the mode wants the camera in and the point it
// looks at, and it closes on the one and turns to the other
// (`damage/dying-camera.md` § Every step after, `turns/pregame-card.md` § Where
// the camera stands before the flight has it, in the disasm repo).
//
// The frame of lib/game/pressCamera.ts, the exe's whole numbers
// (lib/game/targetView.ts), one exe frame a call. Pure.

import { heldOffGround } from './cameraProbe'
import { stepLook } from './handLook'
import type { GroundAt, Spot } from './pressCamera'
import { bearingPitch, distance, ftol, turn, word } from './targetView'

/** The placer moves the camera only when the place is further off than this
 * (`cmp eax, 0x14; jle`, 0x4A0C6D)… */
export const TAIL_STILL = 0x14
/** …by these shares of the way, 1/6 on the flat and 1/5 in height (the
 * doubles 0x4BD6A8 and 0x4BD6A0). */
export const TAIL_FLAT = 0.166667
export const TAIL_HEIGHT = 0.2

/** What the placer keeps of a camera. */
export interface PlacedCamera {
  camera: Spot
  /** 4096ths, `[cam+0x8C]` and `[cam+0x88]`: the pitch above level. */
  yaw: number
  pitch: number
  /** The point it looks at, `[cam+0x64]`. */
  look: Spot
  /** The look above that point in use, 4096ths, `[cam+0x6C]`. */
  tilt: number
}

/** 0x4A0A70: the look point `share` of the way to the subject's body. */
export const easedLook = (look: Spot, body: Spot, share: number): Spot => ({
  x: word(look.x - ftol((look.x - body.x) * share)),
  y: word(look.y - ftol((look.y - body.y) * share)),
  z: word(look.z - ftol((look.z - body.z) * share))
})

/**
 * One call of it with the snap down: the wanted place held 768 over the ground
 * under it, the camera part of the way there, the tilt a third of the way to
 * none (0x4A0DC7..0x4A0DF1), and the camera aimed at the look point with the
 * tilt added to the pitch (0x4A0E0F..0x4A0E35). The next step's sums read the
 * pitch with the tilt in it.
 */
export const placeToward = (view: PlacedCamera, wanted: Spot, ground: GroundAt): void => {
  const from = view.camera
  const place = heldOffGround(wanted, ground)
  if (distance(place, from) > TAIL_STILL)
    view.camera = {
      x: word(from.x + ftol((place.x - from.x) * TAIL_FLAT)),
      y: word(from.y + ftol((place.y - from.y) * TAIL_HEIGHT)),
      z: word(from.z + ftol((place.z - from.z) * TAIL_FLAT))
    }
  const aim = bearingPitch(view.camera, view.look)
  view.yaw = aim.yaw
  view.tilt = stepLook(view.tilt, 0)
  view.pitch = turn(aim.pitch + view.tilt)
}
