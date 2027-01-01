// HEALING HANDS — the medic careers' contact heal, resolved.
//
// Skill 52 is the one heal a pig lays on by hand: no projectile, no aim view,
// no camera of its own (`weapons/fire.md` files it under "nothing at all").
// The fire dispatcher's arm (0x47b894, off the jump table at 0x47CF8C) walks
// the pig list, keeps the nearest body inside a range and a cone, and puts
// points straight back on it. Read out of the exe on 2026-08-26; every number
// cites its instruction.
//
// One file for both halves where the melee needed two (melee.ts/strikes.ts):
// the rules are three constants and the act is a dozen lines.
//
// A body with no deficit is passed over only when it is CLEAN: the deficit test
// (0x47bd53) is followed by a status test (0x47bd57) that sends a body with
// any bit of `[pig+0x3A4]` up to the heal path all the same (0x47bd70) — so
// a poisoned, frozen or mad friend at full health is healed for nothing, the
// charge spent, and `Pig::Heal`'s tail takes the status off (0x4680a6,
// `weapons/gas.md`). The engine cures on the `healed` event (lib/game/engine.ts).

import { heal, isDead, maxHealthFor } from './health'
import { originY } from './body'
import { amountOf, spend } from './inventory'
import { PHASE_UNITS, turnBetween } from './melee'
import { SKILL } from './skills'
import { weaponOf } from './weapons'
import { FIRE_FUSE } from './shot'
import { ON_THE_FRAME } from './frameClock'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import type { Pig } from './game'
import type { Emit } from './events'
import type { Indoors } from './indoors'
import type { Point } from './pose'
import { pressMutter } from './pressMutter'

/**
 * How far the hands reach: the search starts its nearest-so-far at 0x100000
 * SQUARE units (0x47b8ca), so a body 1024 away or further is never taken.
 */
export const HEAL_RANGE = 1024

/**
 * …and how far off the healer's facing a body may stand: the bearing test is
 * |diff| < 0x200 of 4096 (0x47bcfe) — 45° either way, two thirds of the
 * melee's own arc (lib/game/melee.ts, STRIKE_ARC).
 */
export const HEAL_ARC = (0x200 / 4096) * 2 * Math.PI

/**
 * What one laying-on restores, at most: `min(missing, 0x14) << 7`
 * (0x47bf1f..0x47bf3a) — twenty points, and never past the missing health.
 * The one CAPPED heal in the game: a crate's has no ceiling at all
 * (lib/game/health.ts) and `Pig::Heal` itself never clamps — the clamp is
 * this arm's own, taken against `[pig+0x3B8] − [pig+0x4C]` rounded UP to a
 * whole point (`+0x7F >> 7`, 0x47bd42). Health here is whole points already,
 * so the rounding has nothing to do.
 */
export const HEAL_POINTS = 20

/** What the hands can put back on this body. Zero is nothing to heal unless a
 * status is on it (0x47bd57): then the hands go on, for nothing. */
export const healableAmount = (target: Pig): number =>
  Math.max(0, Math.min(HEAL_POINTS, maxHealthFor(target.record) - target.health))

/**
 * What the last laying-on measured — the reason a heal that did nothing can be
 * READ rather than guessed at, the same rule the blade's report is
 * (lib/game/strikes.ts, StrikeReport).
 */
export interface HealReport {
  healer: { name: string; x: number; z: number; heading: number }
  /** Every other pig still on the field, measured the same way. */
  candidates: {
    name: string
    distance: number
    /** Degrees off the healer's facing — against 45. */
    degrees: number
    inRange: boolean
    inArc: boolean
  }[]
  /** Who the hands took, or null when nobody stood in the cone. */
  chosen: string | null
  /** What went back on — 0 is a body already at its ceiling: passed over when
   * clean, healed for nothing when a status is on it. */
  amount: number
}

/**
 * The NEAREST pig inside the range and the cone — and that is the whole
 * test. **No team filter**: the arm compares nothing but distance and
 * bearing, so the nearest body wins whichever side it fights for, an enemy
 * included. The exe skips the healer itself by identity (`cmp edi,esi`,
 * 0x47b910) and pigs in states 8/1/4/3 (0x47b8ec); state 6 — DEAD — is not
 * on its list, and whether a corpse can be picked there is unread. Here a
 * dead or gone body is skipped: a corpse is not healed.
 */
export function healTarget(
  healer: Pig,
  pigs: Pig[]
): { chosen: Pig | null; candidates: HealReport['candidates'] } {
  const candidates: HealReport['candidates'] = []
  let chosen: Pig | null = null
  let nearest = HEAL_RANGE
  for (const other of pigs) {
    if (other === healer) continue
    if (other.gone || isDead(other)) continue
    const dx = other.position.x - healer.position.x
    const dz = other.position.z - healer.position.z
    const distance = Math.hypot(dx, dz)
    // The same bearing every step and swing uses: forward is (sin h, cos h).
    const off = Math.abs(turnBetween(Math.atan2(dx, dz), healer.heading))
    const inArc = off < HEAL_ARC
    candidates.push({
      name: other.name,
      distance,
      degrees: (off * 180) / Math.PI,
      inRange: distance < HEAL_RANGE,
      inArc
    })
    if (distance < nearest && inArc) {
      nearest = distance
      chosen = other
    }
  }
  return { chosen, candidates }
}

export interface HealWorld {
  /** Everyone the hands can reach, the healer included — skipped by
   * identity. */
  pigs: () => Pig[]
  /** How long every clip runs: the Heal clip holds the pig for its length. */
  clips: ClipTiming[]
  /** Whether a STATUS is on the pig (the poison, the freeze, the madness):
   * the hands take a body at its ceiling for it (0x47bd57). */
  afflicted: (pig: Pig) => boolean
  /** Where the body of a pig in a vehicle or a building is, null for one outside
   * (lib/game/indoors.ts, `seatedAt`). */
  seatedAt: Indoors['seatedAt']
}

export interface Heals {
  /**
   * The fire key, with skill 52 in hand: `Pig::Fire`'s mutter and its
   * ten-frame fuse; the clip and the act come after (`update`). Nothing is
   * chosen, spent or played here — the arm that does all three runs at clip
   * 78's event 65 (HEAL_PHASE).
   *
   * So every press is answered, one with nobody to heal too: the press asks
   * about nobody, and the pig acts the whole gesture out under the press view
   * (lib/game/pressView.ts) before the arm comes to nothing
   * (`weapons/healing-hands.md` § From FIRE to the heal). False only while a
   * laying-on is already under way.
   */
  begin(pig: Pig): boolean
  /** Whether a laying-on is under way — the fuse or the Heal clip. The pig
   * is held for the whole of it: `Pig::MayAct` refuses while the fuse burns
   * (lib/game/shot.ts), and `[pig+0x2FF]` holds it through the attack clip. */
  running(): boolean
  /** One frame of it, for the pig doing the healing. */
  update(delta: number, actor: Pig): void
  /** What the last search measured, or null before there has been one. */
  lastAttempt(): HealReport | null
  /** The healer was hurt, for any amount but none: hands still in their fuse
   * are never laid on (`Attack.hurt`, lib/game/attack.ts). Once clip 78 is on,
   * its event 65 comes all the same: the event asks for no flag. */
  hurt(): void
  /** The healer was thrown: the flight's clip took the Heal clip's place
   * (0x470CF5), and an event 65 still to come never does. Nothing is spent,
   * the debit being the arm's. */
  thrown(): void
  /** Forget a heal in progress — a new turn, or a warp. */
  reset(): void
}

/**
 * Where in the Heal clip the hands act, in the clip's own phase (of
 * `PHASE_UNITS`): clip 78's key-frame event 65 at phase 1815, whose case in
 * the event switch hands to the fire routine and so to this skill's arm
 * (0x474DA8, `weapons/fire/press-camera.md` § How long it lasts) — frame 33
 * of the clip's 74.
 *
 * The arm is one piece: the search for the target (0x47B8C4), the debit
 * (0x47BD70), P_HEAL (0x47BE11) and the points (0x47BF40) all run off that
 * event, and the clip itself starts only after `Pig::Fire`'s ten-frame fuse
 * (0x46937B; `Pig::Attack` from the pig update, 0x46DBC3) — so the points go
 * on 43 frames after the press.
 */
export const HEAL_PHASE = 1815

/** Where a laying-on has got to: the fuse burning, or the Heal clip on. */
enum Stage {
  Fuse = 'fuse',
  Clip = 'clip'
}

export function createHealing(world: HealWorld, emit: Emit): Heals {
  /**
   * The laying-on under way: who presses, which stage it is in and the
   * seconds left of it, the clip's whole length, and whether its event 65
   * has run yet.
   */
  let pending: { healer: Pig; stage: Stage; left: number; total: number; acted: boolean } | null = null
  let report: HealReport | null = null

  /** The search, as the arm walks it, written down for the debug read. A pig in a
   * vehicle or a building, states 3 and 4, is passed over (0x47B8E6..0x47B90A),
   * a fellow passenger of the healer's among them. */
  const search = (healer: Pig): { chosen: Pig | null; amount: number } => {
    const outside = world.pigs().filter((pig) => world.seatedAt(pig) === null)
    const { chosen, candidates } = healTarget(healer, outside)
    const amount = chosen ? healableAmount(chosen) : 0
    report = {
      healer: {
        name: healer.name,
        x: healer.position.x,
        z: healer.position.z,
        heading: healer.heading
      },
      candidates,
      chosen: chosen?.name ?? null,
      amount
    }
    return { chosen, amount }
  }

  /** The pig's body: the hull's middle for a healer in a vehicle, whose heading it
   * has too (0x49A5F2..0x49A652; `weapons/heal-from-vehicle.md`). */
  const at = (pig: Pig): Point =>
    world.seatedAt(pig) ?? { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }

  /** The fuse is out: `Pig::Attack` puts clip 78 — "Heal", the record's own
   * attack clip (lib/game/weapons.ts) — on, and spends nothing: its spend
   * skips 52 (0x469751). The clip's length, seconds. */
  const attack = (healer: Pig): number => {
    const clip = weaponOf(SKILL.HEALING_HANDS).attackClip
    emit({ kind: 'clip', pig: healer.id, index: clip, once: true })
    return clipSeconds(world.clips[clip])
  }

  /**
   * Event 65: the whole arm, in the step it lands. The hands landing are the
   * skill's shot — the event calls `Pig::Shoot` (`weapons/fire/press-camera.md`),
   * whose head lets the turn clock go before any arm runs (0x479FAF,
   * lib/game/clockHold.ts) — and then the arm searches from where the pigs
   * stand NOW (0x47B8C4), spends the charge (0x47BD70), plays P_HEAL
   * (0x47BE11) and puts the points on (0x47BF40).
   *
   * Nobody in the cone (0x47BD3C), or the one chosen at its ceiling and CLEAN
   * — a status sends it to the heal path anyway (0x47BD57 → 0x47BD70): both
   * failure exits play P_OWW at the healer and print no line (0x47C6D2,
   * 0x47C6DC; lib/game/events.ts, `healFailed`), and the charge STAYS, since
   * the debit is the heal path's own and the generic spend skips 52 (0x469751).
   */
  const act = (healer: Pig): void => {
    emit({ kind: 'shot', pig: healer.id, skill: SKILL.HEALING_HANDS })
    const { chosen, amount } = search(healer)
    if (!chosen || (amount <= 0 && !world.afflicted(chosen))) {
      emit({ kind: 'healFailed', pig: healer.id, at: at(healer) })
      return
    }
    spend(healer.carrying, SKILL.HEALING_HANDS)
    emit({ kind: 'healBegan', pig: healer.id, at: at(healer) })
    // The number and the sigh ride the same `healed` event a crate's do
    // (lib/game/damage.ts, audio/battleAudio.ts).
    heal(chosen, amount)
    emit({ kind: 'healed', at: at(chosen), amount, pig: chosen.id })
  }

  /** Run whatever is left of it, at once. */
  const finish = (): void => {
    if (!pending) return
    const { healer, stage, acted } = pending
    pending = null
    if (stage === Stage.Fuse) attack(healer)
    if (!acted) act(healer)
  }

  return {
    begin(pig) {
      if (pending) return false
      // The press mutters before anything is looked for: it is `Pig::Fire`'s,
      // and the cone is searched only by the skill's own arm after it, so a
      // press that finds nobody mutters too (lib/game/pressMutter.ts).
      pressMutter(pig, emit)
      pending = { healer: pig, stage: Stage.Fuse, left: FIRE_FUSE, total: 0, acted: false }
      return true
    },
    running: () => pending !== null,
    update(delta, actor) {
      if (!pending) return
      pending.left -= delta
      if (pending.stage === Stage.Fuse) {
        if (pending.left > ON_THE_FRAME) return
        // What overran the fuse comes off the clip, so the two add up.
        const over = Math.max(0, -pending.left)
        pending.stage = Stage.Clip
        pending.total = attack(pending.healer)
        pending.left = pending.total - over
      }
      const { total, left } = pending
      if (!pending.acted && total - left >= (total * HEAL_PHASE) / PHASE_UNITS - ON_THE_FRAME) {
        pending.acted = true
        act(pending.healer)
      }
      if (left > ON_THE_FRAME) return
      pending = null
      // The last charge puts the skill away, the way the last bayonet does
      // (lib/game/strikes.ts).
      if (amountOf(actor.carrying, SKILL.HEALING_HANDS) === 0) actor.holding = null
    },
    lastAttempt: () => report,
    hurt() {
      if (pending?.stage === Stage.Fuse) pending = null
    },
    thrown() {
      if (pending?.stage === Stage.Clip) pending = null
    },
    // A heal cut short — the clock, a warp — still goes through: the press
    // was answered, the rule the other gestures follow (lib/game/firstAid.ts).
    reset: finish
  }
}
