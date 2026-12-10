// The smoke behind the two missiles the player flies or sends: the 16 GUIDED
// MISSILE (kind 34) and the 34 HOMING MISSILE (kind 35).
//
// Each lays effect 0x14 hung 200 behind it along its flight (0x4367AD,
// lib/game/trailMap.ts), made on its second counted frame — the guided
// missile's second frame in flight, the homing missile's second frame of
// seeking, its twelve arming frames counting none (lib/game/trailHang.ts).
// The 15 ROCKET's is the same and is laid with the other rounds
// (three/shots.ts). This file only says which missile is which; the pool is
// three/trailArt.ts.
//
// Game space (Y-down), under the battle's converted root.

import type * as THREE from 'three'
import { GUIDED_KIND } from '../../../lib/game/guided'
import { ARMING_FRAMES, HOMING_KIND } from '../../../lib/game/homing'
import type { Point } from '../../../lib/game/pose'
import type { GuidedShot, HomingShot } from '../../../lib/game/snapshot'
import { trailOf } from '../../../lib/game/trailMap'
import { createTrailArt } from './trailArt'
import type { TrailArt } from './trailArt'

/** The guided missile's row arms in no frames (`+0x14` is 0,
 * `weapons/fire/round-trails.md`). */
const GUIDED_ARMING = 0

/** The keys each missile is tweened by (three/battle/drawn.ts). */
const GUIDED_KEY = 'missile'
const HOMING_KEY = 'homing'

export interface MissileTrails {
  /** Lay each missile's smoke, from where it is DRAWN: `where` takes the
   * missile's tween key and its engine position. Once a frame. */
  draw(guided: GuidedShot | null, homing: HomingShot | null, delta: number, where: (key: string, one: Point) => Point): void
  /** How many puffs are up. */
  live(): number
  dispose(): void
}

export function createMissileTrails(root: THREE.Object3D): MissileTrails {
  const trails: TrailArt = createTrailArt(root)
  const guidedHang = trailOf(GUIDED_KIND)
  const homingHang = trailOf(HOMING_KIND)
  return {
    draw(guided, homing, delta, where) {
      if (guided !== null && guidedHang !== null) trails.follow(`${GUIDED_KEY}:${guided.id}`, where(GUIDED_KEY, guided), guidedHang, GUIDED_ARMING)
      if (homing !== null && homingHang !== null) trails.follow(`${HOMING_KEY}:${homing.id}`, where(HOMING_KEY, homing), homingHang, ARMING_FRAMES)
      trails.update(delta)
    },
    live: () => trails.live(),
    dispose: () => trails.dispose()
  }
}
