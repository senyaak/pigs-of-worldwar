// THE FLIGHT OVER THE MAP, a step at a time: camera mode 7, the pause's and the
// pregame card's. Its path and its numbers are lib/game/mapView.ts's; this is
// where the camera is on the way.
//
// The mode never puts the camera anywhere: each step it hands a point of the
// path to the placer (lib/game/placer.ts), which goes part of the way there. So
// under the card, where the camera begins at the map's middle, the first second
// is a swing out and up from there, and from then on it trails the path
// (`turns/pregame-card.md` § Where the camera stands before the flight has it).
//
// The frame of lib/game/pressCamera.ts. Pure: numbers in, numbers out.

import type { Pig } from './game'
import { HAND_LOOK, NO_LOOK } from './handLook'
import { heldOffGround, wholeSpot } from './cameraProbe'
import { DWELL_FRAMES, LOOK_EASE, NEAR_ENOUGH, advanceBearing, orbitPoint } from './mapView'
import { easedLook, placeToward } from './placer'
import type { PlacedCamera } from './placer'
import type { GroundAt, Spot } from './pressCamera'
import { bearingPitch } from './targetView'

/** A pig the flight can look at: one that is drawn, in the list's order. */
export interface FlownOver {
  id: Pig['id']
  body: Spot
}

/** What it flies over. */
export interface FlightField {
  pigs: readonly FlownOver[]
  /** The map's highest ground, height up. */
  peak: number
  ground: GroundAt
}

export interface MapFlight extends PlacedCamera {
  /** Where on the path the next step is, 4096ths. */
  bearing: number
  /** Which pig it looks at, and for how many steps it has. */
  watching: Pig['id']
  dwell: number
}

/**
 * The pose the battle's build leaves the camera in: the map's middle at height
 * 0, level, turned to +x, looking at nothing (0x485A11, 0x49EB64..0x49EBC2).
 */
export const BUILT_CAMERA: Omit<PlacedCamera, 'tilt'> = {
  camera: { x: 0, y: 0, z: 0 },
  yaw: 0,
  pitch: 0,
  look: { x: 0, y: 0, z: 0 }
}

/** The steps a mode asked for in the mode machine's pass has made by the first
 * picture: `SetMode`'s own call and the same pass's camera update (0x49FDC7,
 * 0x49FEAA). */
export const STEPS_BEFORE_PICTURE = 2

const pointOf = (bearing: number, peak: number): Spot => {
  const { x, z } = orbitPoint(bearing)
  return wholeSpot({ x, y: peak, z })
}

/** One step of the handler 0x4A4D40; `pigs` is not empty. */
export const stepFlight = (view: MapFlight, { pigs, peak, ground }: FlightField): void => {
  const subject = pigs.find((pig) => pig.id === view.watching) ?? pigs[0]
  view.look = easedLook(view.look, wholeSpot(subject.body), LOOK_EASE)
  const point = pointOf(view.bearing, peak)
  view.bearing = advanceBearing(view.bearing)
  placeToward(view, point, ground)
  // The subject changes when the look has run out OR when the flight comes too
  // near the pig it is on, the routine's one early-out (0x4A4F37..0x4A4F41). The
  // next one is the next pig far enough away, and a full lap keeps whoever it is
  // on.
  const away = ({ body }: FlownOver): number => Math.hypot(body.x - point.x, body.z - point.z)
  if (view.dwell >= DWELL_FRAMES || away(subject) < NEAR_ENOUGH) {
    const at = pigs.indexOf(subject)
    const next = [...pigs.slice(at + 1), ...pigs.slice(0, at)].find((pig) => away(pig) >= NEAR_ENOUGH)
    view.watching = (next ?? subject).id
    view.dwell = 0
  }
  view.dwell += 1
}

/** The pregame card's flight as its first picture shows it, out of the pose the
 * build left, whose mode looks 0xAC above its subject (0x49FCED). */
export const openCardFlight = (field: FlightField): MapFlight => {
  const view: MapFlight = { ...BUILT_CAMERA, tilt: HAND_LOOK, bearing: 0, watching: field.pigs[0].id, dwell: 0 }
  for (let step = 0; step < STEPS_BEFORE_PICTURE; step++) stepFlight(view, field)
  return view
}

/** The pause's flight, begun on its path and looking at its pig, its next step
 * the path's next point. The exe's swings out from where the camera stood: the
 * `[gap]` in docs/facts/pause.md. */
export const openPauseFlight = ({ pigs, peak, ground }: FlightField): MapFlight => {
  const camera = heldOffGround(pointOf(0, peak), ground)
  const look = wholeSpot(pigs[0].body)
  return { camera, look, ...bearingPitch(camera, look), tilt: NO_LOOK, bearing: advanceBearing(0), watching: pigs[0].id, dwell: 0 }
}
