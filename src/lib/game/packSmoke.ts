// THE JETPACK'S EXHAUST: the grey jet and the dark smoke under its pack, effects
// 0x21 and 0x22.
//
// Read whole in `effects/jetpack-exhaust.md` (the disasm repo). The pack's
// constructor hangs 0x21 on it, 150 below and 100 behind along the launch
// heading (0x4324F7..0x432552), and 0x21's Init builds a second effect, 0x22,
// on the same pack at the same offset (0x488D58), so 0x22 stands right behind
// it in the list and on the pack's chain (lib/game/projectileEffects.ts, which
// says who ends which). Each lays ONE particle where it is born, 0x21 of its
// own type 0x17 (0x488CE6) and 0x22 of the rocket trail's 0x14 (0x488CCC), and
// then every frame:
//
// - 0x21 lays SIX grey particles of type 0x17 along the way it came, each
//   thrown 100 a frame downwards plus a 256th of the pack's own velocity
//   (0x48AE44..0x48AF7E);
// - 0x22 lays FOUR dark ones of type 0x18 along the same way, standing still
//   (0x48AD9D..0x48AE3D).
//
// The setter of both types rolls once a particle, `rand() % 20 - 10` into the
// particle's `[+0x1F]` (0x486F48..0x486F54), which nothing drawn reads; type
// 0x14's is a constant 2 (0x486F07).
//
// Neither effect turns its offset with the pack: the rotate byte `[+0xD0]` is
// the constructor's ninth argument and both pass 0 (0x4878D5, 0x48A428).
//
// Pure, game space (Y-down), stepped in whole exe frames. The particle types'
// own numbers are the setters' (`MoteKind`), and the particles themselves, their
// per-frame loop and their room are every effect's (lib/game/motes.ts,
// lib/game/particleSlots.ts).

import type { Mote, MoteKind } from './motes'
import { layMote, particleArray, particleAt, stepSlots } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import type { Random } from './random'
import { PUFF_14 } from './trail'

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

/** The two, by the exe's own ids. */
export enum ExhaustId {
  Jet = 0x21,
  Smoke = 0x22
}

/** How many of each go down a frame: 0x21's loop of six (0x48AF3C), 0x22's of
 * four (0x48ADC1). */
export const SPARKS_A_FRAME = 6
export const SMOKE_A_FRAME = 4
/** …and how many each has room for: its id's in the count table (0x487D34..0x488088). */
export const SPARK_ROOM = 120
export const SMOKE_ROOM = 90
export const exhaustRoom = (id: ExhaustId): number => (id === ExhaustId.Jet ? SPARK_ROOM : SMOKE_ROOM)
/** The offset off the pack: 100 behind along the launch heading (0x432510,
 * `0x44E620(map, −100, yaw)`) and 150 below (`push 0xFFFFFF6A`, 0x432547). */
export const EXHAUST_BEHIND = 100
export const EXHAUST_BELOW = 150
/** 0x21's particles go down 100 a frame (0x48AF30, `add ebx, −0x64`) plus the
 * pack's velocity times 1/256 (0x4BD3F4). */
export const SPARK_DROP = 100
export const SPARK_CARRY = 1 / 256

/** One of the two: its particles, and where the effect stood last frame. */
export interface Exhaust extends ParticleArray {
  id: ExhaustId
  last: Point
}

/** Where the exhaust hangs for a pack at `at` launched on `launch`. Not
 * turned with the pack (the rotate byte is 0). */
export const exhaustAt = (at: Point, launch: number): Point => ({
  x: at.x - Math.sin(launch) * EXHAUST_BEHIND,
  y: at.y + EXHAUST_BELOW,
  z: at.z - Math.cos(launch) * EXHAUST_BEHIND
})

/** A type 0x17 or 0x18 as its setter leaves it, with the setter's one roll. */
const rolled = (kind: MoteKind, at: Point, speed: Point | undefined, random: Random): Mote => {
  random()
  return particleAt(kind, at, speed)
}

/** The effect is made, standing at `at`: its Init's one particle, and where its first
 * update measures the way it came from. */
export const hangExhaust = (
  id: ExhaustId,
  at: Point,
  random: Random,
  array: ParticleArray = particleArray(exhaustRoom(id))
): Exhaust => {
  layMote(array, () => (id === ExhaustId.Jet ? rolled(EXHAUST_SPARK, at, undefined, random) : particleAt(PUFF_14, at)))
  return Object.assign(array, { id, last: { ...at } })
}

/** `count` particles of `kind` along `way` from where the effect stood, the last of
 * them the whole way on: each step is the way over the count, cut toward zero
 * (`cdq`/`idiv`, and `sar` on the rounded-up negative). */
function layAlong(
  exhaust: Exhaust,
  { way, count, kind, speed }: { way: Point; count: number; kind: MoteKind; speed?: Point },
  random: Random
): void {
  const { last } = exhaust
  const step = { x: Math.trunc(way.x / count), y: Math.trunc(way.y / count), z: Math.trunc(way.z / count) }
  for (let n = 1; n <= count; n++) {
    const at = { x: last.x + step.x * n, y: last.y + step.y * n, z: last.z + step.z * n }
    layMote(exhaust, () => rolled(kind, at, speed, random))
  }
}

/**
 * One exe frame: the arm lays this frame's along the way the effect came, and then the
 * particle loop shakes, moves and ages everything up, the new ones with the rest (the
 * arm at 0x48A68F, the loop at 0x48A6AB..0x48A788). `seat` is where the effect stands
 * now and how the pack moves, a distance a frame, or null once the pack is gone: the
 * effect parks (0x48A607), its arm lays nothing more (0x48A9A4), and what is up ages out.
 */
export function advanceExhaust(exhaust: Exhaust, seat: { at: Point; velocity: Point } | null, random: Random): void {
  if (seat !== null) {
    const { at, velocity } = seat
    const { last } = exhaust
    const way = { x: at.x - last.x, y: at.y - last.y, z: at.z - last.z }
    if (exhaust.id === ExhaustId.Jet) {
      const carried = {
        x: Math.trunc(velocity.x * SPARK_CARRY),
        y: Math.trunc(velocity.y * SPARK_CARRY),
        z: Math.trunc(velocity.z * SPARK_CARRY)
      }
      // The way less what a particle goes in its first frame (0x48AEC1..0x48AF23).
      const speed = { x: carried.x, y: carried.y + SPARK_DROP, z: carried.z }
      const short = { x: way.x - speed.x, y: way.y - speed.y, z: way.z - speed.z }
      layAlong(exhaust, { way: short, count: SPARKS_A_FRAME, kind: EXHAUST_SPARK, speed }, random)
    } else {
      layAlong(exhaust, { way, count: SMOKE_A_FRAME, kind: EXHAUST_SMOKE }, random)
    }
    exhaust.last = { ...at }
  }
  stepSlots(exhaust, random)
}
