// THE OVERLAY'S PIG OBJECT — what it remembers between draws, and so how a
// change of clip eases in (`[exe]` frontend/display-overlay.md § Every call,
// § A clip change: four drawn frames of crossfade).
//
// Two halves keep it. The exe's overlay 0x4808C0, on every call, notes a clip
// change (the old clip and frame are kept) and works the frame out of the
// phase. The library's model draw (`_d3d.dll` 0x10011E80) then decides, per
// channel, whether this draw is plain or a blend, and counts the blends:
// four, at 1/4, 2/4, 3/4 and 4/4, and the fifth is plain. It counts DRAWS, so
// a draw the visibility test drops does not count.
//
// The second channel is the weapon's. Every overlay pig holds none, so its
// clip is −1 for good; a new object's kept weapon clip is 0, and its first
// four drawn frames settle bones 1..8 from clip 0's first frame (dll
// 0x10011EF8..0x10011F24, 0x100120AD..0x100120E8).
//
// Pure: numbers in, numbers out.

/** How many draws a change eases over: `[0x1002ECA8]`, a constant. */
export const EASE_DRAWS = 4

/** No clip: the weapon channel's −1. */
export const NO_CLIP = -1

/** The object's fields the two halves read and write (display-overlay.md
 * § The object, § A clip change). */
export interface OverlayObject {
  /** `+0x10`, `+0x08`: the clip and its frame now. */
  clip: number
  frame: number
  /** `+0x12`, `+0x0C`: the clip and frame it eases from. */
  keptClip: number
  keptFrame: number
  /** `+0x20`: the primary channel's count of blended draws. */
  counter: number
  /** `+0x1E`, `+0x18`, `+0x24`: the weapon channel's kept clip, kept frame
   * and count. Its own clip is `+0x1C`, always NO_CLIP here. */
  weaponKept: number
  weaponKeptFrame: number
  weaponCounter: number
  /** `+0x28`: the last draw was a plain one. */
  plain: boolean
}

/** A new object, as the overlay makes it on a slot's first call (0x4808D6..
 * 0x4809BD): zeroed, then the weapon clip −1, the counts 4 and `+0x28` 1. */
export function newOverlayObject(): OverlayObject {
  return {
    clip: 0,
    frame: 0,
    keptClip: 0,
    keptFrame: 0,
    counter: EASE_DRAWS,
    weaponKept: 0,
    weaponKeptFrame: 0,
    weaponCounter: EASE_DRAWS,
    plain: true
  }
}

/** The frame a phase lands on: frame count × phase / 4095, cut (0x480B5B..
 * 0x480B84). A phase of 4095 or more gives the count itself or past it. */
export function frameAt(frameCount: number, phase: number): number {
  return Math.trunc(frameCount * phase * (1 / 4095))
}

/** The exe's half of a call (0x4809C0..0x4809F9, 0x480B5B..0x480B84): a new
 * clip keeps the old clip and frame and starts at frame 0; then the frame is
 * worked out of the phase. */
export function callOverlay(object: OverlayObject, clip: number, phase: number, frameCount: number): void {
  if (clip !== object.clip) {
    object.keptClip = object.clip
    object.keptFrame = object.frame
    object.clip = clip
    object.frame = 0
  }
  object.frame = frameAt(frameCount, phase)
}

/** One keyframe: a clip and a frame of it. */
export interface Keyframe {
  clip: number
  frame: number
}

/** What a draw shows: a plain keyframe, or a blend of kept and now at
 * `weight` — with bones 1..8 eased from their own kept keyframe. */
export type OverlayPose =
  | { blend: false; now: Keyframe }
  | { blend: true; weight: number; kept: Keyframe; now: Keyframe; upperKept: Keyframe }

/**
 * The library's half (dll 0x10011E80..0x10011F6A), for a draw the visibility
 * test let through.
 */
export function drawOverlay(object: OverlayObject): OverlayPose {
  const now = { clip: object.clip, frame: object.frame }
  // Both channels already where they are going: plain, and `+0x28` is left
  // as it was (0x10011EB0..0x10011EB6 → 0x10011F63).
  if (object.clip === object.keptClip && object.weaponKept === NO_CLIP) {
    object.keptFrame = object.frame
    object.weaponKeptFrame = 0
    return { blend: false, now }
  }
  let blended = false
  if (object.clip !== object.keptClip && (object.counter < EASE_DRAWS || object.plain)) {
    if (object.plain) object.counter = 0
    object.counter++
    blended = true
  } else {
    object.keptClip = object.clip
    object.counter = EASE_DRAWS
  }
  if (object.weaponKept !== NO_CLIP && (object.weaponCounter < EASE_DRAWS || object.plain)) {
    if (object.plain) object.weaponCounter = 0
    object.weaponCounter++
    blended = true
  } else {
    object.weaponKept = NO_CLIP
    object.weaponCounter = EASE_DRAWS
  }
  if (blended) {
    object.plain = false
    // The weapon channel's clip is −1, so its new side is the primary's
    // keyframe now and its weight the primary's (dll 0x100120DA..0x100120E8);
    // its kept side is its own kept clip, or the primary's kept keyframe once
    // that is −1 too (0x100120AD..0x100120B9).
    const kept = { clip: object.keptClip, frame: object.keptFrame }
    const upperKept =
      object.weaponKept === NO_CLIP ? kept : { clip: object.weaponKept, frame: object.weaponKeptFrame }
    return { blend: true, weight: object.counter / EASE_DRAWS, kept, now, upperKept }
  }
  object.plain = true
  object.keptFrame = object.frame
  object.weaponKeptFrame = 0
  return { blend: false, now }
}
