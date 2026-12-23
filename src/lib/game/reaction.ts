// What a pig does about having been hurt: the pass the exe makes over everybody
// when a turn has played out (0x497760 -> 0x4976E0 -> 0x467ec0 for each pig).
//
// `[pig+0x1ac]` adds up the damage since the last pass (`Pig::TakeDamage`,
// 0x467b4b) and the pass reads and zeroes it (0x467efd). A pig dying in the pass
// skips the rest (0x467f06), and one with nothing to show plays nothing
// (0x467f5d). Everybody else plays `Pig::React(kind)` (0x472320), and of its
// arms the pass reaches two (`anim/idle.md` in the disasm repo, § The reaction
// picker):
//
// - a status bit up (0x467f2a, 0x467f46, 0x467f5f): kind 11, the SNEEZE, one
//   pass and nothing else (0x467f77 -> 0x4726dc);
// - none: kinds 0..3, by the damage and the health (0x467f1f..0x467f74), which
//   all come to the one arm 0x4723BA — the BRUSHOFF, clip 0x22 + rand() % 3
//   (34, 35 or 36), one pass (0x4723c3..0x472421).
//
// **The walk STOPS on a pig left badly hurt** (`turns/sarge-multiplayer.md` in
// the disasm repo, 0x4976E0..0x497751): the wound pass answers the damage it
// zeroed, and a pig that took some and is under twenty points (0x49771A,
// 0x49771E..0x497725) is the one the pass hands the camera (mode 16, 0x497868;
// lib/game/battle/hurtWatch.ts). The pigs after it are not walked until the
// next pass, which mode 16 runs once its watch is over (0x491A67) — so their
// reaction plays then, not with the first one's.
//
// **And the pass is what KILLS the pigs a blow brought to nothing**
// (`damage/dying-body.md` § Who kills it, and when): no blow kills on the spot,
// and the wound pass's own `TakeDamage(0, 5)` takes every pig under a point
// (0x467EF2..0x467F03; `bleedOut`, lib/game/health.ts). The walk stops on the
// corpse, state 6 (0x49772F), which the pass marks for its dying (0x49778A),
// and walks again once it is gone: so they die one at a time, in the walk's
// order. A corpse a lost turn left lying is found the same way
// (`turns/lost-turn-corpse.md`). A state-7 one never is: the waits the pass is
// called from hold while a dying clip plays (`turns/pass-state-7.md`).
//
// **A pig inside a building or a vehicle shows none of it.** The pass puts the
// clip on it as on anybody, the brushoff's roll taken, but its arm of the update
// moves the cursor only in an attack (0x46E12E; `objects/inside-update.md`), and
// it is not drawn: nothing is seen or heard, so the clip is not worn here.
//
// That arm's other half, clip 27 for three passes when the pig has a model in
// its hand (`[pig+0x58]`, 0x4727e4), is not built: no pig reaches the pass
// holding anything here, the turn's end having put the weapon away at the top
// of its beat (lib/game/battle/turnEnd.ts).
//
// Pure, like the rest of lib/game.

import { SNEEZE_CLIP } from './gas'
import { bleedOut, isDead } from './health'
import type { Emit, PigId } from './events'
import type { Pig } from './game'
import type { Roll } from './idlePick'

/** Clip 0x22, BRUSHOFF 1: the first of the three the brushoff rolls between
 * (0x4723d0). */
export const BRUSHOFF_CLIP = 0x22

/** How many brushoffs there are: `rand() % 3` (0x4723c9). */
export const BRUSHOFFS = 3

/** The walk stops on a hurt pig under 0xA00 128ths — twenty points
 * (`cmp [pig+0x4C], 0xA00` then `jl`, 0x49771E..0x497725). */
export const WATCHED_BELOW = 0xa00 / 128

export interface ReactionWorld {
  /** Every pig, side by side and each side's own in order: the walk's order
   * (`[0x537F30]`, each side's list at `+8`, 0x4976E4..0x497749). */
  pigs: () => Pig[]
  /** Whether a status bit is up on this pig (lib/game/poison.ts). */
  afflicted: (pig: Pig) => boolean
  /** Whether this pig is inside a building or a vehicle (lib/game/indoors.ts). */
  inside: (pig: Pig) => boolean
  /** One of the exe's `rand()`s, 0..0x7FFF, off the battle's stream. */
  roll: Roll
}

/** What the walk stopped on: a corpse in state 6, for its dying (mode 15), or
 * a living pig left badly hurt, for the camera (mode 16). */
export interface Found {
  pig: Pig
  dead: boolean
}

export interface Reaction {
  /** This pig took damage, this much of it, and from anything: `[pig+0x1ac]` adds up
   * in `TakeDamage`, before it asks for the cause (0x467B53). The water's bite is
   * in it like a blow (0x4700FF, 0x470131). */
  took(pig: PigId, amount: number): void
  /** The damage since the pass last read this pig. */
  taken(pig: PigId): number
  /**
   * The pass: each pig's damage is read and forgotten, in the walk's order,
   * and each one under a point dies, until a corpse or a pig left under twenty
   * points is found — that pig, or null when the walk got to the end. The pigs
   * after the one found are left for the next pass.
   */
  settle(): Found | null
}

export function createReaction(world: ReactionWorld, emit: Emit): Reaction {
  const takenSinceLastPass = new Map<PigId, number>()

  return {
    took(pig, amount) {
      takenSinceLastPass.set(pig, (takenSinceLastPass.get(pig) ?? 0) + amount)
    },
    taken: (pig) => takenSinceLastPass.get(pig) ?? 0,
    settle() {
      for (const pig of world.pigs()) {
        // The walk skips state 8, gone (0x497709). What it had taken went with its
        // death (0x467D99), or goes as it comes back into the battle (0x467364).
        if (pig.gone) {
          takenSinceLastPass.delete(pig.id)
          continue
        }
        // The wound pass reads the damage and zeroes it (0x467ECA, 0x467EFD)…
        const taken = takenSinceLastPass.get(pig.id) ?? 0
        takenSinceLastPass.delete(pig.id)
        // …and kills a pig under a point. A dead one plays no reaction
        // (0x467f06), and the walk stops on it (0x49772F).
        if (isDead(pig) || bleedOut(pig, emit)) return { pig, dead: true }
        // Nothing taken: nothing to show, and the walk goes past (0x467F5D, 0x49771A).
        if (taken <= 0) continue
        const index = world.afflicted(pig) ? SNEEZE_CLIP : BRUSHOFF_CLIP + (world.roll() % BRUSHOFFS)
        if (!world.inside(pig)) emit({ kind: 'clip', pig: pig.id, index, once: true })
        // Hurt and under twenty points: the walk stops here (0x49771A..0x497739).
        if (pig.health < WATCHED_BELOW) return { pig, dead: false }
      }
      return null
    }
  }
}
