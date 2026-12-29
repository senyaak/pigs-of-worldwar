// THE GLIDE ONTO A PIG UNDER ITS CANOPY: camera mode 3 asked for without the
// snap, which `StartGame` alone does (0x4969CD). Read whole in
// `parachute/opening-camera.md` (the disasm repo). What the player sees:
//
// - the camera sets out from the map's middle at height 0, looking straight at
//   the pig from the first picture, and sweeps round to its front in about a
//   second;
// - it comes down with the pig, level with it, and backs away 25 a step until
//   the pig is down, from 1000 out; the landing does not take that back;
// - a pause ends the glide: from then on the camera is CUT in front of the pig
//   every step, 300 over its body and as far out as it had come (0x491F61,
//   0x49219E).
//
// A step is the backing off of lib/game/passCamera.ts without its lift. Its
// frame is that file's. Pure: numbers in, numbers out.

import { wholeSpot } from './cameraProbe'
import { BUILT_CAMERA, STEPS_BEFORE_PICTURE } from './mapFlight'
import { EXTRA_BOUND, comeRound, cutAgain, easeOntoBody } from './passCamera'
import type { PassCamera, PassSubject } from './passCamera'
import type { GroundAt } from './pressCamera'

/** How much further out it stands each step the pig is under its canopy or
 * falling from it (0x4A1E50). */
export const CANOPY_BACK_OFF = 25

export interface GlideSubject extends PassSubject {
  /** Still on its way down, `[pig+0x225]`: a canopy cut by FIRE leaves it up. */
  hanging: boolean
}

export interface OpeningGlide extends PassCamera {
  /** A pause has given the camera back: every step is a cut. */
  held: boolean
}

/** One step of the handler 0x4A19E0 on a pig alive: the glide 0x4A1C99, or the
 * cut, and the end they share (0x4A1E31..0x4A1E5E). */
export const stepOpeningGlide = (view: OpeningGlide, subject: GlideSubject, ground: GroundAt): void => {
  if (view.held) cutAgain(view, subject, ground)
  else {
    easeOntoBody(view, subject)
    comeRound(view, subject, view.camera, ground)
  }
  if (subject.hanging && view.extra < EXTRA_BOUND) view.extra += CANOPY_BACK_OFF
}

/**
 * The glide as its first picture shows it. `tilt` is the look above its subject
 * the mode before leaves: none out of the pregame card's flight, which holds
 * its own at none (0x4A4D5E).
 */
export const openOpeningGlide = (subject: GlideSubject, ground: GroundAt, tilt: number): OpeningGlide => {
  const view: OpeningGlide = {
    ...BUILT_CAMERA,
    // `SetMode` puts the look point on the body (0x49FD12..0x49FD86).
    look: wholeSpot(subject.body),
    tilt,
    extra: 0,
    settled: false,
    onCut: false,
    memo: 0,
    held: false
  }
  for (let step = 0; step < STEPS_BEFORE_PICTURE; step++) stepOpeningGlide(view, subject, ground)
  return view
}
