// ONE FRAME OF A BEE OR A BUTTERFLY — the animals' update 0x438920 for species
// 2 and 3 (0x4390CC..0x4394B6, read whole in `objects/animals.md` § The bee and
// the butterfly). What the player sees:
//
// - a butterfly swaps its two models every frame; a bee has one;
// - each flies straight at its target, a bee 64 a frame and a butterfly 32;
// - arrived (within 64 on x and z), one time in 32 it looks for something to go
//   to (lib/game/animalSeek.ts), else it wanders 512 further: past the thing it
//   follows, 256..383 over it, or on from where it was and up or down a little;
// - its height moves 32 a frame toward the target's, never under 256 over the
//   ground, and the body jitters up to 63 under it every frame.
//
// Pure: one exe frame (`FRAME_SECONDS`) per `stepHover`.

import type { Rand } from './ambientAirship'
import { KIND, Species } from './animals'
import type { Animal } from './animals'
import { HOVER, HOVER_MASK, seek } from './animalSeek'
import type { SeekWorld } from './animalSeek'
import { ANGLE_UNITS, bearingOf } from './targeting'
import { along } from './targetView'

/** Arrived: within 0x40 of the target on x AND on z (0x439122, 0x43915B). */
export const HOVER_NEAR = 0x40
/** One arrival in 32 looks for something: `rand & 0x1F` of 0 (0x439169). */
export const SEEK_MASK = 0x1f
/** …else a step of 0x200 at `rand & 0xFFF` (0x439183..0x439199)… */
export const WANDER = 0x200
/** …and with nothing followed the target's y by `(rand & 0x3F) − 0x20`
 * (0x4391BC..0x4391C7). */
export const DRIFT_MASK = 0x3f
export const DRIFT_BIAS = 0x20
/** A bee's speed and a butterfly's (0x439362, 0x43935E). */
export const BEE_SPEED = 0x40
export const BUTTERFLY_SPEED = 0x20
/** The height moves this toward the target's when further from it
 * (0x4393FD..0x439410)… */
export const CLIMB = 0x20
/** …and is lifted to the ground + 0x100 when under it (0x439473..0x439482). */
export const FLOOR = 0x100
/** The body's y is the height less `rand & 0x3F` (0x439489..0x4394B3). */
export const JITTER_MASK = 0x3f

/** What the frame reads beside the animal: the choice's world. */
export interface HoverWorld extends SeekWorld {
  /** Where a thing on the world list is now, or null for one gone from it. */
  where(key: NonNullable<Animal['follows']>): { x: number; y: number; z: number } | null
}

/** One frame of 0x4390CC..0x4394B6. */
export function stepHover(animal: Animal, world: HoverWorld, rand: Rand): void {
  // The butterfly's wings (0x4390D1..0x4390E7).
  if (animal.species === Species.Butterfly) animal.kind = animal.kind === KIND.BUTTFLY ? KIND.BUTTFLY1 : KIND.BUTTFLY
  const x = Math.trunc(animal.x)
  const z = Math.trunc(animal.z)
  if (Math.abs(animal.target.x - x) < HOVER_NEAR && Math.abs(animal.target.z - z) < HOVER_NEAR) {
    arrive(animal, world, rand)
  } else {
    // On the way (0x43929B..0x4393E9): turned along the bearing, and moved.
    animal.yaw = bearingOf({ x, y: Math.trunc(animal.y), z }, animal.target).yaw
    animal.turn = { order: 'yxz', y: -animal.yaw & (ANGLE_UNITS - 1), x: 0, z: 0 }
    const step = along(animal.species === Species.Butterfly ? BUTTERFLY_SPEED : BEE_SPEED, animal.yaw)
    animal.x = x + step.x
    animal.z = z + step.z
  }
  // The height (0x4393EC..0x4394B3), game space: up is the smaller y.
  if (animal.height > animal.target.y + CLIMB) animal.height -= CLIMB
  else if (animal.height < animal.target.y - CLIMB) animal.height += CLIMB
  const floor = Math.trunc(world.ground(Math.trunc(animal.x), Math.trunc(animal.z))) - FLOOR
  if (animal.height > floor) animal.height = floor
  animal.y = animal.height + (rand() & JITTER_MASK)
}

/** Arrived (0x439164..0x439296): the choice, or a wander; no move this frame. */
function arrive(animal: Animal, world: HoverWorld, rand: Rand): void {
  if ((rand() & SEEK_MASK) === 0) {
    seek(animal, world, rand)
    return
  }
  const step = along(WANDER, rand() & (ANGLE_UNITS - 1))
  const followed = animal.follows === null ? null : world.where(animal.follows)
  if (followed === null) {
    animal.target.x += step.x
    animal.target.z += step.z
    animal.target.y -= (rand() & DRIFT_MASK) - DRIFT_BIAS
  } else {
    animal.target.x = Math.trunc(followed.x) + step.x
    animal.target.y = Math.trunc(followed.y) - (HOVER + (rand() & HOVER_MASK))
    animal.target.z = Math.trunc(followed.z) + step.z
  }
  animal.height = Math.trunc(animal.y)
}
