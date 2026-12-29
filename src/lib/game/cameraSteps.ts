// A CAMERA STEPPED IN THE EXE'S FRAMES AND DRAWN BETWEEN THEM: the exe moves its
// camera once a picture, 40 ms (`scale/frame-rate.md`), and this screen draws
// more often than that.

import type { TargetPose } from './homingAim'
import type { PlacedCamera } from './placer'
import type { Spot } from './pressCamera'
import { TURN_UNITS } from './mapView'

export interface Stepped<View extends PlacedCamera> {
  /** After the last whole step but one, and after the last. */
  before: View
  now: View
  /** How far into the next step the picture is, 0 to 1. */
  clock: number
}

/** A camera that has just been put where it is: the first picture is of `now`. */
export const steppedFrom = <View extends PlacedCamera>(now: View): Stepped<View> => ({ before: now, now, clock: 0 })

/** `frames` more of the exe's, which may be a fraction. */
export const stepOn = <View extends PlacedCamera>(kept: Stepped<View>, frames: number, step: (view: View) => void): void => {
  kept.clock += frames
  while (kept.clock >= 1) {
    const now = { ...kept.now }
    step(now)
    kept.before = kept.now
    kept.now = now
    kept.clock -= 1
  }
}

/**
 * The pose to draw. The angles are worked out from the place, the look point and
 * the tilt between the two steps, the placer's own sum (lib/game/placer.ts), and
 * not from its two whole angles, which would show as a tremble.
 */
export const drawnPose = <View extends PlacedCamera>({ before, now, clock }: Stepped<View>): TargetPose => {
  const at = (from: number, to: number): number => from + (to - from) * clock
  const spot = (from: Spot, to: Spot): Spot => ({ x: at(from.x, to.x), y: at(from.y, to.y), z: at(from.z, to.z) })
  const camera = spot(before.camera, now.camera)
  const look = spot(before.look, now.look)
  const units = (radians: number): number => (radians / (2 * Math.PI)) * TURN_UNITS
  const flat = Math.hypot(look.x - camera.x, look.z - camera.z)
  return {
    camera,
    yaw: units(Math.atan2(look.z - camera.z, look.x - camera.x)),
    pitch: units(Math.atan2(look.y - camera.y, flat)) + at(before.tilt, now.tilt)
  }
}
