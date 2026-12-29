// CAMERA MODE 3: the camera the turn's end puts on a pig — one it left badly
// hurt, or one dying. The pig that reacts to the sergeant's remark (0x497926;
// lib/game/battle/sargeBeat.ts) and each survivor the ending's tour comes to
// (0x490F7F; lib/game/battle/ending.ts) are looked at the same way.
//
// The pass 0x497760 makes the pig the camera's subject and asks for the mode
// (0x49780B..0x497821; lib/game/battle/hurtWatch.ts). What the player sees
// (`damage/dying-camera.md` in the disasm repo, the handler 0x4A19E0 and the
// tail 0x4A0B50):
//
// - the CUT: in front of the pig, looking at its body (lib/game/subjectCut.ts).
//   A living pig is cut to again every step (`scanner/plates-up.md` § Mode 3's
//   cut); a dead one once, and from then on the camera is SETTLED;
// - settled, it BACKS OFF: a couple of steps standing, then 20 a step along
//   the line in front of the body, at the height the cut gave it, the body
//   sliding up the picture — out to 9200 and no further, until the next pig of
//   the pass or the next turn;
// - a pig alive under a settled camera — a corpse a round has got up — moves it
//   not at all: the view stands still until the pig is dead again, and backs off
//   from there (0x4A1E5F..0x4A1E61, `weapons/fire/hit-camera.md`);
// - the next dead pig gets the cut and the backing off from the start;
// - a pause that ends over a dead pig cuts once more, as far out as the camera
//   was aiming to stand, and the backing off goes on from there
//   (`frontend/pause-camera.md`; `cutAgain`).
//
// One settled step, in the handler's order: a target point 25 above the camera,
// the look point a third of the way to the body, the extra distance 20 longer,
// the target sprung to 1000 and the extra from the look point, turned round to
// the pig's front and swung off ground that stands in the way; then the common
// tail, which keeps the target 768 over the ground and moves the camera a sixth
// of the way to it on the flat and a fifth in height, and only when it is more
// than 20 off.
//
// It looks above its subject by what the mode before leaves behind (`tilt`:
// `[cam+0x6C]` takes the old `[cam+0x7C]`, 0x49F78C), and only while it backs
// off: the cut aims at the body and leaves the tilt as it is, the tail eases it
// toward none and adds it to the pitch (0x4A0DC7..0x4A0E35), where it rests 3
// above (lib/game/handLook.ts). A turn ended by a shot or with an empty hand
// reaches the pass in mode 2, which has none; a weapon still in hand when the
// clock runs out leaves mode 4's (`turns/crate-turn-camera.md`, 0x494466;
// lib/game/battle/runOut.ts). It goes on from one pig of the pass to the next:
// mode 3 asked for in mode 3 changes nothing (0x49F755).
//
// Its frame is lib/game/pressCamera.ts's — x and z the ground plane, y HEIGHT —
// and the arithmetic the exe's (lib/game/targetView.ts). Stepped one exe frame
// per call. Pure: numbers in, numbers out.

import { probeElevation, wholeSpot } from './cameraProbe'
import type { ProbeMemo } from './cameraProbe'
import type { Pig } from './game'
import { NO_LOOK } from './handLook'
import { easedLook, placeToward } from './placer'
import type { PlacedCamera } from './placer'
import type { GroundAt, Spot } from './pressCamera'
import { rowDistance } from './rowDistance'
import { CUT_RANGE, cutSpot } from './subjectCut'
import { bearingPitch, rotate, spring, swing, turn, word } from './targetView'
import { yawOfHeading } from './targeting'

/** The target starts this far above the camera (0x4A1E6D). */
export const TARGET_RAISE = 25
/** The look point's share of the way to the body, the float 0x4BD688
 * (0x4A0A76). */
export const LOOK_SHARE = 0.3330000042915344
/** The extra distance `[cam+0x7A]` grows this much a step… */
export const BACK_OFF = 20
/** …while it is under this (0x4A1FA9): so it ends on 8200. */
export const EXTRA_BOUND = 0x2000
/** The elevation is held between level (row 3's column 1, 1024, 0x4D953C) and
 * 67.5° down, in the `+0x400` frame (0x4A0900). */
export const ELEVATION_LEVEL = 1024
export const ELEVATION_STEEPEST = 0x100

/** The pig mode 3 is on, as its handler reads it each step. */
export interface PassSubject {
  /** Its body, the middle of the pig's box (lib/game/pigBox.ts) or of the mount
   * it sits in. */
  body: Spot
  /** Its heading, the remake's own. */
  heading: number
  /** Whether it is dead: the exe's state 6 and on (0x4A1A21..0x4A1A34). */
  fallen: boolean
  /** Whether the ACTING pig is in a building or vehicle: the distance spring
   * asks the turn's pig, not the subject, and doubles the row (0x4A0991). */
  inside: boolean
}

/** …and which pig that is: what the battle says of the camera's subject for as
 * long as mode 3 stands (lib/game/battle/state.ts, `visited`). */
export interface Visited extends PassSubject {
  pig: Pig['id']
  /** How many times a pause has given the camera back so far this battle
   * (lib/game/battle/cameraBack.ts): one more than at the last picture is a
   * second cut to the same pig. */
  returns: number
  /** The look above its subject the mode before left, 4096ths. */
  look: number
  /** It lay dead as a round's hit put mode 3 on it, and the round's knock got it
   * up: the one cut was a dead pig's (lib/game/battle/hitCamera.ts). */
  lying: boolean
}

/** Mode 3's camera. */
export interface PassCamera extends PlacedCamera, ProbeMemo {
  /** How much further out than the cut it aims to stand, `[cam+0x7A]`. */
  extra: number
  /** It has cut to a dead pig and backs off from here on (`[cam+0x5C]`). */
  settled: boolean
  /** This step was a cut, not a step of the backing off. */
  onCut: boolean
}

/** The cut, 0x4A1AB9..0x4A1C7F, aimed at the body: 1000 out and the extra
 * distance the camera had, which is none for a pig just come to. */
const cut = (view: PassCamera, subject: PassSubject, ground: GroundAt): void => {
  const body = wholeSpot(subject.body)
  const camera = wholeSpot(cutSpot(subject.body, subject.heading, CUT_RANGE + view.extra, ground))
  const aim = bearingPitch(camera, body)
  view.camera = camera
  view.yaw = aim.yaw
  view.pitch = aim.pitch
  view.look = body
  view.settled = subject.fallen
  view.onCut = true
}

/** 0x4A0870 at a share of 1: the turn from `from` to `to`, the short way. Its
 * wrap adds 0xFFF and not 0x1000, so a turn through nought ends one short. */
const yawStep = (from: number, to: number): number => {
  const gap = from - to
  if (gap < -0x800) return -(gap + 0xfff)
  if (gap > 0x800) return 0xfff - gap
  return gap === 0 ? 0 : -gap
}

/** 0x4A0900 at a share of 1: how far `now` is above the `wanted` elevation,
 * held to the bounds. */
const elevationGap = (now: number, wanted: number): number =>
  turn(now + 0x400) - Math.max(Math.min(turn(wanted + 0x400), ELEVATION_LEVEL), ELEVATION_STEEPEST)

/** The look point a third of the way to the body (0x4A0A70). */
export const easeOntoBody = (view: PassCamera, subject: PassSubject): void => {
  view.look = easedLook(view.look, wholeSpot(subject.body), LOOK_SHARE)
}

/**
 * What the settled branch and the glide onto a canopy (lib/game/openingGlide.ts)
 * share, 0x4A1EEA..0x4A208B and 0x4A1D4C..0x4A1E29: from `from`, the place 1000
 * and the extra from the look point, on the pig's front and swung off ground
 * that stands in the way, handed to the placer.
 */
export const comeRound = (view: PassCamera, subject: PassSubject, from: Spot, ground: GroundAt): void => {
  const { look } = view
  let target = spring(from, look, rowDistance(CUT_RANGE, subject.inside) + view.extra, 1)
  const round = yawStep(view.yaw, turn(yawOfHeading(subject.heading) - 0x800))
  if (round !== 0) target = rotate(target, look, round, 1)
  const wanted = probeElevation(view, CUT_RANGE + view.extra, view.pitch, target, look, ground)
  const climb = elevationGap(view.pitch, wanted)
  if (climb !== 0) target = swing(target, look, view.yaw, -climb)
  placeToward(view, target, ground)
}

/** The settled branch, 0x4A1E5F..0x4A208B. */
const backOff = (view: PassCamera, subject: PassSubject, ground: GroundAt): void => {
  view.onCut = false
  easeOntoBody(view, subject)
  if (view.extra < EXTRA_BOUND) view.extra += BACK_OFF
  const { x, y, z } = view.camera
  comeRound(view, subject, { x, y: word(y + TARGET_RAISE), z }, ground)
}

/** One step of the handler 0x4A19E0: the cut until it has settled on a dead
 * pig, the backing off after, and nothing at all while that pig is up again
 * (0x4A1E5F..0x4A1E61). */
export const stepPassCamera = (view: PassCamera, subject: PassSubject, ground: GroundAt): void => {
  if (!view.settled) cut(view, subject, ground)
  else if (subject.fallen) backOff(view, subject, ground)
  else view.onCut = false
}

/**
 * The end of a pause, `SetMode(3, 1)` on the pig the camera was already on
 * (0x491F61, 0x49219E): leaving MAP VIEW puts the extra distance back and skips
 * mode 3's zeroing of it (0x49F7E8, 0x49F872), the settled flag is down again
 * (0x49F798), and the handler, run once inside (0x49FDC7), cuts. No look above
 * the body is left: the one in use becomes what MAP VIEW wanted, which is none
 * (0x49F78C..0x49F790, 0x4A4D5E), and leaving it puts back no look.
 */
export const cutAgain = (view: PassCamera, subject: PassSubject, ground: GroundAt): void => {
  view.tilt = NO_LOOK
  cut(view, subject, ground)
}

/**
 * `SetMode(3, 1)` on this pig: the handler runs once inside it (0x49FDC7), so
 * the camera is on its cut at once. `tilt` is the look above its subject it
 * starts with: what the mode before left, or what the pass's last pig did.
 */
export const openPassCamera = (subject: PassSubject, ground: GroundAt, tilt: number): PassCamera => {
  const view: PassCamera = {
    camera: wholeSpot(subject.body),
    yaw: 0,
    pitch: 0,
    look: wholeSpot(subject.body),
    extra: 0,
    settled: false,
    onCut: false,
    tilt,
    memo: 0
  }
  stepPassCamera(view, subject, ground)
  return view
}
