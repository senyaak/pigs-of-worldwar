// ONE FRAME OF A FISH — the animals' update 0x438920 for species 0
// (0x438C88..0x4390CB, read whole in `objects/animals.md` § The fish), and the
// leap points it jumps from (0x51BAC0, § The leap points). What the player
// sees, on the 13 maps with FISH records:
//
// - two fish only, unseen in the water; the map's FISH records are the points
//   they leap from, up to 32 of them;
// - now and then — one frame in 128 for each, while a turn is being played —
//   one leaps from a random point straight up, 64..95 a frame, tumbling head
//   over tail and rolling at once, and falls back under plain gravity;
// - landing, it is gone again, with a small splash and a quiet water sound.
//
// Pure: one exe frame (`FRAME_SECONDS`) per `stepFish`. The world's physics
// runs before the objects' updates in the exe's step (`damage/dying-body.md`
// § The physics moves an awake body), so a leaping fish's body is moved first
// (`flyFish`) and its update reads where that left it.

import type { Rand } from './ambientAirship'
import type { Animal } from './animals'
import { stepFree } from './freeBody'
import { ANGLE_UNITS } from './targeting'

/** At most 32 points (0x51BAC0, 8 bytes each to 0x51BBC0; 0x4398A0's
 * `count < 32`). */
export const LEAP_POINTS = 32

/** One leap point: where a FISH record stands, and whether a fish is leaping
 * from it (the busy word at +6). */
export interface LeapPoint {
  x: number
  z: number
  busy: boolean
}

/** One frame in 128 tries: `rand & 0x7F` of 0 (0x438C96..0x438C9D). */
export const LEAP_MASK = 0x7f
/** The body starts 16 over the ground (0x438DC4). */
export const LEAP_START = 0x10
/** Thrown straight up at `0x40 + (rand & 0x1F)` a frame (0x438DF7..0x438E05). */
export const LEAP_SPEED = 0x40
export const LEAP_SPEED_MASK = 0x1f
/** It tumbles 0x20 a frame about both axes (0x438E2E, 0x439089..0x4390B6). */
export const TUMBLE_RATE = 0x20

/** What a fish's frame reads and makes. */
export interface FishWorld {
  points: LeapPoint[]
  /** The ground at (x, z), game Y-down (`Map::SampleHeight` 0x4A5140). */
  ground(x: number, z: number): number
  /** The game is in a mode that lets a fish leap: 6..11 or 18, or any other on
   * a frame `[0x537FC0]` is 1 (0x438CA3..0x438CD9). */
  leaping: boolean
  /** It fell back here (game space): FT_WATER and effect 0x1F
   * (0x43900B..0x439058). */
  landed(at: { x: number; y: number; z: number }): void
}

/** The physics' half of a leaping fish's frame: plain gravity
 * (lib/game/freeBody.ts). A fish in the water has no awake body. */
export function flyFish(fish: Animal): void {
  if (!fish.aloft) return
  const { at, velocity } = stepFree({ x: fish.x, y: fish.y, z: fish.z }, fish.velocity)
  fish.x = at.x
  fish.y = at.y
  fish.z = at.z
  fish.velocity = velocity
}

/** One frame of 0x438C88..0x4390CB. */
export function stepFish(fish: Animal, world: FishWorld, rand: Rand): void {
  if (fish.aloft) fall(fish, world)
  else leap(fish, world, rand)
}

/** In the water (0x438C88..0x438EF6). */
function leap(fish: Animal, world: FishWorld, rand: Rand): void {
  if ((rand() & LEAP_MASK) !== 0) return
  if (!world.leaping) return
  const count = world.points.length
  if (count === 0) return
  // A point; a busy one is traded for the next, or the last for the one
  // before it, and not tested again (0x438CDF..0x438D13).
  let point = rand() % count
  if (world.points[point].busy) point = point < count - 1 ? point + 1 : point - 1
  fish.point = point
  const from = world.points[point]
  from.busy = true
  fish.x = from.x
  fish.z = from.z
  fish.y = Math.trunc(world.ground(from.x, from.z)) - LEAP_START
  fish.drawn = true
  fish.aloft = true
  // Thrown at 0x400, straight up: game space is Y-down.
  fish.velocity = { x: 0, y: -(LEAP_SPEED + (rand() & LEAP_SPEED_MASK)), z: 0 }
  fish.yaw = rand() & (ANGLE_UNITS - 1)
  fish.tumble = 0
  fish.bank = TUMBLE_RATE
  fish.turn = { order: 'yxz', y: -fish.yaw & (ANGLE_UNITS - 1), x: 0, z: 0 }
}

/** In the air (0x438EF7..0x4390CB): tumbling while over the ground, back in
 * the water once under it. */
function fall(fish: Animal, world: FishWorld): void {
  const ground = Math.trunc(world.ground(Math.trunc(fish.x), Math.trunc(fish.z)))
  if (Math.trunc(fish.y) <= ground) {
    fish.tumble = (fish.tumble + fish.bank) & (ANGLE_UNITS - 1)
    fish.turn = { order: 'yxz', y: -fish.yaw & (ANGLE_UNITS - 1), x: fish.tumble, z: fish.tumble }
    return
  }
  fish.velocity = { x: 0, y: 0, z: 0 }
  fish.bank = 0
  fish.drawn = false
  fish.aloft = false
  world.landed({ x: Math.trunc(fish.x), y: Math.trunc(fish.y), z: Math.trunc(fish.z) })
  world.points[fish.point].busy = false
  fish.point = 0
}
