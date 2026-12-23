// THE TRAIL EFFECTS: the smoke a projectile, or a jetpack's pack let go,
// leaves behind it — effects 0x14, 0x15, 0x16 and 0x17. The fifth, 0x1B, the
// flame throwers', lays a line ahead of its flame instead and is
// lib/game/flameTrail.ts.
//
// Each is a parented effect (0x487620) that follows the thing it hangs on.
// Who hangs which, where and when is lib/game/trailMap.ts and
// lib/game/trailHang.ts; this file is what each one lays once it is up.
//
// Read in the disasm repo: `weapons/fire/rocket-trail.md` (0x14, its arm
// 0x48ACFE), `weapons/fire/grenade-trail-and-friction.md` (0x15, its arm
// 0x48B024), `weapons/fire/round-trails.md` (0x16 and 0x17, their arms
// 0x48B0F5 and 0x48AF85), `effects/flag-d1.md` and `effects/jetpack-exhaust.md`
// (the Init arms 0x488CCC, 0x488D87, 0x488DB2, 0x488D6D). The update's arm map
// is indexed from id 2 (`[+0xA4] − 2`, 0x48A9BD; `effects/system.md`).
//
// Two shapes of arm:
//
// - 0x14 and 0x17 lay TWO a frame: one halfway along the way the effect came
//   this frame, `(last + now) / 2`, and one where it is now;
// - 0x15 and 0x16 lay N a frame evenly along that way, `last + k·(now −
//   last)/N` for k = 1..N: six for 0x15, three for 0x16.
//
// Every one's Init lays a single particle of the arm's own type where the
// effect is born. The particles are every effect's (lib/game/motes.ts): the
// effect step calls the arm (0x48A68F) before its particle loop
// (0x48A6AB..0x48A788), so a particle is laid, then jittered, moved and aged
// the same frame. Each id has room for so many (lib/game/particleSlots.ts), and
// what the arm lays past it is refused: 0x17's two a frame meet their six on the
// third update already, 0x15's six and 0x16's three meet theirs on the fifth.
//
// Pure, game space (Y-down), stepped in whole exe frames. Positions are kept
// unrounded: the remake's are not the exe's 16-bit words.

import type { MoteKind } from './motes'
import { layMote, particleArray, particleAt, stepSlots } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import type { Random } from './random'

/** Particle type 0x14, the setter's arm 0x486EEB: grey, swelling, twelve
 * frames drawn, shaken 30 a frame (`effects/jetpack-exhaust.md` § The
 * particle types). */
export const PUFF_14: MoteKind = {
  type: 0x14,
  size: 2,
  growth: 6,
  ageStep: 8,
  jitter: 30,
  gravity: 0,
  colour: [16, 16, 16],
  brightness: 0x10
}

/** Particle type 0x15, the setter's arm 0x486F62: grey, swelling, three
 * frames drawn, shaken 20 a frame (`weapons/fire/round-trails.md`). */
export const PUFF_15: MoteKind = {
  type: 0x15,
  size: 1,
  growth: 2,
  ageStep: 0x1e,
  jitter: 0x14,
  gravity: 0,
  colour: [16, 16, 16],
  brightness: 0x10
}

/** Particle type 0x16, the setter's arm 0x486F8D: grey at half brightness,
 * shrinking, still, five frames (`weapons/fire/grenade-trail-and-friction.md`,
 * `weapons/fire/round-trails.md`). */
export const PUFF_16: MoteKind = {
  type: 0x16,
  size: 1,
  growth: -1,
  ageStep: 0x14,
  jitter: 0,
  gravity: 0,
  colour: [16, 16, 16],
  brightness: 8
}

/** Particle type 0x19: the same setter as 0x16, 0x486F8D — the type table
 * 0x4871D0 sends both there (`weapons/fire/round-trails.md`). */
export const PUFF_19: MoteKind = { ...PUFF_16, type: 0x19 }

/** The effect ids a projectile's trail is one of (the arms of the update's
 * map at 0x436D24 and the constructor's 0x43247B;
 * `weapons/fire/constructor-other-switch.md`). */
export enum TrailId {
  /** The rocket's: the bazooka, the shells, the missiles, the pack let go. */
  Rocket = 0x14,
  /** The grenade's, and the guns' and darts'. */
  Grenade = 0x15,
  /** The shotguns'. */
  Shotgun = 0x16,
  /** The airburst's children's and the tank shells' sub-shells'. */
  Burst = 0x17,
  /** The flame throwers'. */
  Flame = 0x1b
}

/** How an arm lays its particles along the way the effect came this frame. */
export enum Lay {
  /** Two: one at `(last + now) / 2`, one at now. */
  Halfway,
  /** `count` of them, at `last + k·(now − last)/count` for k = 1..count. */
  Along
}

/** The four ids that lay along the way they came. */
export type AlongId = Exclude<TrailId, TrailId.Flame>

/** One trail effect: what its Init lays, what its update arm lays a frame,
 * and how. */
export interface TrailEffect {
  id: AlongId
  /** The arm's particle, which Init lays one of too. */
  puff: MoteKind
  lay: Lay
  /** How many the arm lays a frame. */
  count: number
  /** How many it has room for: its id's in the count table (0x487D34..0x488088). */
  room: number
}

/** Effect 0x14: Init 0x488CCC, update 0x48ACFE, two type-0x14 a frame. */
export const TRAIL_14: TrailEffect = { id: TrailId.Rocket, puff: PUFF_14, lay: Lay.Halfway, count: 2, room: 30 }
/** Effect 0x15: Init 0x488D87, update 0x48B024, six type-0x16 a frame. */
export const TRAIL_15: TrailEffect = { id: TrailId.Grenade, puff: PUFF_16, lay: Lay.Along, count: 6, room: 30 }
/** Effect 0x16: Init 0x488DB2, update 0x48B0F5, three type-0x19 a frame. */
export const TRAIL_16: TrailEffect = { id: TrailId.Shotgun, puff: PUFF_19, lay: Lay.Along, count: 3, room: 15 }
/** Effect 0x17: Init 0x488D6D, update 0x48AF85, two type-0x15 a frame. */
export const TRAIL_17: TrailEffect = { id: TrailId.Burst, puff: PUFF_15, lay: Lay.Halfway, count: 2, room: 6 }

const ALONG: Readonly<Record<AlongId, TrailEffect>> = {
  [TrailId.Rocket]: TRAIL_14,
  [TrailId.Grenade]: TRAIL_15,
  [TrailId.Shotgun]: TRAIL_16,
  [TrailId.Burst]: TRAIL_17
}

/** The trail effect of an id that lays along the way it came. */
export const trailEffect = (id: AlongId): TrailEffect => ALONG[id]

/** One trail: its particles, and where the effect stood last frame — the
 * engine's `[+0xB0..0xB4]`. */
export interface Trail extends ParticleArray {
  effect: TrailEffect
  last: Point
}

/**
 * The effect is made, standing at `at`: Init lays its one particle there, and
 * that is where the first update measures the way it came from.
 */
export const hangTrail = (effect: TrailEffect, at: Point, array: ParticleArray = particleArray(effect.room)): Trail => {
  layMote(array, () => particleAt(effect.puff, at))
  return Object.assign(array, { effect, last: { x: at.x, y: at.y, z: at.z } })
}

/** The arm: where this frame's particles go along the way from `last` to `now`, in
 * the order they are laid. */
const along = (effect: TrailEffect, last: Point, now: Point): Point[] => {
  if (effect.lay === Lay.Halfway) {
    return [{ x: (last.x + now.x) / 2, y: (last.y + now.y) / 2, z: (last.z + now.z) / 2 }, now]
  }
  const n = effect.count
  const points: Point[] = []
  for (let k = 1; k <= n; k++) {
    points.push({
      x: last.x + ((now.x - last.x) * k) / n,
      y: last.y + ((now.y - last.y) * k) / n,
      z: last.z + ((now.z - last.z) * k) / n
    })
  }
  return points
}

/**
 * One exe frame of the effect: the arm lays this frame's along the way it
 * came, then the particle loop shakes and ages everything up. `at` is where
 * the effect stands now, or null once what it hangs on is gone: it parks
 * (0x48A607), the arm lays nothing more (0x48A9A4), and what is up ages out.
 */
export function advanceTrail(trail: Trail, at: Point | null, random: Random): void {
  if (at !== null) {
    const { puff } = trail.effect
    for (const point of along(trail.effect, trail.last, at)) layMote(trail, () => particleAt(puff, point))
    trail.last = { x: at.x, y: at.y, z: at.z }
  }
  stepSlots(trail, random)
}
