// THE DOWNED AIRSHIP'S CRATE ON ITS WAY DOWN — from the wreck to where it
// stops, or to the bottom of the water.
//
// `[exe]` `objects/airship-crate-fall.md` (the disasm repo). The wreck makes it
// with no parachute and no velocity (0x464150, 0x49AFD5..0x49AFE0), its body
// under plain gravity from birth (0x4A8E55 → 0x4AA0EC) and woken onto the
// awake list (0x4A97CE). So it falls straight down from rest, 10 a frame
// squared less a 128th of its speed a frame, with no cap (the integrator
// 0x410DE0, lib/game/freeBody.ts), and its update does nothing to it on the
// way. At its first touch of the ground the landing slot 0x466200 zeroes its
// velocity and takes it off the awake list (0x466407, 0x46640E): it stops
// dead, with no sound and no dust. On water — the tile's type 4 or 0x0B and
// `IsInWater` (0x46642F) — it splashes and sinks 48 a frame for 25 frames,
// raising `[0x537FC0]` on each, and is gone (0x4648F2..0x464956).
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
import type { Emit } from './events'
import { stepFree } from './freeBody'
import type { MapObject } from '../formats/pog'
import type { Point } from './pose'

/** How far a crate in water sinks a frame: 0x30 (0x464925). */
export const CRATE_SINK = 0x30
/** …and for how many frames: `[obj+0xBC]` = 25 (0x4664C6), counted down one a
 * frame, gone at 0 (0x4648FC, 0x46493E). */
export const SINK_FRAMES = 25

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
  /** Its centre standing on the ground (lib/game/scenery.ts, `restingY`): where
   * it stops. */
  rest: number
  /** Frames of sinking left, `[obj+0xBC]`: 0 while it falls. */
  sinking: number
}

export interface WreckCrateWorld {
  /** Where this crate's centre stands on the ground, or null if it is not a
   * crate of the map's (lib/game/scenery.ts, `restingY`). */
  restingY(id: MapObject['id']): number | null
  /** Whether (x, z) is water: the tile's type 4 or 0x0B and `IsInWater`
   * (lib/game/terrain.ts, `TerrainQuery.isWater`). */
  isWater(x: number, z: number): boolean
  /** It is down on dry ground: takeable (lib/game/scenery.ts, `land`). */
  landed(id: MapObject['id']): void
  /** It sank out of sight: gone (lib/game/scenery.ts, `lose`). */
  sank(id: MapObject['id']): void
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

export function createWreckCrates(world: WreckCrateWorld, emit: Emit): WreckCrates {
  const live: WreckCrate[] = []
  /** Real time not yet stepped, against `FRAME_SECONDS`. */
  let carry = 0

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
   * One exe frame of one crate: the physics' step, then the landing slot when
   * its box's bottom has met the ground, then its update. True when it is done
   * with: down on dry ground, or sunk.
   */
  const frame = (one: WreckCrate): boolean => {
    if (one.sinking > 0) return sink(one)
    const free = stepFree({ x: one.x, y: one.y, z: one.z }, { x: 0, y: one.fall, z: 0 })
    one.y = free.at.y
    one.fall = free.velocity.y
    if (one.y < one.rest) return false
    // Its first contact with the ground: the velocity zeroed and off the awake
    // list (0x466407, 0x46640E).
    one.fall = 0
    const at = { x: one.x, y: one.rest, z: one.z }
    if (world.isWater(one.x, one.z)) {
      // 0x46642F..0x4664C6: the splash at the contact point, the count of 25,
      // and the update's first sink in this same frame's walk.
      one.y = one.rest
      one.sinking = SINK_FRAMES
      emit({ kind: 'wreckCrateSplashed', id: one.id, at })
      return sink(one)
    }
    // It stops where it meets the ground, level, at rest (0x466407).
    one.y = one.rest
    world.landed(one.id)
    emit({ kind: 'wreckCrateLanded', id: one.id, at })
    return true
  }

  return {
    drop(id, at) {
      const rest = world.restingY(id)
      if (rest === null) {
        console.warn(`wreck crate ${id} has no resting place`)
        return
      }
      if (live.length === 0) carry = 0
      live.push({ id, x: at.x, y: at.y, z: at.z, fall: 0, rest, sinking: 0 })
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
