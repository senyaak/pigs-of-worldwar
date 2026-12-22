// EFFECT 5: the TARGET MARKER that 34 HOMING MISSILE's placing press and the
// air calls 57..59 leave where the target was put.
//
// `[exe]` `effects/marker.md` in the disasm repo. Both presses make effect 5 at
// the target (0x493A4F for 34, 0x494009 for 57..59). Effect 5 itself draws
// nothing: its own five particles are of type 1, which the draw skips, and its
// Init arm 0x488511 makes five children of effect 4 at the same point. What the
// player sees is those five RINGS:
//
// - effect 4's Init arm 0x4883A2 lays forty particles of type 7 on a circle of
//   radius 200 about the point, in the ground's plane, every one launched
//   straight up at one speed, `rand() % 40 + 15`, in one tint, three channels of
//   `rand() % 5 + 2` (0x4883A2..0x4883FC, 0x488418..0x488506);
// - its update arm 0x48AAB9 runs before the particle pass each frame: when
//   particle 0 has fallen below the point it rolls a new speed and a new tint
//   and hands both to every particle — the ring hops again from where it is,
//   nothing resetting its height;
// - type 7 (setter 0x486D1A) has gravity 2, an age step of 1 and no jitter, so
//   every puff dies on its hundredth frame, four seconds, and the effect with
//   it (0x48A783, 0x48A796).
//
// The marker stands where it was put: effect 5 has no parent, and nothing in
// either arm moves it after a target that moves.
//
// Pure, game space (Y-down), stepped in whole exe frames. A ring's particles
// are kept about the marker's own point, so the arm's test — below the point
// or not — is exact; whoever draws them adds the point (three/targetMarkerArt.ts).

import { advanceMotes } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'
import { fromExeY } from './terrain'

/** Effect 5's children: its particle count, five, and the loop over it that
 * makes one effect 4 a particle (0x488539..0x48856A). */
export const MARKER_RINGS = 5

/** Effect 4's particles: the count table's forty (`effects/system.md`). */
export const RING_PUFFS = 40

/** The circle's radius, about the point (0x48843B..0x4884C9). */
export const RING_RADIUS = 200

/** Type 7 (setter 0x486D1A): `ptp1`, size 4, no growth, age step 1, no
 * jitter, gravity 2, brightness 0x10. Its own grey, 0x4210, is written over
 * by the ring's tint at birth (0x4884D6), so each particle carries a copy with
 * its ring's colour. */
export const MARKER_PUFF: MoteKind = {
  type: 7,
  size: 4,
  growth: 0,
  ageStep: 1,
  jitter: 0,
  gravity: 2,
  colour: [16, 16, 16],
  brightness: 0x10
}

/** The launch speed, `rand() % 40 + 15`: 15..54 a frame, up (0x4883A2, and
 * again in the hop, 0x48AACA). */
export const LAUNCH_LEAST = 15
export const LAUNCH_SPREAD = 40

/** Each channel of the tint, `rand() % 5 + 2`: 2..6 of 31 (0x4883BB..0x4883FC,
 * and again in the hop). */
export const TINT_LEAST = 2
export const TINT_SPREAD = 5

/** The ring's angle step, 0x648 over the forty, times five halves, in
 * 4096ths of a turn (0x488418..0x4884F2). */
const ANGLE_STEP = 0x648
/** The trig's doubles: 1/4096 (0x4BD3E0), the exe's 2π (0x4BD3E8), its
 * 2π/8192 (0x4BD3D0) and the scale 4096 (0x4BD3D8). */
const QUARTER = 1 / 4096
// exe: effects/marker.md, 0x4BD3E8 (0x488435): the effects' own double, 6.2831854
// to the bit, and not the angle tables' at 0x4BC710 (`TWO_PI_EXE`, lib/game/targetView.ts).
const TURN = 6.2831854
const HALF_TURN_UNIT = 0.0007669904052734375
const TRIG_SCALE = 4096

/** Where puff `i` of a ring stands off the point, flat: the angle
 * `(i·0x648/40)·5 >> 1`, its cosine and sine at 4096 made whole by truncation,
 * shifted down by four, times 200 over 256 cut toward zero
 * (0x488418..0x4884C9). The x and z are the game's. */
export function ringOffset(i: number): { x: number; z: number } {
  const angle = (Math.trunc((i * ANGLE_STEP) / RING_PUFFS) * 5) >> 1
  const cos = Math.trunc(Math.cos(angle * QUARTER * TURN) * TRIG_SCALE)
  const sin = Math.trunc(Math.sin(2 * angle * HALF_TURN_UNIT) * TRIG_SCALE)
  // A negative zero is the whole number 0.
  const scale = (word: number): number => Math.trunc(((word >> 4) * RING_RADIUS) / 256) || 0
  return { x: scale(cos), z: scale(sin) }
}

/** One ring: its forty particles, about the marker's point. */
export interface MarkerRing {
  motes: Mote[]
}

/** The marker: where it was put, and its five rings. */
export interface TargetMarker {
  at: Point
  rings: MarkerRing[]
}

/** A launch speed, rolled: exe units a frame, up. */
const launch = (random: Random): number => LAUNCH_LEAST + Math.floor(random() * LAUNCH_SPREAD)

/** A tint, rolled: red, green, blue in that order, the word being
 * `r << 10 | g << 5 | b` (`effects/gas-cloud.md`). */
const tint = (random: Random): [number, number, number] => {
  const r = TINT_LEAST + Math.floor(random() * TINT_SPREAD)
  const g = TINT_LEAST + Math.floor(random() * TINT_SPREAD)
  const b = TINT_LEAST + Math.floor(random() * TINT_SPREAD)
  return [r, g, b]
}

/** Effect 4's Init: the speed, the tint, then the forty particles. */
function beginRing(random: Random): MarkerRing {
  // Up-positive in the exe, so the sign turns on the way into game space.
  const dy = -fromExeY(launch(random))
  const kind: MoteKind = { ...MARKER_PUFF, colour: tint(random) }
  const motes: Mote[] = []
  for (let i = 0; i < RING_PUFFS; i++) {
    const off = ringOffset(i)
    motes.push({ x: off.x, y: 0, z: off.z, dx: 0, dy, dz: 0, age: 0, kind })
  }
  return { motes }
}

/** The marker made at `at`: effect 5's five children, each rolled in turn. */
export const placeMarker = (at: Point, random: Random): TargetMarker => {
  const rings: MarkerRing[] = []
  for (let k = 0; k < MARKER_RINGS; k++) rings.push(beginRing(random))
  return { at: { x: at.x, y: at.y, z: at.z }, rings }
}

/**
 * One exe frame of every ring: the hop arm first — particle 0 below the point
 * (larger y, game space) relaunches the whole ring with a new speed and tint
 * (0x48AAB9..0x48AB1C) — then the particle pass, gravity onto the speed, the
 * move, the age, and a particle that reaches 100 gone (0x48A694..0x48A790).
 */
export function advanceMarker(marker: TargetMarker, random: Random): void {
  for (const ring of marker.rings) {
    const first = ring.motes[0]
    if (first !== undefined && first.y > 0) {
      const dy = -fromExeY(launch(random))
      const kind: MoteKind = { ...MARKER_PUFF, colour: tint(random) }
      for (const one of ring.motes) {
        one.dy = dy
        one.kind = kind
      }
    }
    ring.motes = advanceMotes(ring.motes, random)
  }
}

/** Whether it has gone: every ring's particles dead, and each ring finished
 * with them (0x48A796 → 0x48CC80). */
export const markerSpent = (marker: TargetMarker): boolean => marker.rings.every((ring) => ring.motes.length === 0)
