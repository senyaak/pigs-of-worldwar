// A planted charge's BURNING FUSE — effect 0x1D, `effects/fuse.md`.
//
// `[exe]` A projectile of kind 52 or 53 hangs the effect on itself in its
// constructor (0x432414), 0x3C up. Its Init gives it ten of the cloud's own
// records (0x489260, 0x4892C8) and its update arm (0x48B85C) takes one of them a
// frame back to the top of the charge and throws it up again, in the cloud's
// narrow cone at a quarter of the speed. The ten share one age, pinned every
// frame, so they never time out: a small standing flame, for as long as the
// charge stands.
//
// It is NOT the dark smoke of 0x48AD9D, which this used to be built from: that
// arm is effect 0x22's (`effects/fuse.md`).
//
// Records are the cloud's (`cloud.ts`): the same aim, the same step, the same size
// and colour laws. Only the renewal is this effect's.
//
// Where it stands is this file's too (`fuseSeat`): 0x3C straight up off the
// charge, the exe's own offset. A record keeps its own place from there on: one
// thrown up while the charge falls is left above it.
//
// Its end is not the records'. The effect has one particle besides them, never
// drawn, whose age the arm pins at 90 with theirs (0x48B920); the pass adds that
// particle's own step of 1 (type 1, the setter's arm 0x486C2F). So once nothing pins
// the two the records are past the draw's gate on the second frame, and the effect,
// which ends with its particle (0x48A796), holds its place in the list nine frames.
//
// Pure, game space (Y-down), exe units a frame.

import { CLOUD_STEP, advanceCloud, aimBlob, cloudSpent } from './cloud'
import type { Blob, CloudRecords } from './cloud'
import { EMBER } from './motes'
import { layMote, particleArray, particleAt, stepSlots } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import type { Random } from './random'

/** One channel triple, five bits each, as everywhere in the effect system. */
export type FlameColour = [number, number, number]

export interface FuseRow {
  /** The effect id, so the row it came from is on the record. */
  id: number
  /** How many records it has, `[+0x6E]`. One is renewed a frame. */
  records: number
  /** How fast a renewed record leaves sideways: 0x489890's second argument. */
  out: number
  /** …and along the cone's axis: its third. */
  up: number
  /** What every velocity is divided by once it is aimed. */
  slowed: number
  /** The record's gravity byte. */
  gravity: number
  /** What scales the sprite, `[+0x7E]`. */
  size: number
  /** The age the arm pins the whole array at, every frame, and the particle. */
  heldAt: number
  /** A record's red: the same for every one. */
  red: number
  /** How many greens one can draw: 0 up to one short of this, once, at Init. */
  greens: number
  /** A record's blue. */
  blue: number
}

/** Every number is the exe's, `effects/fuse.md`. */
export const FUSE_TRAIL: FuseRow = {
  id: 0x1d,
  records: 10,
  out: 1,
  up: 2,
  slowed: 4,
  gravity: 2,
  size: 4,
  heldAt: 0x5a,
  red: 15,
  greens: 15,
  blue: 0
}

/** How far above the charge the exe hangs the effect: the y of the offset
 * 0x487620 is handed at 0x432447 (`effects/fuse.md`, § The spawn). World units,
 * drawn 1:1 like every effect's (docs/facts/space-and-scale.md). */
export const FUSE_LIFT = 0x3c

/**
 * **Where a charge's flame stands**: `FUSE_LIFT` straight up off the charge's own
 * position, where every renewed record starts (`effects/fuse.md`, 0x48B892 re-seats
 * a record on the effect's position, and 0x48A3D0 puts that position at the
 * parent's plus the offset every frame the parent is found, `effects/system.md`).
 *
 * `centre` is the charge's position, its BODY's: the centre of its box, over the
 * underside a laid charge is kept at (lib/game/shellShove.ts, `bodyCentre`).
 * Straight up whatever way the charge faces: the constructor asks for the offset to
 * be turned by the charge's matrix (0x487620's ninth argument, 1,
 * `effects/system.md`), and that matrix is a yaw alone in the air and none once the
 * charge has come down (lib/game/projectilePose.ts, 0x432371, 0x437FBD), so a
 * vertical offset stays vertical. Y-down: up is a smaller y.
 */
export const fuseSeat = (centre: Point): Point => ({ x: centre.x, y: centre.y - FUSE_LIFT, z: centre.z })

/** One fuse alight: the cloud's records, each with a colour of its own, and the effect's
 * one particle, which is never drawn. */
export interface Fuse extends CloudRecords, ParticleArray {
  /** Index-aligned with `blobs`. Rolled once, and a renewal leaves it alone. */
  colours: FlameColour[]
  /** The effect's tick counter, `[+0x9C]`, wrapped: which record is renewed. */
  frame: number
}

/**
 * Light one on `seat`. All ten start there with no velocity (Init passes 0x489740 an
 * up and an out of nothing) and only gravity moves them until each one's turn
 * comes round. Each takes five rolls: the three of an aim that comes to nothing
 * (0x489890), one thrown away and its green (0x489839..0x489855). `place` asks the memory
 * for the records, after the particle is laid; with no place for them there are none, and
 * nothing is rolled (0x48929E).
 */
export function beginFuse(
  seat: Point,
  random: Random,
  array: ParticleArray = particleArray(1),
  place: (records: number) => boolean = () => true
): Fuse {
  const { records, gravity, size, red, greens, blue } = FUSE_TRAIL
  const blobs: Blob[] = []
  const colours: FlameColour[] = []
  layMote(array, () => particleAt(EMBER, seat))
  const count = place(records) ? records : 0
  for (let n = 0; n < count; n++) {
    aimBlob(FUSE_TRAIL, random)
    random()
    blobs.push({ x: seat.x, y: seat.y, z: seat.z, dx: 0, dy: 0, dz: 0 })
    colours.push([red, Math.floor(random() * greens), blue])
  }
  // The trail's step is Init's 5 (0x4892aa), the same as a stage's cloud.
  return Object.assign(array, { age: 0, step: CLOUD_STEP, gravity, size, blobs, colours, frame: 0 })
}

/**
 * One frame, in the engine's order: the cloud's step over all ten, then the arm
 * (`effects/fuse.md`, § The frame: 0x48A63B comes ahead of the arm's call at
 * 0x48A68F), then the particle's. So a renewed record is drawn on the seat the frame
 * it is renewed and the age drawn is the pinned one.
 *
 * `seat` null is the charge gone: nothing renews and nothing pins the ages
 * (`effects/fuse.md`, § The frame: 0x48A607 parks the effect and the arm is gated on
 * that), so they run on.
 */
export function advanceFuse(fuse: Fuse, seat: Point | null, random: Random): void {
  if (!cloudSpent(fuse)) advanceCloud(fuse)
  // With no records the arm writes through a null pointer in the exe (0x48B880) and the
  // game is gone; here the fuse just does not burn (docs/facts/exe-fixes.md).
  if (seat !== null && fuse.blobs.length > 0) {
    // The counter ticks ahead of the arm (`effects/fuse.md`, 0x48A5D6), so the first
    // renewal is record 1.
    fuse.frame = (fuse.frame + 1) % fuse.blobs.length
    const aim = aimBlob(FUSE_TRAIL, random)
    const quarter = (speed: number): number => Math.trunc(speed / FUSE_TRAIL.slowed)
    const record = fuse.blobs[fuse.frame]
    record.x = seat.x
    record.y = seat.y
    record.z = seat.z
    record.dx = quarter(aim.dx)
    record.dy = quarter(aim.dy)
    record.dz = quarter(aim.dz)
    fuse.age = FUSE_TRAIL.heldAt
    // Written to the first particle whatever it is (0x48B920).
    fuse.slots[0].age = FUSE_TRAIL.heldAt
  }
  stepSlots(fuse, random)
}

/** Whether its records are past the draw's gate (0x489FB5): nothing of it is seen. */
export const fuseOut = (fuse: Fuse): boolean => cloudSpent(fuse)
