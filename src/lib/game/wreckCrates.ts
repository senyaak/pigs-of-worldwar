// THE DOWNED AIRSHIP'S CRATE ON ITS WAY DOWN — from the wreck to where it
// stops, or to the bottom of the water.
//
// `[exe]` `objects/airship-crate-fall.md` (the disasm repo). The wreck makes it
// with no parachute and no velocity (0x464150, 0x49AFD5..0x49AFE0), its body
// under plain gravity from birth (0x4A8E55 → 0x4AA0EC) and woken onto the
// awake list (0x4A97CE). So it falls straight down from rest, 10 a frame
// squared less a 128th of its speed a frame, with no cap (the integrator
// 0x410DE0, lib/game/freeBody.ts), and its update does nothing to it on the
// way.
//
// Each step ends with the heightfield's box test 0x40E6D0 on its box, unturned
// (lib/game/boxGround.ts): once a corner is at or under the ground, the step
// lifts it until its deepest corner is 1 to 2 under (0x40E875..0x40E8C2), and
// the contact pump hands that contact to the landing slot 0x466200, which
// zeroes its velocity and takes it off the awake list (0x466407, 0x46640E) and
// writes no position (`objects/pickup-height.md`, "A woken pickup lands and
// stops"). So it stops dead where the lift left it, level, at angle 0: on a
// slope on its highest corner's ground, with no sound and no dust. On water —
// the tile's type 4 or 0x0B and `IsInWater` (0x46642F) — it splashes, FT_WATER
// at a pitch of 95 + (`rand()` & 31) off the battle's stream (0x46646E), and
// sinks 48 a frame for 25 frames, raising `[0x537FC0]` on each, and is gone
// (0x4648F2..0x464956).
//
// The physics runs before the object walk in the world step (0x4A8930,
// `effects/child-first-update.md`), and the crate is born in the walk: its
// first step down is the exe frame after the wreck's.
//
// The pickup itself — what it holds, who walks into it — is the scenery's
// (lib/game/scenery.ts, `fallFrom`); this is its body in the air.
//
// Pure, game space (Y-down), stepped in whole exe frames; one to one with the
// exe's units, as a hull's flight is (lib/game/hullFlight.ts).

import { FRAME_SECONDS } from './ballistics'
import { groundBox, underBox } from './boxGround'
import type { GroundUnder } from './boxGround'
import type { Emit } from './events'
import { stepFree } from './freeBody'
import type { Oriented } from './orientedBox'
import type { MapObject } from '../formats/pog'
import type { Point } from './pose'
import type { Rand } from './random'

/** How far a crate in water sinks a frame: 0x30 (0x464925). */
export const CRATE_SINK = 0x30
/** …and for how many frames: `[obj+0xBC]` = 25 (0x4664C6), counted down one a
 * frame, gone at 0 (0x4648FC, 0x46493E). */
export const SINK_FRAMES = 25

/** A made CRATE1's box, the half-extents along x, y and z: the constructor's
 * kind-0 arm pushes 0xC0, 0xC0, 0x100 (0x4643AF..0x4643E2), halved along x, y,
 * z as 96, 96, 128 (`objects/pickup-box.md`). A crate made in the battle keeps
 * it; only a map's is resized to its record. */
export const WRECK_CRATE_HALF: Oriented['half'] = [96, 96, 128]

/** The splash's pitch: 95 and `rand()` & 31 more (0x46646E..0x466482). */
export const SPLASH_PITCH = 95
export const SPLASH_JITTER = 31

/** The box's own axes: turned to the wreck's angle argument, 0, at birth
 * (0x4A95A0 at 0x46444D), and its spin zeroed with its velocity, so never
 * turned (`objects/airship-crate-fall.md` § The landing). */
const LEVEL: Oriented['axes'] = [
  { x: 1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: 0, z: 1 }
]

/** One of them, from the wreck until it is down or sunk. */
export interface WreckCrate {
  /** The pickup's id, its art's (lib/game/scenery.ts). */
  id: MapObject['id']
  /** Its centre, game space. */
  x: number
  y: number
  z: number
  /** Its speed down, units a frame. */
  fall: number
  /** Frames of sinking left, `[obj+0xBC]`: 0 while it falls. */
  sinking: number
}

export interface WreckCrateWorld {
  /** The exe's own whole ground, `Map::SampleHeight`, game space
   * (lib/game/hullSetDown.ts, `setDownGround`): what 0x40E6D0 samples. */
  ground: GroundUnder
  /** Whether (x, z) is water: the tile's type 4 or 0x0B and `IsInWater`
   * (lib/game/terrain.ts, `TerrainQuery.isWater`). */
  isWater(x: number, z: number): boolean
  /** It is down on dry ground, its centre at `at`: takeable
   * (lib/game/scenery.ts, `land`). */
  landed(id: MapObject['id'], at: Point): void
  /** It sank out of sight: gone (lib/game/scenery.ts, `lose`). */
  sank(id: MapObject['id']): void
  /** The battle's stream as the exe's `rand()`, which the splash's pitch draws
   * from (0x4AE3E0 at 0x46646E). */
  rand: Rand
}

export interface WreckCrates {
  /** Let this crate fall, its centre at `at`, from rest. */
  drop(id: MapObject['id'], at: Point): void
  /** Step them all, a whole exe frame at a time. */
  update(delta: number): void
  /** How many are on the awake list: in the air, from the wake (0x4A97CE) to
   * the landing (0x46640E). The waits hold on it (0x415428). */
  falling(): number
  /** Whether one is sinking this frame, raising `[0x537FC0]` (0x4648F2), which
   * mode 13's wait holds on (0x495288). */
  sinking(): boolean
  /** Every one still in the air or in the water, for whoever draws it. */
  live(): readonly WreckCrate[]
}

/** Its box where it is. */
const boxOf = (one: WreckCrate): Oriented => ({
  centre: { x: one.x, y: one.y, z: one.z },
  axes: LEVEL,
  half: WRECK_CRATE_HALF
})

export function createWreckCrates(world: WreckCrateWorld, emit: Emit): WreckCrates {
  const live: WreckCrate[] = []
  /** Real time not yet stepped, against `FRAME_SECONDS`. */
  let carry = 0
  /** The box test's ground: the crate's box is in world units one to one. */
  const ground = underBox(world.ground)

  /** One frame of the pickup's update on a sinking one: down 48, one count
   * less, and gone at 0 (0x4648FC..0x464956). */
  const sink = (one: WreckCrate): boolean => {
    one.sinking -= 1
    one.y += CRATE_SINK
    if (one.sinking > 0) return false
    world.sank(one.id)
    return true
  }

  /**
   * One exe frame of one crate: the physics' step and its box test, then the
   * landing slot when a corner has met the ground, then its update. True when
   * it is done with: down on dry ground, or sunk.
   */
  const frame = (one: WreckCrate): boolean => {
    if (one.sinking > 0) return sink(one)
    const free = stepFree({ x: one.x, y: one.y, z: one.z }, { x: 0, y: one.fall, z: 0 })
    one.y = free.at.y
    one.fall = free.velocity.y
    const down = groundBox(boxOf(one), ground, true)
    if (down === null) return false
    // The step's lift (0x40E875..0x40E8C2), then the landing slot: the velocity
    // zeroed and off the awake list (0x466407, 0x46640E), no position written.
    one.y -= down.lift
    one.fall = 0
    if (world.isWater(one.x, one.z)) {
      // 0x4662BB: the contact point cut to words; 0x46642F..0x4664C6: the
      // sound at its pitch and the splash there, the count of 25, and the
      // update's first sink in this same frame's walk.
      const contact = { x: Math.trunc(down.point.x), y: Math.trunc(down.point.y), z: Math.trunc(down.point.z) }
      const pitch = SPLASH_PITCH + (world.rand() & SPLASH_JITTER)
      one.sinking = SINK_FRAMES
      emit({ kind: 'wreckCrateSplashed', id: one.id, at: contact, pitch })
      return sink(one)
    }
    const at = { x: one.x, y: one.y, z: one.z }
    world.landed(one.id, at)
    emit({ kind: 'wreckCrateLanded', id: one.id, at: { ...at } })
    return true
  }

  return {
    drop(id, at) {
      if (live.length === 0) carry = 0
      live.push({ id, x: at.x, y: at.y, z: at.z, fall: 0, sinking: 0 })
    },
    update(delta) {
      if (live.length === 0) {
        carry = 0
        return
      }
      carry += delta
      while (carry >= FRAME_SECONDS && live.length > 0) {
        carry -= FRAME_SECONDS
        for (let i = live.length - 1; i >= 0; i--) if (frame(live[i])) live.splice(i, 1)
      }
    },
    falling: () => live.filter((one) => one.sinking === 0).length,
    sinking: () => live.some((one) => one.sinking > 0),
    live: () => live
  }
}
