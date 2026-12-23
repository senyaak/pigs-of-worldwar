// MEDIC — skill 53, the HERO's first-aid kit.
//
// The hero careers carry one (classes 14, 15 and 16, lib/game/kits.ts), and it
// is the HEALING HANDS turned on the user: no cone, no target search, the
// points go back on the pig that used it. Read in `weapons/fire/hero-five.md`
// (the arm 0x47BF48, off the fire table at 0x47CF8C), re-checked 2026-11-29:
//
// - the arm plays P_HEAL first, whatever follows (0x47BF66) — the sound the
//   healing hands make too (audio/battle.ts, `healHands`);
// - then the deficit, the class's ceiling less the health, capped at FIFTY
//   points (0x47BF8A), goes back through `Pig::Heal` (0x47BF9B);
// - and a pig with no deficit is passed over UNLESS a status is on it
//   (0x47BF7C) — then the heal still runs, for nothing, and `Pig::Heal`'s
//   tail takes the status off (0x4680A6, `weapons/gas.md`). That is the kit
//   CURING the poison at full health, the same gate the medicine ball carries
//   (lib/game/blast.ts, `mend`).
//
// WHEN it lands is the exe's own shape, not a remake's choice. The use is
// `Pig::Fire` and its ten-frame fuse, like every skill (`weapons/fire/
// pig-fire-does-not-fire.md`); then `Pig::Attack` (0x469610) puts the
// record's attack clip on — 81 — and spends the kit, since only 52 HEALING
// HANDS is exempt from that spend (0x469751, `skills/notes.md`); and the arm
// itself runs when the clip has played out, through the end-of-sequence
// path whose byte map hands 53 to the fire dispatcher (0x473638 → 0x47361F,
// `weapons/espionage.md`). So a kit used at full health with nothing on the
// pig is SPENT and does nothing but make the sound.
//
// Pure, seconds, game space — like the rest of lib/game.

import { heal, maxHealthFor } from './health'
import { originY } from './body'
import { amountOf, spend } from './inventory'
import { SKILL } from './skills'
import { weaponOf } from './weapons'
import { FIRE_FUSE } from './shot'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import type { Pig } from './game'
import type { Emit } from './events'
import { pressMutter } from './pressMutter'

/**
 * What one kit puts back, at most: `0x1900` = 6400 in 128ths, FIFTY points
 * (0x47BF8A) — the MEDIC tent's own figure (lib/game/buildings.ts), and two
 * and a half times the healing hands' twenty.
 */
export const FIRST_AID_POINTS = 50

/**
 * What the arm hands `Pig::Heal`, or null when it does not call it at all.
 *
 * The deficit capped at fifty; a pig with none is passed over (null) unless
 * `afflicted` — and then the heal still runs with what it has, which puts
 * nothing on and takes the status off. A pig a crate pushed past its ceiling
 * has a deficit under zero, and `Pig::Heal` adds nothing for that either
 * (0x467FF1), so the figure here never goes below zero.
 */
export function firstAidAmount(pig: Pig, afflicted: boolean): number | null {
  const deficit = maxHealthFor(pig.record) - pig.health
  if (deficit <= 0 && !afflicted) return null
  return Math.max(0, Math.min(deficit, FIRST_AID_POINTS))
}

export interface FirstAidWorld {
  /** How long every clip runs — the kit lands at the end of clip 81. */
  clips: ClipTiming[]
  /** Whether a STATUS is on the pig (the poison): the kit runs at full health
   * for it. */
  afflicted: (pig: Pig) => boolean
}

export interface FirstAid {
  /** The kit used, straight out of the skill menu (lib/game/menuFired.ts).
   * False while one is already under way; otherwise the fuse is lit, and it
   * never refuses — there is no target to miss. */
  begin(pig: Pig): boolean
  /** Whether a use is under way — the fuse or the clip. The pig is committed
   * for the whole of it. */
  running(): boolean
  /** Count the fuse and the clip down, and land the kit at the end. */
  update(delta: number): void
  /** The pig using it was hurt, for any amount but none: a kit
   * still in its fuse is never used, and is kept (`Attack.hurt`, lib/game/attack.ts). */
  hurt(): void
  /** A new turn, or a warp. A use cut short still goes through: the press
   * was answered, the same rule the other gestures follow (lib/game/suicide.ts). */
  reset(): void
}

export function createFirstAid(world: FirstAidWorld, emit: Emit): FirstAid {
  /** The pig using it, which stage it is in, and the seconds left of that. */
  let pending: { pig: Pig; stage: 'fuse' | 'clip'; left: number } | null = null

  /** The fuse is out: `Pig::Attack` spends the kit and puts clip 81 on. */
  const attack = (pig: Pig): number => {
    spend(pig.carrying, SKILL.MEDIC)
    const clip = weaponOf(SKILL.MEDIC).attackClip
    emit({ kind: 'clip', pig: pig.id, index: clip, once: true })
    return clipSeconds(world.clips[clip])
  }

  /** The clip is out: the arm, and then the holster. */
  const land = (pig: Pig): void => {
    const at = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    // P_HEAL, before the gate — a wasted kit makes it too.
    emit({ kind: 'healBegan', pig: pig.id, at })
    const amount = firstAidAmount(pig, world.afflicted(pig))
    if (amount !== null) {
      heal(pig, amount)
      // The number, the sigh and the CURE all ride `healed` (lib/game/engine.ts);
      // a zero shows no number, and the sigh is still `Pig::Heal`'s (0x46809F).
      emit({ kind: 'healed', at, amount, pig: pig.id })
    }
    // The last kit puts the hands away when the clip ends (0x46E3EE,
    // `weapons/melee.md`), the way the last bayonet does.
    if (amountOf(pig.carrying, SKILL.MEDIC) === 0) pig.holding = null
  }

  /** Run whatever is left, at once. */
  const finish = (): void => {
    if (!pending) return
    const { pig, stage } = pending
    pending = null
    if (stage === 'fuse') attack(pig)
    land(pig)
  }

  return {
    begin(pig) {
      if (pending) return false
      // The press mutters at once, ahead of the fuse (lib/game/pressMutter.ts).
      pressMutter(pig, emit)
      pending = { pig, stage: 'fuse', left: FIRE_FUSE }
      return true
    },
    running: () => pending !== null,
    update(delta) {
      if (!pending) return
      pending.left -= delta
      if (pending.left > 0) return
      if (pending.stage === 'fuse') {
        // What overran the fuse comes off the clip, so the two add up.
        const over = -pending.left
        pending.stage = 'clip'
        pending.left = attack(pending.pig) - over
        // A world with no clips to time (a bare spec) has no clip to wait for.
        if (pending.left > 0) return
      }
      finish()
    },
    hurt() {
      if (pending?.stage === 'fuse') pending = null
    },
    reset: finish
  }
}
