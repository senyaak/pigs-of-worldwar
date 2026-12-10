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
// That arm's other half, clip 27 for three passes when the pig has a model in
// its hand (`[pig+0x58]`, 0x4727e4), is not built: no pig reaches the pass
// holding anything here, the turn's end having put the weapon away at the top
// of its beat (lib/game/battle/turnEnd.ts). Nor is the walk's camera visit to a
// dying pig or one left under twenty points (0x497725, modes 15..17): #748.
//
// Pure, like the rest of lib/game.

import { SNEEZE_CLIP } from './gas'
import { isDead } from './health'
import type { Emit, PigId } from './events'
import type { Pig } from './game'
import type { Roll } from './idlePick'

/** Clip 0x22, BRUSHOFF 1: the first of the three the brushoff rolls between
 * (0x4723d0). */
export const BRUSHOFF_CLIP = 0x22

/** How many brushoffs there are: `rand() % 3` (0x4723c9). */
export const BRUSHOFFS = 3

export interface ReactionWorld {
  pigs: () => Pig[]
  /** Whether a status bit is up on this pig (lib/game/poison.ts). */
  afflicted: (pig: Pig) => boolean
  /** One of the exe's `rand()`s, 0..0x7FFF, off the battle's stream. */
  roll: Roll
}

export interface Reaction {
  /** This pig took damage; it has something to show at the next pass. */
  hurt(pig: PigId): void
  /** The pass: everyone's damage is read and forgotten. */
  settle(): void
}

export function createReaction(world: ReactionWorld, emit: Emit): Reaction {
  const hurtSinceLastPass = new Set<PigId>()

  return {
    hurt(pig) {
      hurtSinceLastPass.add(pig)
    },
    settle() {
      for (const pig of world.pigs()) {
        if (!hurtSinceLastPass.has(pig.id)) continue
        // A dead pig's arm is the corpse's and plays no reaction (0x467f06).
        if (isDead(pig)) continue
        const index = world.afflicted(pig) ? SNEEZE_CLIP : BRUSHOFF_CLIP + (world.roll() % BRUSHOFFS)
        emit({ kind: 'clip', pig: pig.id, index, once: true })
      }
      hurtSinceLastPass.clear()
    }
  }
}
