// A HULL ON WATER — the kinds that sink, and the point a frame water costs them.
//
// `[exe]` `objects/vehicles.md` § Water, in the disasm repo: 0x49C430, run at the
// end of every frame of the drive wrapper 0x49D4C0 (its one caller, 0x49DF16), so
// on every frame of every ground hull, moving or parked, whoever's turn it is.
// It asks the tile under the hull's centre for type 4 or 0xB (masked 0x1F,
// 0x49C4B4..0x49C4C8) and `IsInWater` (0x49C50A, 0x4A6FA0: the water bit and the
// texture's palette) — `TerrainQuery.isWater`'s three questions — and then:
//
// - kinds 0 AMLAUNCH, 1 AM_TANK and 2 BOAT are SPARED (`cmp eax, 2 ; jle`,
//   0x49C528..0x49C52D);
// - kinds 3 TANK and 4 CARRY take `TakeDamage(0x80, 1)` through slot +0x34
//   (0x49C531..0x49C543): one point, the 1 silencing the floating number
//   (0x49A21A). From the 150 points of the stat table (0x4D94A0) the 150th frame
//   leaves nothing and makes the wreck (0x49A2D8..0x49A2E4), in the same update
//   (`objects/vehicle-wreck.md` § The wreck), which is lib/game/hullWreck.ts.
//
// Each such call also raises `[0x537FC0]` (0x49A2B7), the first quiet condition
// of the wait after a blow (`turns/aftermath.md`, 0x495288): no turn is handed on
// in a frame a hull lost a point to water (`holding`).
//
// Where a TANK meets such water is `objects/hull-water-reach.md`: never on the
// campaign's maps, but on a generated level's pools.
//
// Before the tile it asks the hull's GROUND CONTACT, `[veh+0x105]` (0x49C4B7,
// `objects/vehicle-water.md`): 1 when the hull's last contact gather found a
// corner of its box on the ground (lib/game/hullGround.ts) and touched no
// other body, 0 when it touched a pig, a crate, another hull or any of the
// map's solid things, or met no ground
// (`objects/hull-wake.md` § `[veh+0x105]` when it goes back to sleep). A parked
// hull gathers nothing and keeps its last value. The remake keeps it as
// `Building.onGround` (lib/game/indoors.ts), written by the drive's and the
// settle's gathers (lib/game/battle/hull.ts, lean.ts).
//
// A hull in the air never reaches the sink at all: its update takes the
// airborne arm, not the drive wrapper (0x49A86D, `objects/hull-wake.md`
// § What follows).
//
// Pure, seconds, game space — like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'
import { isGroundHull, takeDamage } from './hullDamage'
import type { Hulls } from './hullDamage'
import type { Building } from './indoors'
import type { TerrainQuery } from './terrain'

/** What a frame on water costs a hull that sinks, in 128ths: one point. `[exe]`
 * 0x49C53A — `TakeDamage(0x80, 1)`. */
export const WATER_DAMAGE = 0x80

/**
 * **Whether this kind sinks**: a ground hull that is not one of the first three.
 * `[exe]` 0x49C528..0x49C52D — kinds 0..2, AMLAUNCH, AM_TANK and BOAT, return
 * untouched; TANK and CARRY (3, 4) are hurt. The compare is the only place the
 * kinds are told apart: the stat table has no flag for it.
 */
export const sinksInWater = (kind: Building['kind']): boolean => isGroundHull(kind) && kind > 2

/** What the sink needs of the battle. */
export interface HullWaterWorld {
  /** Every ground hull's health, where it now stands (lib/game/hullDamage.ts). */
  hulls: Pick<Hulls, 'standing'>
  /** Every mount still on the map, its ground contact among it
   * (lib/game/indoors.ts, `Indoors.all`). */
  mounts: () => readonly Pick<Building, 'id' | 'onGround' | 'flight'>[]
  /** Whether a point is water a hull sinks in: type 4 or 0xB under the water
   * bit, with `IsInWater` agreeing (lib/game/terrain.ts). */
  query: Pick<TerrainQuery, 'isWater'>
}

export interface HullWater {
  /** Run the sink once for every whole exe frame `delta` completes. */
  update(delta: number): void
  /** `[0x537FC0]` raised by the last frame: a hull lost a point to water in
   * it, and the wait after a blow does not hand the turn on. */
  holding(): boolean
}

export function createHullWater(world: HullWaterWorld): HullWater {
  let carry = 0
  let held = false
  /** One exe frame of 0x49C430, for every ground hull on the map. */
  const frame = (): void => {
    held = false
    const mounts = world.mounts()
    for (const one of world.hulls.standing()) {
      // Off the ground at its last gather, or touching another body there:
      // nothing (0x49C4B7). `standing` lists only hulls among the mounts.
      // …and in the air it never gets here: the routine's one caller is the drive
      // wrapper, run only with the body asleep (0x49A86D, 0x49DF16).
      if (!mounts.some((mount) => mount.id === one.hull.id && mount.onGround && mount.flight === null)) continue
      if (!sinksInWater(one.hull.kind)) continue
      if (!world.query.isWater(one.at.x, one.at.z)) continue
      // A wreck takes nothing and raises nothing (0x49A1F8 returns before
      // 0x49A2B7); its own update takes it off the map this frame.
      if (one.hull.wrecked) continue
      takeDamage(one.hull, WATER_DAMAGE, true)
      held = true
    }
  }
  return {
    update(delta) {
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        frame()
      }
    },
    holding: () => held
  }
}
