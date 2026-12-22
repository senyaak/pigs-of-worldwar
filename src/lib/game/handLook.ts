// A CAMERA MODE'S LOOK ABOVE ITS SUBJECT, mode 4's and mode 0's: the
// weapon-in-hand camera does not aim at the pig, or the missile, it rides,
// but a little above it, and it gets there gradually.
//
// Read in `weapons/fire/targeting-camera.md` item 5 (the disasm repo):
// `[cam+0x7C]` is how far above the subject a camera mode looks, in 4096ths
// of a turn, and `Camera::SetMode` gives mode 4 **0xAC** (0x49FCED) — 15.1°.
// The tilt in use is `[cam+0x6C]`: `SetMode` starts it at the old mode's
// `[cam+0x7C]` (0x49F78C..0x49F790), and the common tail every mode-4 frame
// ends in eases it toward the new one, then aims the camera at the subject
// with the tilt added to the pitch (0x4A0DC7..0x4A0E35,
// `weapons/fire/press-camera.md` § the tail). What the player sees:
//
// - taking a weapon in hand, the view's axis rises off the subject toward
//   15.1° above it, a third of what is left a frame;
// - it stops 3 short (0xA9), because a third of 3, truncated, is nothing;
// - a change of mode starts the new one's ease from the OLD mode's look, not
//   from the tilt in use, so a change in mid-ease jumps to where the old mode
//   was going (`[cam+0x6C]` takes the old `[cam+0x7C]`, 0x49F78C..0x49F790).
//
// Mode 0, the chase the camera watches a crate from, has a look of its own,
// 0x46 (0x49FCF8), and runs the same tail (its calls 0x4A10CF, 0x4A11C3,
// `scanner/plates-up.md` § Which camera modes run the tail): a crate is
// watched with the axis easing to 4.2° above it, and the camera coming back
// to mode 4 eases up from there.
//
// The press view, mode 0x10, ends in the same tail (0x4A39F7..0x4A3A02,
// `weapons/fire/press-camera.md` § The press's branch step 6) with a look of
// none (0x49F794): the old mode's look fades out a third a frame, truncated,
// and comes to rest 3 above the pig, not on it — 0xAC goes 115, 77, … 4, 3
// (the replay `weapons/fire/press-camera.py`).
//
// Pure: 4096ths in, 4096ths out, one exe frame per step. The renderer draws
// between the last whole step and the next (three/chase.ts).

/** Mode 4's `[cam+0x7C]`: 0xAC 4096ths above the subject (0x49FCED). */
export const HAND_LOOK = 0xac

/** Mode 0's `[cam+0x7C]`: 0x46 4096ths above the subject (0x49FCF8). */
export const CHASE_LOOK = 0x46

/** The tail's share: the float 0x3EAA7EFA, stored at 0x4A0C60 and multiplied
 * in at 0x4A0DE6 — 0.333, not a third. */
export const LOOK_SHARE = 0.3330000042915344

/** The tail moves the tilt only while the gap is over 2 (`cmp eax, 2; jle`,
 * 0x4A0DDD). */
export const LOOK_STILL = 2

/** The `[cam+0x7C]` every `SetMode` writes first, and the look of a mode whose
 * arm writes none of its own: the press view's among them (0x49F794). */
export const NO_LOOK = 0

/** 4096ths of a turn, as radians. */
export const lookRadians = (units: number): number => (units * 2 * Math.PI) / 4096

/**
 * One exe frame of the tail's ease: the gap a third closed, truncated toward
 * zero (`ftol` 0x4AE390), and nothing within `LOOK_STILL` (0x4A0DC7..0x4A0DF1).
 */
export function stepLook(tilt: number, wanted: number): number {
  const gap = wanted - tilt
  if (Math.abs(gap) <= LOOK_STILL) return tilt
  return tilt + Math.trunc(gap * LOOK_SHARE)
}

/** The tilt as the renderer carries it: the exe's `[cam+0x6C]` after the last
 * whole frame, how far into the next frame the picture is, and which mode's
 * look it is easing toward. */
export interface Look {
  tilt: number
  clock: number
  wanted: number
}

/** A look already resting on `wanted` — a camera with no old view to ease
 * from. */
export const restingLook = (wanted: number): Look => ({ tilt: wanted, clock: 0, wanted })

/** The tilt to draw: between the last whole frame's and the next one's, by how
 * far into that frame the picture is. */
export function drawnLook(look: Look): number {
  return look.tilt + (stepLook(look.tilt, look.wanted) - look.tilt) * look.clock
}

/**
 * `frames` more exe frames of the ease toward `wanted`, which may be a
 * fraction: whole frames are stepped exactly, the rest is kept for
 * `drawnLook`. A new `wanted` is a `SetMode`: the tilt starts at the OLD
 * mode's look (0x49F78C..0x49F790) and the new mode's ease on the next whole
 * frame.
 */
export function easeLook(look: Look, wanted: number, frames: number): Look {
  let tilt = look.tilt
  let clock = look.clock
  if (wanted !== look.wanted) {
    tilt = look.wanted
    clock = 0
  }
  clock += frames
  while (clock >= 1) {
    const next = stepLook(tilt, wanted)
    clock -= 1
    if (next === tilt) {
      clock = 0
      break
    }
    tilt = next
  }
  return { tilt, clock, wanted }
}
