// THE ROCKET'S TRAIL: effect 0x14, the grey smoke behind a bazooka shell, a
// mortar shell and a jetpack's pack once let go.
//
// Read in `weapons/fire/rocket-trail.md` (corrected for
// senyaak/pigs-disasm#243) and `weapons/fire/constructor-other-switch.md` (the
// disasm repo). The projectile update's once-only dispatch hangs a parented
// effect 0x14 on kinds 5..10 — the bazooka's 10 among them — and on 42, 48,
// 49 and 51, at offset zero (0x436766 → 0x43676D, the map at 0x436D68); the
// jetpack's let-go hangs the same 0x14 on the pack (0x435E1B,
// `weapons/jetpack-doused.md`).
//
// Its update arm is 0x48ACFE (`[0x48BF90 + 0x12]` = 9): TWO particles of type
// 0x14 a frame, one halfway along the way the effect came this frame
// (`(last + now) / 2`, 0x48AD19..0x48AD72) and one where it is now
// (0x48AD93). The six-a-frame arm 0x48B024 this used to be read off is id
// 0x15's. Type 0x14 is the setter's arm 0x486EEB: grey 0x4210, size 2, growth
// 6, age step 8, jitter 30, no gravity (`effects/jetpack-exhaust.md` § The
// particle types). The particles are every effect's (lib/game/motes.ts): the
// effect step calls the arm (0x48A68F) before its particle loop runs
// (0x48A6AB..0x48A788), so a puff is laid, then jittered and aged the same
// frame.
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { advanceMotes } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'

/** The effect's id (0x43676D, 0x435E1B). */
export const ROCKET_TRAIL_ID = 0x14

/**
 * The contact rounds that lay NO trail. The remake hangs this one behind every
 * contact round (three/grenades.ts) but these, whose slot in the update's map
 * at 0x436D68 is 16, the exit: kind 4, the BIG_GUN's 41 GAS SHELL
 * (`weapons/artillery.md` § The six shells; `[0x436D68 + 4]` = 0x10). The rest
 * of that map — kind 2 none, kind 11 effect 0x17 — is #615's.
 */
export const TRAILLESS_KINDS: ReadonlySet<number> = new Set([4])

/**
 * …and the lobs that are NOT contact rounds and lay it all the same: kind 38,
 * the MINE SHELL's five children. The update's map gives the kind none
 * (`[0x436D68 + 0x26]` = 0x10), but the shell's destructor hangs a 0x14 on
 * each child it makes, the four of the ring and the upright alike (0x434A99,
 * 0x434BBD; `weapons/cluster.md` § 40 ARTILLERY CLUSTER).
 */
export const HUNG_TRAIL_KINDS: ReadonlySet<number> = new Set([38])

/** Type 0x14 (0x486EEB): grey, swelling, twelve frames drawn, shaken 30
 * a frame. */
export const ROCKET_PUFF: MoteKind = {
  type: 0x14,
  size: 2,
  growth: 6,
  ageStep: 8,
  jitter: 30,
  gravity: 0,
  colour: [16, 16, 16],
  brightness: 0x10
}

/** Two a frame (0x48AD19..0x48AD93). */
export const ROCKET_PUFFS_A_FRAME = 2

/** One trail: its puffs, and where the effect was last frame — the engine's
 * `[+0xB0..0xB4]` — or null on the frame it was hung, with no way come yet. */
export interface RocketTrail {
  motes: Mote[]
  last: Point | null
}

export const beginRocketTrail = (): RocketTrail => ({ motes: [], last: null })

const puff = (at: Point): Mote => ({ x: at.x, y: at.y, z: at.z, dx: 0, dy: 0, dz: 0, age: 0, kind: ROCKET_PUFF })

/**
 * One exe frame: the arm lays this frame's two along the way it came, then the
 * particle loop shakes and ages everything up. `at` is where the thing it hangs
 * off is now, or null once it is gone: nothing more is laid, and what is up
 * ages out.
 */
export function advanceRocketTrail(trail: RocketTrail, at: Point | null, random: Random): void {
  const last = trail.last
  if (at !== null && last !== null) {
    trail.motes.push(puff({ x: (last.x + at.x) / 2, y: (last.y + at.y) / 2, z: (last.z + at.z) / 2 }), puff(at))
  }
  trail.last = at === null ? null : { x: at.x, y: at.y, z: at.z }
  trail.motes = advanceMotes(trail.motes, random)
}

/** Whether anything of it is left to draw. */
export const rocketTrailSpent = (trail: RocketTrail): boolean => trail.motes.length === 0
