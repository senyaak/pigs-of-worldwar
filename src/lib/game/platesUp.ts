// WHEN THE NAME PLATES ARE UP, and how far faded in: the camera decides.
//
// The exe keeps one flag for every plate at once, and the camera writes it
// (`scanner/plates-up.md` in the disasm repo): a camera that stands exactly
// where it stood the picture before, facing exactly the same way, raises it, and
// one that moved, turned or tilted at all lowers it (0x4A0E38..0x4A0E9B). Two
// cameras hold it up whatever they do, and four never touch it, so the plates
// stay as they were when those took over. The dashboard fades by the flag
// (0x457859..0x4578B6).
//
// **A PICTURE is the clock here, not a frame of the screen.** The exe moves its
// camera once a picture and draws at most one picture a 40 ms step
// (`scale/frame-rate.md`), so the flag and the fade go once every
// `FRAME_SECONDS`, whatever the display runs at, and a frame that stalled is one
// picture, not the several it lasted.
//
// Pure, like the rest of lib/game: the scene hands in the camera's pose.

import { FRAME_SECONDS } from './ballistics'
import { TURN_UNITS } from './mapView'

/** What a camera does to the plates. */
export enum PlateCamera {
  /** Up on a picture it did not move, down on one it did (0x4A0B50's end). */
  Follows,
  /** Never touches them: they stay as they were (modes 1, 2, 0x0E, 0x11, and
   * 0x10 once a pause has cut it). */
  Holds,
  /** Up, and the pose it stands in is not remembered (mode 9 from 0x49FCE1, and
   * mode 3's cut onto a pig not dying, 0x4A1C8D). */
  Raises,
  /** Up on every picture, with the pose remembered (mode 7, 0x4A0E83). */
  Survey
}

/** The views the battle is watched from, as the scene names them
 * (three/battle/state.ts, `lastView`). */
export type BattleView =
  | 'chase'
  | 'blade'
  | 'lob'
  | 'face'
  | 'melee'
  | 'rifle'
  | 'throw'
  | 'scope'
  | 'map'
  | 'jet'
  | 'jetCut'
  | 'rideJet'
  | 'rideBlade'
  | 'rideThrown'
  | 'missile'
  | 'pursue'
  | 'watch'
  | 'ride'
  | 'target'
  | 'press'
  | 'pressCut'
  | 'barrel'
  | 'strike'
  | 'blast'
  | 'cut'
  | 'backOff'
  | 'rest'

/**
 * Which of the four each view is, by the exe's camera mode it stands for
 * (`scanner/plates-up.md` § Which camera modes run the tail; the modes are
 * docs/facts/camera.md's).
 */
const CAMERA_OF: Readonly<Record<BattleView, PlateCamera>> = {
  // Mode 0, the chase: on a pig, and on the crate a blow left behind.
  chase: PlateCamera.Follows,
  ride: PlateCamera.Follows,
  // Mode 1, the camera that stands and turns: after a bullet or a thrown body,
  // and at a strike's seat.
  watch: PlateCamera.Holds,
  strike: PlateCamera.Holds,
  // Mode 2, the follow camera after a blast.
  blast: PlateCamera.Holds,
  // Mode 3: the cut to a pig (`plateCamera` below tells a dying one apart), the
  // backing away from a dying one, and the face of one under its canopy, which
  // the battle's start asks for with no cut (0x4969CD).
  cut: PlateCamera.Raises,
  backOff: PlateCamera.Follows,
  // …and with nobody to look at, it leaves before it writes anything (0x4A19EE).
  rest: PlateCamera.Holds,
  face: PlateCamera.Follows,
  // Mode 4, the weapon in hand, the guided missile among them.
  blade: PlateCamera.Follows,
  lob: PlateCamera.Follows,
  rifle: PlateCamera.Follows,
  missile: PlateCamera.Follows,
  rideBlade: PlateCamera.Follows,
  rideThrown: PlateCamera.Follows,
  // Mode 7, MAP VIEW, which the pause flies.
  map: PlateCamera.Survey,
  // Mode 9, the targeting view.
  target: PlateCamera.Raises,
  // Mode 0x0A, the jetpack, the pig 57's airship let go and the homing missile.
  jet: PlateCamera.Follows,
  jetCut: PlateCamera.Follows,
  rideJet: PlateCamera.Follows,
  // Mode 0x0D, the ride round a thrown weapon.
  pursue: PlateCamera.Follows,
  // Mode 0x0E, the rifle cam.
  scope: PlateCamera.Holds,
  // Mode 0x10, the press camera.
  press: PlateCamera.Follows,
  // …and where a pause's end cut it to: the handler returns before the tail
  // that writes the flag (0x4A36C5), so MAP VIEW's "up" stays.
  pressCut: PlateCamera.Holds,
  // Mode 0x11, the barrel cam.
  barrel: PlateCamera.Holds,
  // Mode 0x12, the TR cam.
  throw: PlateCamera.Follows,
  // Mode 0x13, hand to hand.
  melee: PlateCamera.Follows
}

/**
 * What the camera on `view` does to the plates. `dying` is whether the pig the
 * turn's end looks at is in its death: the cut to one touches nothing (0x4A1C7F),
 * and the camera backs away from the next picture on.
 */
export const plateCamera = (view: BattleView, dying: boolean): PlateCamera =>
  view === 'cut' && dying ? PlateCamera.Holds : CAMERA_OF[view]

/** Whether the plates are spread apart on this view: not in MAP VIEW nor in the
 * targeting view, modes 7 and 9 (0x459DFD..0x459E14). */
export const platesSpread = (view: BattleView): boolean => view !== 'map' && view !== 'target'

/** Where the camera stands and faces: the place in world units, the two angles
 * in 4096ths of a turn. */
export interface CameraPose {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
}

/** What the fade gains on a picture with the plates up (0x457859)… */
export const FADE_IN = 0x19
/** …and loses on one with them down (0x457883). */
export const FADE_OUT = 0x28
/** Fully in: the fade's cap (0x457879), and the one level at which a moved
 * plate has its pointer (0x45A8E9). */
export const FULLY_IN = 0xff

export interface PlatesUp {
  /** The flag. */
  up: boolean
  /** How far faded in, 0 to `FULLY_IN`. */
  level: number
  /** The pose of the last picture a camera that remembers one drew. */
  pose: CameraPose | null
  /** Seconds since the last picture. */
  clock: number
}

/** A battle opens with the flag up and nothing faded in (0x454819, 0x4547BC). */
export const newPlatesUp = (): PlatesUp => ({ up: true, level: 0, pose: null, clock: 0 })

/** The short way round between two angles in 4096ths. */
const between = (a: number, b: number): number => {
  const off = (((a - b) % TURN_UNITS) + TURN_UNITS) % TURN_UNITS
  return Math.min(off, TURN_UNITS - off)
}

/**
 * Whether the camera stands where it stood. The exe compares whole numbers, the
 * place in world units and the angles in 4096ths (0x4A0E38..0x4A0E76), and its
 * camera can hold nothing between two of them. So a change of less than one of
 * those units is no change: it is what this camera's eases leave behind where
 * the exe's has already stopped.
 */
const unmoved = (was: CameraPose | null, now: CameraPose): boolean =>
  was !== null &&
  Math.abs(now.x - was.x) < 1 &&
  Math.abs(now.y - was.y) < 1 &&
  Math.abs(now.z - was.z) < 1 &&
  between(now.yaw, was.yaw) < 1 &&
  between(now.pitch, was.pitch) < 1

/** One frame of the screen, `seconds` long: the picture it is due, if it is. */
export function stepPlatesUp(plates: PlatesUp, camera: PlateCamera, pose: CameraPose, seconds: number): void {
  plates.clock += seconds
  if (plates.clock < FRAME_SECONDS) return
  plates.clock -= FRAME_SECONDS
  // A pass draws one picture after however many steps were due (0x47FC49).
  if (plates.clock >= FRAME_SECONDS) plates.clock = 0
  if (camera === PlateCamera.Follows) plates.up = unmoved(plates.pose, pose)
  else if (camera !== PlateCamera.Holds) plates.up = true
  if (camera === PlateCamera.Follows || camera === PlateCamera.Survey) plates.pose = { ...pose }
  plates.level = plates.up
    ? Math.min(FULLY_IN, plates.level + FADE_IN)
    : Math.max(0, plates.level - FADE_OUT)
}
