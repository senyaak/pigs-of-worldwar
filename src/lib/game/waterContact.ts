// What a projectile does when it meets WATER: whether it skims or is doused.
//
// `Projectile::OnHitLandscape` (0x4377d0) has one water arm for every
// projectile the engine flies, and this is its decision. What a lob then does
// with it — the hop, the sink — is `grenade.ts`; the world's worth of lobs that
// asks is `lobs.ts`. `weapons/fire/water-skip.md`.
//
// Pure, seconds and game space (Y-down), like the rest of lib/game.

import { fromExeSpeed } from './ballistics'
import type { Lobbed } from './grenade'

/**
 * …and once it is in and slow, it is DOUSED — and does not go off.
 *
 * Play half-remembered this and was right: "я точно не помню, но по-моему даже
 * не взрываться". `0x437bfb` is the arm, gated on `0x4A6FA0(x, z)` — the map's
 * water test, tile flag **0x20** plus the art's own texel mask through
 * `[0x538128]`, which is the same pair `lib/game/watermask.ts` already builds.
 * Inside it:
 *
 * ```
 * 437c8c  cmp ax,96h                  ; [contact+0x14] against 150
 * 437c90  jb  0x437CCE                ; under it -> DOUSE
 * 437c9d  ...or kind 0x0C..0x17, 0x2C..0x2E, or [proj+0xA2] of 3 or 4
 * 437ccе  Sound::Play(0x19, 0x50, 0x5F + (rand & 0x1F))   ; 25 is FT_WATER
 * 437d26  0x487AD0(x, z, 0x0E, ...)   ; the splash effect
 * 437d34  [proj+0x84] = 1             ; the QUIET flag
 * 437d4b  0x4A9E50 ; 0x4A9EE0         ; ...and out of the world
 * ```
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
 * off on its fuse.
 */
export const WATER_DOUSE_SPEED = fromExeSpeed(0x96)

/**
 * Whether it skips: fast enough IN ALL, and coming in flatter than it is coming
 * down.
 *
 * Two separate tests, as the exe makes them. The SPEED is the whole velocity's
 * length against `WATER_DOUSE_SPEED` (0x437c74..0x437c90, `[contact+0x14]`
 * built at 0x418310); a skim a hair shallower than 45° with 140 in the plane
 * still brings 190 in all, and skips. The CLASS is the contact's own byte
 * (0x407772, read at 0x437c92): a contact whose fall is at least its travel is
 * PLUNGING and douses, whatever its speed. Play saw that second rule before it
 * was read — "щас одна граната под навесом отскочила от воды. я думаю если
 * вертикальная скорость выше горизонтальной — прожектайл тонет."
 */
export const skipsOnWater = (shot: Lobbed): boolean => {
  const speed = Math.hypot(shot.vx, shot.vy, shot.vz)
  const along = Math.hypot(shot.vx, shot.vz)
  return speed >= WATER_DOUSE_SPEED && along > Math.abs(shot.vy)
}

/** …and if it does not, water douses it: no blast, no damage. */
export const dousedByWater = (shot: Lobbed): boolean => !skipsOnWater(shot)
