// What a projectile does when it meets WATER: whether it skims or is doused.
//
// `Projectile::OnHitLandscape` (0x4377d0) has one water arm for every
// projectile the engine flies, and this is its decision. What a lob then does
// with it — the hop, the sink — is `grenade.ts`; the world's worth of lobs that
// asks is `lobs.ts`. `weapons/fire/water-skip.md`.
//
// Pure, seconds and game space (Y-down), like the rest of lib/game.

import { Approach, approachOf } from './approach'
import { FRAME_SECONDS, fromExeSpeed } from './ballistics'
import type { Lob, Lobbed } from './grenade'
import type { Projectile, Shot } from './projectile'

/** The row of the projectile table at 0x4c2030 a thing flies on — the same
 * column whether a gun fires it (`Projectile.kind`) or a pig throws it
 * (`Lob.kind`); the exe keeps it at `[proj+0x88]`. */
export type ProjectileKind = Projectile['kind'] | Lob['kind']

/** What the arm reads off the thing itself: its velocity, game space and
 * units a second, whether it is a round or a lob. */
export type Moving = Pick<Shot | Lobbed, 'vx' | 'vy' | 'vz'>

/**
 * Once it is in and slow, it is DOUSED — and does not go off.
 *
 * Play half-remembered this and was right: "я точно не помню, но по-моему даже
 * не взрываться". `0x437bfb` is the arm, gated on `0x4A6FA0(x, z)` — the map's
 * water test, tile flag **0x20** plus the art's own texel mask through
 * `[0x538128]`, which is the same pair `lib/game/watermask.ts` already builds.
 * Inside it (weapons/fire/water-douse.md), a contact speed under 150 DOUSES
 * the projectile (0x437c8c, 0x437c90), and so does any speed for kinds
 * 0x0C..0x17 and 0x2C..0x2E and for a projectile in mode 3 or 4 (0x437c9d,
 * 0x437cbc). The douse plays sound 25, FT_WATER, at volume 0x50 and a pitch
 * of 0x5F plus a random 0..31 (0x437cee); makes the splash effect, 0x0E
 * (0x437d26); raises the projectile's QUIET flag (0x437d34); and takes it out
 * of the world (0x437d4b).
 *
 * **`[contact+0x14]` is the TOTAL speed, and it is transcribed.** `0x4377d0` is
 * the projectile's `OnHitLandscape(contact)` — vtable slot **+0x50**, called from
 * the world's contact loop at 0x4a8b41 and only when the other body's owner is
 * the world itself. The contact is made by `0x409C20`, whose third argument lands
 * at `+0x14`; the live creation site (0x407851, in the collision test 0x406bb0)
 * passes `0x418310(&v)` there — the LENGTH of the body's own velocity, all three
 * axes — and beside it, as the fourth argument, the approach CLASS it worked out
 * from the same vector (0x407772): rising, grazing, or plunging steeper than 45°.
 * The water arm tests the two separately: the speed against 150 at 0x437c8c, and
 * the class at 0x437c92, where a PLUNGING contact douses however fast it is
 * (weapons/fire/contact-speed-and-class.md).
 *
 * And `[proj+0x84]` is the first thing the destructor tests — `4328c9 if (al)
 * jmp 0x4357F9` — the branch that spawns **no effects and plays no sound at
 * all**. So a grenade that goes quietly into water makes a splash, sinks, and
 * that is the end of it: no blast, no damage.
 *
 * A FAST one (150 or more a frame) takes 0x437e5d instead — a different sound
 * and effect, and the quiet flag is never set, so it carries on and still goes
 * off on its fuse — unless its kind is one the arm douses whatever the speed
 * (`dousedWhateverTheSpeed` below).
 */
export const WATER_DOUSE_SPEED = fromExeSpeed(0x96)

/**
 * The rows whose `+0x1C` low byte is 3 or 4 — the only two of all 55, read by
 * `weapons/fire/a2-rows.py`: row **34** (3, what 16 GUIDED MISSILE fires) and
 * row **35** (4, what 34 HOMING MISSILE fires). The constructor copies that
 * byte to `[proj+0xA2]` and nothing else writes it (0x431FEE..0x431FF4).
 */
const STEERED_ROWS: readonly ProjectileKind[] = [34, 35]

/**
 * **The kinds that water puts out however fast and flat they come.** Past the
 * speed and the class, the arm makes three more tests before the skip
 * (0x437C9D..0x437CC8, `weapons/fire/water-skip.md` § Which rows skip): a kind
 * of **0x0C..0x17**, a kind of **0x2C, 0x2D or 0x2E**, or a projectile whose
 * `[proj+0xA2]` is **3 or 4** all douse.
 *
 * In skills: the rounds of the guns 6..14 (kinds 12..23), the pillbox's 45
 * HEAVY M-GUN and 46 FLAME THROWER (0x2C, 0x2D), the 15 ROCKET (0x2E), and the
 * two steered missiles, 16 GUIDED and 34 HOMING. The 29 BAZOOKA is kind 10 with
 * a `+0x1C` of 0, outside all three, so it reaches the skip; it meets the water
 * by its box and not by a sphere, though (lib/game/lobs.ts, `contactLanding`).
 */
export const dousedWhateverTheSpeed = (kind: ProjectileKind): boolean =>
  (kind >= 0x0c && kind <= 0x17) ||
  kind === 0x2c ||
  kind === 0x2d ||
  kind === 0x2e ||
  STEERED_ROWS.includes(kind)

/**
 * Whether it skips: fast enough IN ALL, coming in flatter than it is coming
 * down, and of a kind the arm lets skip at all.
 *
 * Two separate tests, as the exe makes them. The SPEED is the whole velocity's
 * length against `WATER_DOUSE_SPEED` (0x437c74..0x437c90, `[contact+0x14]`
 * built at 0x418310); a skim a hair shallower than 45° with 140 in the plane
 * still brings 190 in all, and skips. The CLASS is the contact's own byte
 * (0x407772, read at 0x437c92): a contact whose fall is at least its travel is
 * PLUNGING and douses, whatever its speed. Play saw that second rule before it
 * was read — "щас одна граната под навесом отскочила от воды. я думаю если
 * вертикальная скорость выше горизонтальной — прожектайл тонет." Then the
 * KIND, which the arm asks only once both have let it through.
 */
export const skipsOnWater = (kind: ProjectileKind, shot: Moving): boolean => {
  const speed = Math.hypot(shot.vx, shot.vy, shot.vz)
  const along = Math.hypot(shot.vx, shot.vz)
  return speed >= WATER_DOUSE_SPEED && along > Math.abs(shot.vy) && !dousedWhateverTheSpeed(kind)
}

/** …and if it does not, water douses it: no blast, no damage. */
export const dousedByWater = (kind: ProjectileKind, shot: Moving): boolean => !skipsOnWater(kind, shot)

/**
 * The contact's speed as the arm holds it: `[contact+0x14]`, the length of the
 * whole velocity before the response (0x418310 at 0x407808), in the exe's
 * units a frame, and truncated to a whole number where the arm reads it
 * (`ftol`, 0x437C84 for the gate, 0x437EEA for the kick). The nudge keeps the
 * trip from units a second back to units a frame from losing a whole unit to
 * rounding.
 */
export const contactSpeed = (shot: Moving): number =>
  Math.trunc(Math.hypot(shot.vx, shot.vy, shot.vz) * FRAME_SECONDS + 1e-9)

/** Where the water arm sends a thrown thing. */
export enum WaterArm {
  /** Put out: the douse's sound and splash, and the sink (0x437cce..0x437d4b). */
  Douse,
  /** The skim: its sound, its spray and its kick (0x437e5d..0x437f0b). */
  Skim,
  /** Already RISING: none of the skim, straight on to 0x437F10. */
  Rise
}

/**
 * **The arm, in the exe's order** (0x437c74..0x437f10,
 * `weapons/fire/contact-speed-and-class.md` § And the water arm reads both):
 * under 150 in all douses (0x437c8c); a PLUNGING class douses (0x437c92); the
 * kinds of `dousedWhateverTheSpeed` douse (0x437C9D..0x437CC8); and of what
 * is left, a contact whose class is RISING — its velocity climbing as it
 * touches — jumps straight to 0x437F10 (0x437e68): no sound, no spray, no
 * kick, and not doused either. Only a GRAZING one skims.
 *
 * `skipsOnWater` above is the older gate, which the jetpack and the bullets
 * still ask: it has no rising arm (`docs/todo/water-skip-disagreements.md`).
 */
export const waterArm = (kind: ProjectileKind, shot: Moving): WaterArm => {
  if (Math.hypot(shot.vx, shot.vy, shot.vz) < WATER_DOUSE_SPEED) return WaterArm.Douse
  const approach = approachOf({ x: shot.vx, y: shot.vy, z: shot.vz })
  if (approach === Approach.Plunging || dousedWhateverTheSpeed(kind)) return WaterArm.Douse
  return approach === Approach.Rising ? WaterArm.Rise : WaterArm.Skim
}
