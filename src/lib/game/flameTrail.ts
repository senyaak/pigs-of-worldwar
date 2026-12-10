// THE FLAME THROWERS' TRAIL: effect 0x1B, which the update's once-only map
// hangs on kinds 23 and 45 — the flames of 14 FLAME THROWER and the PILLBOX's
// 46 FLAME THROWER (lib/game/trailMap.ts; who makes it when is
// lib/game/trailHang.ts).
//
// Read in `weapons/fire/flame-trail.md` (the disasm repo): Init 0x488E77,
// the update's arm 0x48B19D, the particle types 0x1A (0x486FA2) and 0x1B
// (0x486FB5). It is not the shape of the other four (lib/game/trail.ts):
//
// - **A line, not the way it came.** Init and every update lay five type-0x1A
//   puffs from where the flame is now forward along a direction fixed when
//   the effect is made: the flame's pitch and yaw at birth, a vector of
//   length 128 (0x487780..0x48789A), the k-th at `trunc(k·D / 5)` past the
//   flame, k = 0..4 (0x488E97, 0x48B1AC..0x48B23C). They do not move.
// - **A cap of sixty.** The count table gives id 0x1B sixty particles
//   (0x487DE3). The update skips its five when sixty are up as it starts
//   (0x48B19D), and every spawn is refused by itself once the count reaches
//   sixty (0x48A91C..0x48A923).
// - **Drops, one update in three.** `rand() % 3` zero (0x48B24B) lays TWO
//   type-0x1B particles at the position of slot `rand() % count` of the
//   effect's particle array (0x48B25B, 0x48B2DD) — live, or dead where it
//   died — moving at the flame's own velocity divided by 512, truncated
//   (0x48B29D). A spawn takes the first dead slot from the start (0x48A890),
//   so the slots are kept here as the exe keeps them, dead ones included.
//
// The arm runs before the particle pass (0x48A68F, 0x48A6AB): a particle is
// laid, then shaken, moved and aged the same frame (lib/game/motes.ts). The
// setter's `[+0x1F]` byte of a type-0x1A puff (`rand() % 10 − 5`, 0x487005)
// is not kept: the draw does not read it (`effects/fire-rain-flame.md`).
//
// Pure, game space (Y-down), stepped in whole exe frames. A vertical length
// out of the exe goes through `fromExeY`.

import { moteSpent, stepMote } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'
import { fromExeY, toExeY } from './terrain'
import { TrailId } from './trail'

/** Particle type 0x1A, the setter's arm 0x486FA2: a grey point that swells
 * (growth 3) and fades over eleven frames (age step 9), shaken 10 a frame,
 * brightness 0x16 (`weapons/fire/flame-trail.md` § The two particle types). */
export const PUFF_1A: MoteKind = {
  type: 0x1a,
  size: 0,
  growth: 3,
  ageStep: 9,
  jitter: 10,
  gravity: 0,
  colour: [16, 16, 16],
  brightness: 0x16
}

/** Particle type 0x1B, the setter's arm 0x486FB5: a brighter drop that
 * shrinks (size 1, growth −1) and falls (gravity 5) over nine frames (age
 * step 10), shaken 10 a frame, brightness 0x20. */
export const DROP_1B: MoteKind = {
  type: 0x1b,
  size: 1,
  growth: -1,
  ageStep: 10,
  jitter: 10,
  gravity: 5,
  colour: [16, 16, 16],
  brightness: 0x20
}

/** Effect 0x1B's numbers (`weapons/fire/flame-trail.md`). */
export interface FlameEffect {
  id: TrailId.Flame
  /** What the line is laid of. */
  puff: MoteKind
  /** What a drop is. */
  drop: MoteKind
  /** Puffs a line, and what the direction is divided by along it (0x488E77,
   * 0x48B1AA). */
  line: number
  /** The direction's length (0x487780..0x48789A). */
  reach: number
  /** The most it holds (0x487DE3). */
  cap: number
  /** One update in `dropOdds` lays drops (0x48B24B). */
  dropOdds: number
  /** How many a time (0x48B2EC's first argument). */
  drops: number
  /** What the flame's velocity is divided by for theirs (0x4BD3F8, 1/512). */
  dropSlowing: number
}

export const TRAIL_1B: FlameEffect = {
  id: TrailId.Flame,
  puff: PUFF_1A,
  drop: DROP_1B,
  line: 5,
  reach: 128,
  cap: 60,
  dropOdds: 3,
  drops: 2,
  dropSlowing: 512
}

/** A direction in the exe's own axes (up-positive y, heights doubled): the
 * words `[+0xB8..+0xBC]`. */
type ExeVector = Point

/** One flame's trail. */
export interface FlameTrail {
  effect: FlameEffect
  /** The direction it lays its lines along, fixed when it is made. */
  direction: ExeVector
  /** The particle array: every slot ever used, dead ones (age 100 or more)
   * standing where they died. */
  slots: Mote[]
}

/**
 * The direction a flame flying at `velocity` (game space) lays its lines
 * along: `(cos y·cos p, sin p, sin y·cos p)` × 128 off the flame's pitch and
 * yaw at birth (0x487780..0x48789A), which is the way the flame is sent
 * (0x4A9100; `weapons/fire/flame-trail.md` § The maker). Each word truncated.
 */
export const flameDirection = (velocity: Point): ExeVector => {
  const x = velocity.x
  const y = 0 - toExeY(velocity.y)
  const z = velocity.z
  const length = Math.hypot(x, y, z)
  if (length === 0) throw new Error('a flame trail needs a flame that flies')
  const reach = TRAIL_1B.reach
  return { x: Math.trunc((x * reach) / length), y: Math.trunc((y * reach) / length), z: Math.trunc((z * reach) / length) }
}

const mote = (kind: MoteKind, at: Point, speed: Point): Mote => ({
  x: at.x,
  y: at.y,
  z: at.z,
  dx: speed.x,
  dy: speed.y,
  dz: speed.z,
  age: 0,
  kind
})

const STILL: Point = { x: 0, y: 0, z: 0 }

/** How many are up: the effect's count `[+0x54]`. */
export const flameCount = (trail: FlameTrail): number => trail.slots.reduce((n, one) => (moteSpent(one) ? n : n + 1), 0)

/** One particle into the first dead slot, or a new one past the last — unless
 * sixty are up (0x48A890, 0x48A91C..0x48A923). */
const spawn = (trail: FlameTrail, one: Mote): void => {
  if (flameCount(trail) >= trail.effect.cap) return
  const free = trail.slots.findIndex(moteSpent)
  if (free < 0) trail.slots.push(one)
  else trail.slots[free] = one
}

/** The k-th puff of a line from `at`: `at + trunc(k·D / 5)` per axis, the
 * division toward zero (0x488E97, 0x48B1AC). */
const linePoint = (trail: FlameTrail, at: Point, k: number): Point => {
  const n = trail.effect.line
  const d = trail.direction
  return {
    x: at.x + Math.trunc((k * d.x) / n),
    y: at.y - fromExeY(Math.trunc((k * d.y) / n)),
    z: at.z + Math.trunc((k * d.z) / n)
  }
}

/** One line of five, k = 0..4, each spawn refused by itself at the cap. */
const layLine = (trail: FlameTrail, at: Point): void => {
  for (let k = 0; k < trail.effect.line; k++) spawn(trail, mote(trail.effect.puff, linePoint(trail, at, k), STILL))
}

/** A drop's velocity: the flame's, a distance a frame in game space, divided
 * by 512 and truncated in the exe's axes (0x48B29D, `ftol`). */
const dropSpeed = (velocity: Point): Point => {
  const s = TRAIL_1B.dropSlowing
  return {
    x: Math.trunc(velocity.x / s),
    y: 0 - fromExeY(Math.trunc((0 - toExeY(velocity.y)) / s)),
    z: Math.trunc(velocity.z / s)
  }
}

/** The effect is made on a flame at `at` flying along `direction`: Init lays
 * its line of five there (0x488E77). */
export const hangFlameTrail = (at: Point, direction: ExeVector): FlameTrail => {
  const trail: FlameTrail = { effect: TRAIL_1B, direction: { ...direction }, slots: [] }
  layLine(trail, at)
  return trail
}

/**
 * One exe frame of the effect. `at` is where the flame is now and `velocity`
 * its own, a distance a frame — or both null once it is gone: the effect
 * parks (0x48A607), the arm lays nothing more (0x48A9A4), and what is up ages
 * out.
 */
export function advanceFlameTrail(trail: FlameTrail, at: Point | null, velocity: Point | null, random: Random): void {
  const effect = trail.effect
  // Effect::Update finishes an effect with nothing up before its arm (0x48A5B0).
  if (flameCount(trail) === 0) return
  if (at !== null && velocity !== null) {
    // Part 1: the line, unless the cap is reached as the arm starts (0x48B19D).
    if (flameCount(trail) < effect.cap) layLine(trail, at)
    // Part 2: one update in three, two drops on a slot picked among the
    // first `count` (0x48B24B, 0x48B25B).
    if (Math.floor(random() * effect.dropOdds) === 0) {
      const from = trail.slots[Math.floor(random() * flameCount(trail))]
      const speed = dropSpeed(velocity)
      for (let n = 0; n < effect.drops; n++) spawn(trail, mote(effect.drop, from, speed))
    }
  }
  // The particle pass (0x48A6AB): the live ones only; a dead one stays where
  // it died.
  for (const one of trail.slots) if (!moteSpent(one)) stepMote(one, random)
}

/** What is up, to be drawn. */
export const flamePuffs = (trail: FlameTrail): Mote[] => trail.slots.filter((one) => !moteSpent(one))

/** Whether anything of it is left to draw. */
export const flameTrailSpent = (trail: FlameTrail): boolean => flameCount(trail) === 0
