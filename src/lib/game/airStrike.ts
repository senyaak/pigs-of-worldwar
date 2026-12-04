// AIR STRIKE — skill 58, the HERO's: the pig whistles, and an airship comes.
//
// The press is the targeting view's (lib/game/homingAim.ts): it puts the
// strike down where the view looks and fires at once (0x493F93,
// `weapons/fire/airstrike-press.md`). What the fire sets going is the shape the
// SHOCKWAVE's has (lib/game/shockwave.ts), read in the same places:
//
// - the ten-frame fuse `Pig::Fire` lights;
// - `Pig::Attack` (0x469610) spends the slot, puts the attack clip on — 80
//   (lib/game/weapons.ts) — and its arm for 58, 0x469BC9, whistles: `P_WHISTL`
//   at volume 90 and a pitch of 100 + (rand & 15);
// - and when the clip has played out the end-of-sequence byte map 0x473638
//   hands 58 to the fire dispatcher, whose arm 0x47CD2D sends the airship
//   (`0x470430(5, 1)`, `weapons/fire/hero-five.md`; the flight is
//   lib/game/airship.ts) at the target and bearing the press kept on the pig.
//
// Pure, seconds, game space — like the rest of lib/game.

import type { Airships } from './airships'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import type { Emit } from './events'
import type { Pig } from './game'
import { amountOf, spend } from './inventory'
import { FIRE_FUSE } from './shot'
import { SKILL } from './skills'
import type { StrikeOrder } from './targeting'
import { weaponOf } from './weapons'

export interface AirStrikeWorld {
  /** How long every clip runs — the airship is sent at the end of clip 80. */
  clips: ClipTiming[]
  /** Where it is sent. */
  airships: Pick<Airships, 'launch'>
}

export interface AirStrike {
  /** The press put a strike down (`order`): the fuse is lit. False while one
   * is already under way. */
  begin(pig: Pig, order: StrikeOrder): boolean
  /** Whether a call is under way — the fuse or the clip. The pig is committed
   * for the whole of it. */
  running(): boolean
  /** Count the fuse and the clip down, and send the airship at the end. */
  update(delta: number): void
  /** A new turn, or a warp. A call cut short still sends its airship: the
   * press was answered, the rule the other gestures follow. */
  reset(): void
}

export function createAirStrike(world: AirStrikeWorld, emit: Emit): AirStrike {
  let pending: { pig: Pig; order: StrikeOrder; stage: 'fuse' | 'clip'; left: number } | null = null

  /** The fuse is out: `Pig::Attack` spends the slot, puts the clip on, and
   * the pig whistles. */
  const attack = (pig: Pig): number => {
    spend(pig.carrying, SKILL.AIR_STRIKE)
    const clip = weaponOf(SKILL.AIR_STRIKE).attackClip
    emit({ kind: 'clip', pig: pig.id, index: clip, once: true })
    emit({ kind: 'strikeCalled', pig: pig.id })
    return clipSeconds(world.clips[clip])
  }

  /** The clip is out: 0x47CD2D sends the airship, and the hands are empty
   * when the slot has run out (0x46E3EE, as the MEDIC's are). */
  const send = (pig: Pig, order: StrikeOrder): void => {
    world.airships.launch(order.target, order.bearing)
    if (amountOf(pig.carrying, SKILL.AIR_STRIKE) === 0) pig.holding = null
  }

  const finish = (): void => {
    if (!pending) return
    const { pig, order, stage } = pending
    pending = null
    if (stage === 'fuse') attack(pig)
    send(pig, order)
  }

  return {
    begin(pig, order) {
      if (pending) return false
      pending = { pig, order, stage: 'fuse', left: FIRE_FUSE }
      return true
    },
    running: () => pending !== null,
    update(delta) {
      if (!pending) return
      pending.left -= delta
      if (pending.left > 0) return
      if (pending.stage === 'fuse') {
        const over = -pending.left
        pending.stage = 'clip'
        pending.left = attack(pending.pig) - over
        // A world with no clips to time (a bare spec) has no clip to wait for.
        if (pending.left > 0) return
      }
      finish()
    },
    reset: finish
  }
}
