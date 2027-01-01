// AIR STRIKE — skills 58 and 59, the HERO's: the pig whistles, and an airship
// comes, with bombs or with fire bombs.
//
// The press is the targeting view's (lib/game/homingAim.ts): it puts the
// strike down where the view looks and fires at once (0x493F93,
// `weapons/fire/airstrike-press.md`). What the fire sets going:
//
// - no fuse: `Pig::Fire`'s arm for 58..62, 0x469579, calls `Pig::Attack` in
//   the press itself, and `Pig::Attack` clears the fuse flag first
//   (0x46961B; `objects/airship.md`, senyaak/pigs-disasm#284) — unlike the
//   SHOCKWAVE's and the MEDIC's ten frames (lib/game/shockwave.ts);
// - `Pig::Attack` (0x469610) spends the slot, puts the attack clip on — 80
//   (lib/game/weapons.ts) — and its arm for 58 and 59, 0x469BC9, whistles:
//   `P_WHISTL` at volume 90 and a pitch of 100 + (rand & 15)
//   (`weapons/fire/airstrike-press.md`);
// - and when the clip has played out the end-of-sequence byte map 0x473638
//   hands 58 or 59 to the fire dispatcher, whose arms 0x47CD2D and 0x47CD59
//   send the airship — `0x470430(5, 1)` with bombs, `0x470430(5, 2)` with
//   fire bombs, the one argument apart (`weapons/fire/hero-five.md`; the
//   flight is lib/game/airship.ts) — at the target and bearing the press kept
//   on the pig.
//
// Pure, seconds, game space — like the rest of lib/game.

import { Cargo } from './airship'
import type { BombCargo } from './airship'
import type { Airships } from './airships'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import type { Emit } from './events'
import type { Pig } from './game'
import { amountOf, spend } from './inventory'
import { SKILL } from './skills'
import type { StrikeOrder } from './targeting'
import { weaponOf } from './weapons'

/** The cargo each strike's airship is sent with: the dispatcher's arm for 58
 * pushes 1 (0x47CD2D) and its arm for 59 pushes 2 (0x47CD59). */
export const STRIKE_CARGO: ReadonlyMap<Pig['holding'], BombCargo> = new Map<Pig['holding'], BombCargo>([
  [SKILL.AIR_STRIKE, Cargo.Bombs],
  [SKILL.CLUSTER_AIR_STRIKE, Cargo.FireBombs]
])

/** A skill in hand. */
type Held = NonNullable<Pig['holding']>

export interface AirStrikeWorld {
  /** How long every clip runs — the airship is sent at the end of clip 80. */
  clips: ClipTiming[]
  /** Where it is sent. */
  airships: Pick<Airships, 'launch'>
}

export interface AirStrike {
  /** The press put a strike down (`order`) with 58 or 59 in hand:
   * `Pig::Attack` runs at once — the slot spent, clip 80 on, the whistle.
   * False while one is already under way, or with neither in hand. */
  begin(pig: Pig, order: StrikeOrder): boolean
  /** Whether a call is under way — its clip is playing. The pig is committed
   * for the whole of it. */
  running(): boolean
  /** Count the clip down, and send the airship at its end. */
  update(delta: number): void
  /** The pig was hurt, for any amount but none: its clip's end sends nothing
   * (0x467BDB, as lib/game/gesture.ts has it). */
  hurt(): void
  /** A new turn, or a warp. A call cut short still sends its airship: the
   * press was answered, the rule the other gestures follow. */
  reset(): void
}

export function createAirStrike(world: AirStrikeWorld, emit: Emit): AirStrike {
  let pending: { pig: Pig; skill: Held; cargo: BombCargo; order: StrikeOrder; left: number } | null = null

  /** `Pig::Attack`, in the press: it spends the slot, puts the clip on, and
   * the pig whistles. */
  const attack = (pig: Pig, skill: Held): number => {
    spend(pig.carrying, skill)
    const clip = weaponOf(skill).attackClip
    emit({ kind: 'clip', pig: pig.id, index: clip, once: true })
    emit({ kind: 'strikeCalled', pig: pig.id })
    return clipSeconds(world.clips[clip])
  }

  /** The clip is out: 0x47CD2D or 0x47CD59 sends the airship, and the hands
   * are empty when the slot has run out (0x46E3EE, as the MEDIC's are). */
  const send = (pig: Pig, skill: Held, cargo: BombCargo, order: StrikeOrder): void => {
    world.airships.launch(order.target, order.bearing, cargo)
    if (amountOf(pig.carrying, skill) === 0) pig.holding = null
  }

  const finish = (): void => {
    if (!pending) return
    const { pig, skill, cargo, order } = pending
    pending = null
    send(pig, skill, cargo, order)
  }

  return {
    begin(pig, order) {
      if (pending) return false
      const skill = pig.holding
      const cargo = STRIKE_CARGO.get(skill)
      if (skill === null || cargo === undefined) {
        console.warn(`airStrike: a strike begun with ${String(skill)} in hand`)
        return false
      }
      pending = { pig, skill, cargo, order, left: attack(pig, skill) }
      return true
    },
    running: () => pending !== null,
    update(delta) {
      if (!pending) return
      // A world with no clips to time (a bare spec) has no clip to wait for:
      // the airship goes on the first update.
      pending.left -= delta
      if (pending.left > 0) return
      finish()
    },
    hurt() {
      pending = null
    },
    reset: finish
  }
}
