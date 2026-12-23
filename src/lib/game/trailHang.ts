// A TRAIL ON ITS CARRIER: when the trail effect is made on a projectile, and
// where it stands each frame after (lib/game/trailMap.ts says which effect a
// kind carries; lib/game/trail.ts what the effect lays;
// lib/game/projectileEffects.ts makes it and moves it).
//
// Read in `weapons/fire/rocket-trail.md` and
// `weapons/fire/constructor-other-switch.md` (the disasm repo):
//
// - **When.** A trail the constructor, a destructor or the let-go hangs is
//   made with its carrier. One the update's map gives is made on the frame
//   the carrier's age `[proj+0xA4]` reaches 2 (0x43673E..0x43674F); the age is
//   counted only in states 2, 4 and 5 (0x43672D..0x436738), so a carrier that
//   arms in state 0 starts counting when it leaves it
//   (`weapons/fire/past-its-life.md`): the frame after its row's `+0x14`
//   arming frames.
// - **Where.** At the carrier, or — the missiles' 0x4367AD — `behind` units
//   back along the line it moved over its last frame: the offset (0, −200, 0)
//   is turned by the carrier's matrix (0x48A428..0x48A488), whose +y is that
//   frame's movement over its length (0x436163..0x436297), so it swings round
//   behind the missile as its path turns. A frame it does not move leaves the
//   matrix as it was.
// - **The first position stands on a stale byte, a defect of the exe.**
//   0x487620 takes the effect's first position (0x48A3D0 at 0x487756) before
//   0x4878DB writes the rotate byte `[+0xD0]`, and nothing in between clears
//   it, so the offset is turned by whatever the pool slot's last effect left
//   there. A slot no effect has used holds 0 (`effects/pool.md`): the offset
//   is taken unturned, 200 straight BELOW the missile, and that is where
//   Init's particle goes and what the first update measures its halfway
//   particle from. The remake's slots (lib/game/effectPool.ts) keep nothing of
//   their last effect yet, so every trail is born in a fresh one
//   (docs/facts/exe-fixes.md). The reused slot's case — the first puff turned
//   behind the missile when the slot's last effect left a byte of 1 — waits on
//   what a slot hands on, https://github.com/senyaak/pigs-of-worldwar/issues/807.
//
// Pure, game space (Y-down), stepped in whole exe frames.

import type { Point } from './pose'

/** The age the update's dispatch makes its trail at (0x43674D). */
export const TRAIL_BIRTH_AGE = 2

/** A unit vector in the exe's own axes: up-positive y. */
export type ExeDirection = Point

/** The way a game-space move points, as a unit vector in the exe's axes, or
 * null for no move at all. */
export const exeDirection = (from: Point, to: Point): ExeDirection | null => {
  const x = to.x - from.x
  const y = -(to.y - from.y)
  const z = to.z - from.z
  const length = Math.hypot(x, y, z)
  if (length === 0) return null
  return { x: x / length, y: y / length, z: z / length }
}

/**
 * Where the effect stands for a carrier at `at`: the exe's offset (0,
 * −behind, 0), turned by the matrix whose +y is `heading` — so `behind`
 * back along it — or taken as it is, straight below, when `heading` is null.
 */
export const hangPoint = (at: Point, behind: number, heading: ExeDirection | null): Point => {
  if (behind === 0) return { x: at.x, y: at.y, z: at.z }
  // (0, −behind, 0) in the exe's axes, unturned or turned.
  const offset = heading === null ? { x: 0, y: -behind, z: 0 } : { x: -behind * heading.x, y: -behind * heading.y, z: -behind * heading.z }
  // Up-positive in the exe, so the sign turns on the way into game space.
  return { x: at.x + offset.x, y: at.y - offset.y, z: at.z + offset.z }
}
