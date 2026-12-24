// THE SIDESTEP: what a walking pig does about an object it can neither walk
// through nor step up onto, and the three things it remembers about it.
//
// `Pig::TryMove` 0x4790D9..0x47956C, `movement/sidestep.md` in the disasm repo:
//
// - from where the pig stands, at the height it has, both sides are probed at
//   twice the step's size, square to the way it FACES, walking backwards too
//   (0x47911A..0x47912C, 0x47913A, 0x47927E). A side is clear when its probe
//   meets nothing or the landscape alone (0x47923B, 0x47937E);
// - with no side remembered it goes left if the left is clear, else right; with
//   one remembered it goes to that side or nowhere, the other being clear or not
//   (0x479383..0x4793A8);
// - it moves 8 to that side, whatever the step, and nothing forward, and the spot
//   is neither probed nor held at the edge of the world (0x4794C4, 0x4794D1);
// - on the 26th refusal since the side was taken, the other side clear all the
//   while, the side is forgotten; that try still stands (0x4794F8..0x47950C). With
//   both sides blocked nothing is counted (0x4794F0).
//
// Whatever else a step comes to forgets the side (0x478DCB, 0x479649, 0x47967A,
// 0x46B535), so do a new pig and a respawn (0x466E56, 0x4675C1). A step the count
// below stops does not (0x478F4F), and nor does a pig that does not walk.
//
// **The step up's count**, `[pig+0x3C4]`: a byte that every update of every pig
// raises, walking or not (0x46CBED), and that a try at the step up puts to 0
// (0x478F81). A pig that meets an object with it at 0 stands that frame
// (0x478F02): the byte has come round, 256 updates after the last try. It is at 0
// at birth too, and raised before that pig's first step.
//
// The exe asks all this once a frame, and the engine steps a sixtieth
// (lib/game/engine.ts `STEP_SECONDS`): the slide is spread over the steps and the
// two counts are carried until a whole frame has run, as the wedge's is
// (lib/game/wedge.ts).
//
// Pure: a memory and what the probes said in, the way and the memory out.

import { FRAME_SECONDS } from './ballistics'
import type { Point } from './pose'
import { ANGLE_UNITS, yawOfHeading } from './targeting'
import { TWO_PI_EXE, ftol, turn } from './targetView'

/** `[pig+0x3C6]`: the side the pig is going round by. The exe's own 0, 1 and 0xFF. */
export enum Side {
  Left = 'left',
  Right = 'right',
  None = 'none'
}

/** What one pig remembers of its steps into objects, from turn to turn. */
export interface StepMemory {
  /** `[pig+0x3C4]`: the updates since the step up was last tried, cut to a byte. */
  sinceStepUp: number
  /** Whether this frame's raise has brought that byte round to 0. */
  cameRound: boolean
  /** The part of the next frame the engine's steps have run, 0 to 1. */
  frameCarry: number
  side: Side
  /** `[pig+0x3C5]`: the refusals since the side was taken. */
  refusals: number
  /** …and the part of the next one, 0 to 1. */
  refusalCarry: number
  /**
   * Where a slide or a refused step left the pig off the ground's own height, or
   * null: it keeps that height until a plain step puts it down (0x4793BC). It
   * holds only while the pig is still there, so whatever else moves the pig ends it.
   */
  keptAt: Kept | null
}

/** A height kept, and where: the point the pig is at, as the game has it. */
interface Kept extends Point {
  /** The height of its feet in the exe, which in the water is not `y`: the exe stands
   * a swimmer on the bed (0x479860), and the remake sinks it under the surface
   * (`restingY`, lib/game/locomotion.ts). */
  foot: number
}

/** A byte's worth of updates. */
const COUNT_ROUND = 0x100
/** Past this many refusals the side is forgotten (`0x19`, 0x479508). */
export const REFUSED_TRIES = 0x19
/** How far to the side a frame's slide goes (the push at 0x4793F4, 0x479434). */
export const SIDESTEP = 8
/** A quarter of a turn (0x47913A, 0x47927E). */
const QUARTER = ANGLE_UNITS / 4
/** How far short of a whole frame a carry may sit and still have reached it: a sum
 * of sixtieths never lands exactly on a twenty-fifth. */
const ON_THE_FRAME = 1e-9

/** A pig new on the field: 0, 0 and no side (0x466E4A..0x466E56; the respawn's
 * 0x4675B5..0x4675C1). */
export const createStepMemory = (): StepMemory => ({
  sinceStepUp: 0,
  cameRound: false,
  frameCarry: 0,
  side: Side.None,
  refusals: 0,
  refusalCarry: 0,
  keptAt: null
})

/** One step of `delta` seconds of the pig's own update, ahead of its walk (0x46CBED). */
export function raiseStepCount(memory: StepMemory, delta: number): void {
  memory.frameCarry += delta / FRAME_SECONDS
  while (memory.frameCarry >= 1 - ON_THE_FRAME) {
    memory.frameCarry -= 1
    memory.sinceStepUp = (memory.sinceStepUp + 1) % COUNT_ROUND
    memory.cameRound = memory.sinceStepUp === 0
  }
}

/** The side is no longer kept to. The refusals are not cleared here: the next side
 * taken does that. */
export const forgetSide = (memory: StepMemory): void => {
  memory.side = Side.None
}

/** The height the feet keep while the pig is still where a slide or a refusal left it
 * off the ground (`Kept.foot`), or null when it keeps none. */
export const keptFoot = ({ keptAt }: StepMemory, { x, y, z }: Point): number | null =>
  keptAt !== null && keptAt.x === x && keptAt.y === y && keptAt.z === z ? keptAt.foot : null

/** 0x44E620 at the battle's own precision: the x87 rounds the table's angle and each
 * product to 24 bits (0x4820A0), so along an axis a whole distance stays whole.
 * `targetView.ts`'s `along` does the same sum in double, and comes out one short there
 * (senyaak/pigs-of-worldwar#1790 has it). */
const alongInSingle = (distance: number, angle: number): { x: number; z: number } => {
  const at = Math.fround(turn(angle) * TWO_PI_EXE) / ANGLE_UNITS
  return { x: ftol(Math.fround(distance * Math.cos(at))), z: ftol(Math.fround(distance * Math.sin(at))) }
}

/** `distance` to one side of a pig facing `heading`. The pig's left is a quarter MORE in
 * the exe's angle, which its left key raises (0x492C46, 0x46AFA8). */
const toSide = (heading: number, side: Side.Left | Side.Right, distance: number): { x: number; z: number } =>
  alongInSingle(distance, yawOfHeading(heading) + (side === Side.Left ? QUARTER : -QUARTER))

/**
 * One step of the sidestep: where it moves the pig, from where it stands, or null
 * when it is refused. `stride` is the refused step's size over a whole frame, and
 * `clear` says whether a side's probe, that offset from the pig, is clear.
 */
export function sidestep(
  memory: StepMemory,
  heading: number,
  stride: number,
  delta: number,
  clear: (offset: { x: number; z: number }) => boolean
): { x: number; z: number } | null {
  const probe = Math.round(2 * Math.abs(stride))
  const left = clear(toSide(heading, Side.Left, probe))
  const right = clear(toSide(heading, Side.Right, probe))
  const frames = delta / FRAME_SECONDS
  const side = sideToTake(memory.side, left, right)
  if (side === null) {
    if (left || right) refuse(memory, frames)
    return null
  }
  memory.side = side
  memory.refusals = 0
  memory.refusalCarry = 0
  const slide = toSide(heading, side, SIDESTEP)
  return { x: slide.x * frames, z: slide.z * frames }
}

/** The table of 0x479383..0x4793A8: a remembered side is the only one tried. */
const sideToTake = (kept: Side, left: boolean, right: boolean): Side.Left | Side.Right | null => {
  if (left && kept !== Side.Right) return Side.Left
  if (right && kept !== Side.Left) return Side.Right
  return null
}

/** A refusal with the other side clear (0x4794F8..0x47950C). */
function refuse(memory: StepMemory, frames: number): void {
  memory.refusalCarry += frames
  while (memory.refusalCarry >= 1 - ON_THE_FRAME) {
    memory.refusalCarry -= 1
    memory.refusals += 1
    if (memory.refusals > REFUSED_TRIES) forgetSide(memory)
  }
}
