// FREEZE — a bit on the pig, and the one thing it does: the pig's side MISSES
// the turn that pig's slot comes up on. It is not ice and not a body freeze.
//
// The exe's status word is `[pig+0x3A4]` and the freeze is its bit 2, set by
// the 0x5D cloud's touch (lib/game/gas.ts, 0x4779FA) — and by a round of 18
// TRANQUILLISER DART landing in a pig (`FREEZING_ROUNDS` below, lib/game/
// bullets.ts; `weapons/medic.md` § 18 TRANQUILLISER DART, 0x47893E..0x478964),
// the same three writes the cloud makes. Nothing in the bit touches the pig's
// body, its clip or its movement: its one reader that decides anything is
// `Pig::CanTakeTurn` (0x46A7C0, false on the bit at 0x46A7E0), which
// `Game::NextTurn` asks of the side's next pig (0x48F8E0). A pig that cannot
// act puts the game in MODE 3, ">S MISSES A TURN!" (lib/game/battle/missedTurn.ts).
//
// There is NO timer in the ordinary game. The per-turn pass 0x4703A0 — the one
// the poison and the disguise ride — clears the bit on its first go
// (0x4703D2..0x470403), and the handover into mode 3 runs that pass on the
// frozen pig (0x48F91F, and 0x48F946 for a side with nobody able to act). So
// the freeze lasts until that pig's slot comes round in its side's rotation,
// however many turns that is, and costs exactly the one. What else ends it is
// `Pig::Heal`'s tail, which zeroes the whole status word (0x4680A6): the engine
// thaws on the `healed` event, as it cures the poison.
//
// The SELECT PIG option's arm — the pass skipping the bit and a round-count
// thaw instead (0x4703D0, 0x496D90) — waits on the option itself (#495).
//
// The read is `weapons/gas.md` § FREEZE in the disasm repo. Per-pig state lives
// in a Set out of the Pig type, the way the poison's does (lib/game/poison.ts).
//
// Pure, like the rest of lib/game.

import type { Emit, PigId } from './events'
import type { Pig } from './game'
import type { Projectile } from './projectile'

/**
 * The round kinds whose hit sets the bit: 0x36, 18 TRANQUILLISER DART's
 * (projectile id 442). Its arm of `Pig::HitByProjectile` ORs bit 2 in AFTER
 * the damage is paid (`TakeDamage` 0x478835, the bit 0x47893E), so a pig the
 * dart kills takes it too (`weapons/medic.md` § 18 TRANQUILLISER DART).
 */
export const FREEZING_ROUNDS: readonly Projectile['kind'][] = [0x36]

/** Whether a round of this kind leaves the pig it hits frozen. */
export const roundFreezes = (kind: Projectile['kind']): boolean => FREEZING_ROUNDS.includes(kind)

export interface Freeze {
  /** Put the bit ON — a refresh is silent, only a fresh one is announced. */
  afflict(pig: Pig): void
  /** Whether this pig carries it: `Pig::CanTakeTurn`'s test (0x46A7E0). */
  frozen(pig: Pig): boolean
  /** Take it off — the tail of `Pig::Heal`, reached through the `healed`
   * event. Silent, like the poison's cure. */
  thaw(pig: PigId): void
  /**
   * The per-turn pass has reached this pig — at the handover into a missed
   * turn, or the top of an ordinary one. The pass's freeze arm clears the bit
   * on its first go (0x4703D2..0x470403); a pig that was never frozen is left
   * as it was.
   */
  turnStarted(pig: Pig): void
  /** Drop the lot — a new battle. */
  clear(): void
}

export function createFreeze(emit: Emit): Freeze {
  /** Who carries the bit, by pig id. */
  const held = new Set<PigId>()

  return {
    afflict(pig) {
      if (held.has(pig.id)) return
      held.add(pig.id)
      emit({ kind: 'frozen', pig: pig.id })
    },
    frozen: (pig) => held.has(pig.id),
    thaw(pig) {
      held.delete(pig)
    },
    turnStarted(pig) {
      held.delete(pig.id)
    },
    clear: () => held.clear()
  }
}
