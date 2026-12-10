// THE JETPACK'S SMOKE: the exhaust under a ridden pack, and the puff where a
// rider lets go of it.
//
// Read whole in `effects/jetpack-exhaust.md` (the disasm repo). The pack's
// constructor hangs effect 0x21 on it, 150 below and 100 behind along the
// launch heading (0x4324F7..0x432552), and 0x21's Init builds a second effect,
// 0x22, on the same pack at the same offset (0x488D58). Every frame:
//
// - 0x21 lays SIX grey particles of type 0x17 along the way it came, each
//   thrown 100 a frame downwards plus a 256th of the pack's own velocity
//   (0x48AE44..0x48AF7E);
// - 0x22 lays FOUR dark ones of type 0x18 along the same way, standing still
//   (0x48AD9D..0x48AE3D).
//
// Letting go finishes the first effect parented to the pack, which is 0x21:
// its particles go with it, and 0x22 stays on the pack (0x435DF8..0x435E16).
// The water's douse finishes the first one too (0x437E0B..0x437E29): 0x21 on
// a ridden pack, 0x22 following it down as it sinks; 0x22 on a pack let go
// (`weapons/jetpack-doused.md`; which is which, lib/game/packLook.ts).
// The let-go's own puff is effect 6: five type-8 particles where the pack was
// (0x435C7F, Init 0x4885A7).
//
// Neither effect turns its offset with the pack: the rotate byte `[+0xD0]` is
// the constructor's ninth argument and both pass 0 (0x4878D5, 0x48A428).
//
// Pure, game space (Y-down), stepped in whole exe frames. A vertical length
// out of the exe goes through `fromExeY`, as lib/game/jetpack.ts does with its
// own; the particle types' own numbers are the setters' (`MoteKind`), and the
// particles themselves and their per-frame loop are every effect's
// (lib/game/motes.ts).

import { advanceMotes } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'
import { fromExeY } from './terrain'

/** 0x21's particle, type 0x17 (0x486F2D): grey, shrinking, ten frames. */
export const EXHAUST_SPARK: MoteKind = {
  type: 0x17,
  size: 2,
  growth: -2,
  ageStep: 10,
  jitter: 10,
  gravity: 0,
  colour: [16, 16, 16],
  brightness: 0x10
}

/** 0x22's particle, type 0x18 (0x486F16): (5,5,5), swelling, twenty frames. */
export const EXHAUST_SMOKE: MoteKind = {
  type: 0x18,
  size: 2,
  growth: 4,
  ageStep: 5,
  jitter: 20,
  gravity: 0,
  colour: [5, 5, 5],
  brightness: 0x10
}

/** Effect 6's particle, type 8 (0x486D41): (5,5,5), swelling, rising, twenty
 * frames. Its gravity is the signed byte −5 (`movsx` at 0x48A743). */
export const LET_GO_PUFF: MoteKind = {
  type: 8,
  size: 3,
  growth: 4,
  ageStep: 5,
  jitter: 20,
  gravity: -5,
  colour: [5, 5, 5],
  brightness: 0x10
}

/** How many of each go down a frame: 0x21's loop of six (0x48AF3C), 0x22's of
 * four (0x48ADC1). */
export const SPARKS_A_FRAME = 6
export const SMOKE_A_FRAME = 4
/** Effect 6's particles: the count table's five for id 6 (0x4885A7 hands
 * 0x48A8B0 `[+0x5C]`). */
export const PUFF_COUNT = 5
/** The offset off the pack: 100 behind along the launch heading (0x432510,
 * `0x44E620(map, −100, yaw)`) and 150 below (`push 0xFFFFFF6A`, 0x432547). */
export const EXHAUST_BEHIND = 100
export const EXHAUST_BELOW = fromExeY(150)
/** 0x21's particles go down 100 a frame (0x48AF30, `add ebx, −0x64`) plus the
 * pack's velocity times 1/256 (0x4BD3F4). */
export const SPARK_DROP = fromExeY(100)
export const SPARK_CARRY = 1 / 256

/** Everything of the jetpack's smoke at once. */
export interface PackSmoke {
  /** 0x21's: finished outright when the rider lets go. */
  sparks: Mote[]
  /** 0x22's: stays on the pack. */
  smoke: Mote[]
  /** Effect 6's. */
  puffs: Mote[]
  /** Where the exhaust was last frame, or null before its first. */
  last: Point | null
}

export const beginPackSmoke = (): PackSmoke => ({ sparks: [], smoke: [], puffs: [], last: null })

/** Where the exhaust hangs for a pack at `at` launched on `launch`. Not
 * turned with the pack (the rotate byte is 0). */
export const exhaustAt = (at: Point, launch: number): Point => ({
  x: at.x - Math.sin(launch) * EXHAUST_BEHIND,
  y: at.y + EXHAUST_BELOW,
  z: at.z - Math.cos(launch) * EXHAUST_BEHIND
})

/** The exe's divide, rounded toward zero (`cdq`/`idiv`, `sar` on the
 * rounded-up negative). */
const share = (n: number, by: number): number => Math.trunc(n / by)

/** What a frame of the pack hands the exhaust: where the pack is, which way
 * it was launched and its velocity a frame, and whether 0x21 and 0x22 are
 * still on it. Null once the pack is gone: nothing more goes down, and what
 * is up ages out (0x22 parks, `[+0xA0]` = 3 at 0x48A607). */
export interface PackFrame {
  at: Point
  launch: number
  velocity: Point
  sparking: boolean
  smoking: boolean
}

/**
 * One exe frame: the two arms lay this frame's along the way the exhaust
 * came, and then the particle loop moves and ages everything up, the new ones
 * with the rest — the effect's update calls its arm (0x48A68F) before the
 * particle loop runs (0x48A6AB..0x48A788).
 */
export function advancePackSmoke(smoke: PackSmoke, frame: PackFrame | null, random: Random): void {
  layPackSmoke(smoke, frame)
  smoke.sparks = advanceMotes(smoke.sparks, random)
  smoke.smoke = advanceMotes(smoke.smoke, random)
  smoke.puffs = advanceMotes(smoke.puffs, random)
}

/** The two arms' share of a frame: what goes down, and what a finish takes. */
function layPackSmoke(smoke: PackSmoke, frame: PackFrame | null): void {
  if (frame === null) {
    smoke.last = null
    return
  }
  // The let-go or the douse finished 0x21, and its particles went with it
  // (0x48CC80); a douse after a let-go finishes 0x22 the same way.
  if (!frame.sparking) smoke.sparks = []
  if (!frame.smoking) smoke.smoke = []
  const now = exhaustAt(frame.at, frame.launch)
  const last = smoke.last
  smoke.last = now
  if (last === null) return
  if (frame.sparking) {
    const carried = {
      x: Math.trunc(frame.velocity.x * SPARK_CARRY),
      y: Math.trunc(frame.velocity.y * SPARK_CARRY),
      z: Math.trunc(frame.velocity.z * SPARK_CARRY)
    }
    const step = {
      x: share(now.x - carried.x - last.x, SPARKS_A_FRAME),
      y: share(now.y - carried.y - SPARK_DROP - last.y, SPARKS_A_FRAME),
      z: share(now.z - carried.z - last.z, SPARKS_A_FRAME)
    }
    for (let n = 1; n <= SPARKS_A_FRAME; n++) {
      smoke.sparks.push({
        x: last.x + step.x * n,
        y: last.y + step.y * n,
        z: last.z + step.z * n,
        dx: carried.x,
        dy: carried.y + SPARK_DROP,
        dz: carried.z,
        age: 0,
        kind: EXHAUST_SPARK
      })
    }
  }
  if (!frame.smoking) return
  const step = {
    x: share(now.x - last.x, SMOKE_A_FRAME),
    y: share(now.y - last.y, SMOKE_A_FRAME),
    z: share(now.z - last.z, SMOKE_A_FRAME)
  }
  for (let n = 1; n <= SMOKE_A_FRAME; n++) {
    smoke.smoke.push({
      x: last.x + step.x * n,
      y: last.y + step.y * n,
      z: last.z + step.z * n,
      dx: 0,
      dy: 0,
      dz: 0,
      age: 0,
      kind: EXHAUST_SMOKE
    })
  }
}

/** Effect 6 where the pack was let go: five type-8 particles at the one point,
 * with no velocity of their own. */
export function letGoPuff(smoke: PackSmoke, at: Point): void {
  for (let n = 0; n < PUFF_COUNT; n++) {
    smoke.puffs.push({ x: at.x, y: at.y, z: at.z, dx: 0, dy: 0, dz: 0, age: 0, kind: LET_GO_PUFF })
  }
}

/** Every particle up, for a renderer. */
export const allMotes = (smoke: PackSmoke): Mote[] => [...smoke.sparks, ...smoke.smoke, ...smoke.puffs]
