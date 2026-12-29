// A GUN'S ROUND, FRAME BY FRAME: straight for its life, then falling, until
// something ends it.
//
// Read in `weapons/fire/past-its-life.md`, `weapons/fire/water-skip.md` § After
// the kick and `weapons/missiles/hits-nothing.md` (the disasm repo). What the
// player sees:
//
// - a round flies a dead straight line for its life, then curves over and falls
//   like a thrown thing, 10 a frame squared with no drag, and comes down
//   somewhere. Its life does not end it (0x4368F5..0x436917);
// - the two flame throwers' flames are the exception: they go out on the frame
//   that takes them past their life (0x436925);
// - a round that leaves the map ends at its edge (0x436044..0x43614C).
//
// The projectile's update does this once a frame, after the physics has moved
// the body and its contacts are answered. A round's contacts are the bullets'
// (lib/game/bullets.ts), asked along the way as `met`; a dart's frame has a
// ground test of its own and shares the rest (lib/game/dart.ts).
//
// Pure, game space (Y-down), units a second like every speed in lib/game.

import { FRAME_SECONDS, PLAIN_GRAVITY } from './ballistics'
import type { FrameWay } from './frameWay'
import type { Point } from './pose'
import { advanceShot } from './projectile'
import type { Projectile, Shot } from './projectile'
import { goesOffOnTouch } from './rocket'

/** The kinds that go out at their life, 23 (14 FLAME THROWER) and 45 (the
 * pillbox's 46): the tail names the two (0x43690B, 0x436910). */
const FLAME_KINDS: readonly Projectile['kind'][] = [0x17, 0x2d]

/** Whether this round is a flame thrower's flame. */
export const isFlame = (kind: Projectile['kind']): boolean => FLAME_KINDS.includes(kind)

/** The height clamp: a projectile is put back at 31766 (0x435F65..0x435F7C),
 * compared as a 16-bit word (`cmp ax, 7C16h`, 0x435F6A). */
const HEIGHT_CLAMP = 31766
/** The map's edge on x and z, ±15871 (0x436044..0x436076, 0x4360C6..0x43610E). */
const EDGE = 15871
/** …and the same test's bound on the height, ±32766 (0x43607C..0x4360C4). */
const EDGE_HEIGHT = 32766

/** A truncated coordinate read as a signed 16-bit word, as the update's clamp
 * and edge test read it (`ftol` 0x4AE390, then `cmp ax`). */
const word = (value: number): number => ((Math.trunc(value) & 0xffff) ^ 0x8000) - 0x8000

/**
 * The update's clamp (0x435F65..0x435F7C): a height whose word reads over 31766
 * is put at 31766, so one sunk 32769 to 33769 under the map is put at the top of
 * the world over the same spot, still falling, a defect of the exe built as it
 * has it (docs/facts/exe-fixes.md). True when it was put there.
 */
export function clampHeight(shot: Shot): boolean {
  if (word(-shot.y) <= HEIGHT_CLAMP) return false
  shot.y = -HEIGHT_CLAMP
  return true
}

/** Whether a projectile is past the map's edge: x or z past ±15871, or a height
 * past ±32766 (0x436044..0x43610E). Each is cut to a whole number first, so
 * 15871 and what is left of its unit are inside. */
export function pastEdge(at: Point): boolean {
  const x = word(at.x)
  const z = word(at.z)
  const height = word(-at.y)
  return x < -EDGE || x > EDGE || z < -EDGE || z > EDGE || height < -EDGE_HEIGHT || height > EDGE_HEIGHT
}

/**
 * Gravity, at the end of the move that closes frame `frame` of the flight. The
 * update that takes the age past the life turns it on, once and for good
 * (0x4368F5..0x436917; 0x4164FD..0x4164FF), so it is first added in the frame
 * after that one, and the step adds it after the move (0x410EAD).
 */
export function fall(shot: Shot, frame: number): void {
  if (frame - 1 > shot.life) shot.vy += PLAIN_GRAVITY * FRAME_SECONDS
}

/**
 * Fly for `delta` seconds, along each frame's straight line: `met` is asked at
 * steps no longer than `reach`, with where the step began and the frame it is part
 * of, and `frameEnd` where each of the exe's frames ends, with that frame's number,
 * counted from 1 at the launch. What ended the flight, or null.
 */
export function flyFrames<End>(
  shot: Shot,
  delta: number,
  reach: number,
  met: (from: Point, way: FrameWay) => End | null,
  frameEnd: (frame: number) => End | null
): End | null {
  let left = delta
  while (left > 0) {
    const frame = Math.floor(shot.age) + 1
    const toFrame = (frame - shot.age) * FRAME_SECONDS
    // The nudge keeps a sum of steps from stopping a hair short of a frame's end.
    const ends = toFrame <= left + 1e-9
    const piece = ends ? toFrame : left
    const speed = Math.hypot(shot.vx, shot.vy, shot.vz)
    const steps = Math.max(1, Math.ceil((speed * piece) / reach))
    /** What of this frame is flown already, in seconds: its line is straight, so it
     * began that far back along it. */
    const flown = (shot.age - frame + 1) * FRAME_SECONDS
    const began = { x: shot.x - shot.vx * flown, y: shot.y - shot.vy * flown, z: shot.z - shot.vz * flown }
    for (let step = 0; step < steps; step++) {
      const from = { x: shot.x, y: shot.y, z: shot.z }
      advanceShot(shot, piece / steps)
      const end = met(from, { from: began, ended: ends && step === steps - 1 })
      if (end !== null) return end
    }
    if (!ends) return null
    left -= piece
    shot.age = frame
    const end = frameEnd(frame)
    if (end !== null) return end
  }
  return null
}

/**
 * The end of a round's frame in the update's order: the clamp, the edge, the
 * life. True when the round is over there, having touched nothing.
 *
 * - The 15 ROCKET is over at the top of the world (0x435F85), where every other
 *   round is only held.
 * - Past the edge the round is put back on the x and z it had a frame before
 *   (0x436110..0x43613E) and is over.
 * - A flame is over once its age is past its life (0x436901..0x436925).
 *
 * `[gap]` The rocket's blast at the top and at the edge is
 * senyaak/pigs-of-worldwar#899.
 */
function overAtFrameEnd(shot: Shot, kind: Projectile['kind'], frame: number): boolean {
  if (clampHeight(shot) && goesOffOnTouch(kind)) return true
  if (pastEdge(shot)) {
    shot.x = Math.trunc(shot.x - shot.vx * FRAME_SECONDS)
    shot.z = Math.trunc(shot.z - shot.vz * FRAME_SECONDS)
    return true
  }
  return isFlame(kind) && frame > shot.life
}

/**
 * Fly a gun's round that is not a dart for `delta` seconds. `met` is what it
 * meets where it now is, come there `from` in the frame `way`, or null; `'air'` is a
 * round that is over having met nothing.
 */
export function flyRound<Met>(
  shot: Shot,
  kind: Projectile['kind'],
  delta: number,
  reach: number,
  met: (from: Point, way: FrameWay) => Met | null
): Met | 'air' | null {
  return flyFrames<Met | 'air'>(shot, delta, reach, met, (frame) => {
    fall(shot, frame)
    return overAtFrameEnd(shot, kind, frame) ? 'air' : null
  })
}
