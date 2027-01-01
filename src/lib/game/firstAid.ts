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
import { createGesture } from './gesture'
import type { Gesture } from './gesture'
import { SKILL } from './skills'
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

/** The kit used, straight out of the skill menu (lib/game/menuFired.ts): the
 * fuse, clip 81, and the points at its end (lib/game/gesture.ts). It never
 * refuses but while one is under way, since there is no target to miss. */
export type FirstAid = Gesture

export function createFirstAid(world: FirstAidWorld, emit: Emit): FirstAid {
  /** The clip is out: the arm. */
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
  }

  const gesture = createGesture({ skill: SKILL.MEDIC, clips: world.clips, act: land }, emit)

  return {
    ...gesture,
    begin(pig) {
      if (gesture.running()) return false
      // The press mutters at once, ahead of the fuse (lib/game/pressMutter.ts).
      pressMutter(pig, emit)
      return gesture.begin(pig)
    }
  }
}
