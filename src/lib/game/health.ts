// How much a pig has to spend, and what a hit costs it.
//
// Everything that can be hurt in the original answers the same two virtual
// slots — `[vtbl+0x34]` TakeDamage and `[vtbl+0x38]` Heal — so a pig and a
// training dummy take a hit by the same rule with different numbers. The read
// is `damage/notes.md`.
//
// **The engine counts health in 128ths of a point** and every amount it is
// given arrives as points shifted left seven (`Pig::GiveSkill` 0x465984, and
// `Pig::HitByHandToHand` 0x478618). Nothing in the game ever produces a
// fractional point, so this module counts POINTS and the thresholds come out
// exact: the exe's "dead at `<= 0x7f`" is 127 of 128 — anything below one
// whole point — which over whole points is simply `<= 0`.
//
// Pure: numbers in, numbers out, and `hurtPig`'s two announcements.

import type { ClassRecord } from './classRecords'
import type { Emit, PigId } from './events'

/**
 * What a pig of each class starts with, and its ceiling.
 *
 * The constructor reads it out of a 128-byte record per class at 0x4d02e0
 * (0x466a9d), multiplies by `[0x4d1008] & 0xff` — which is 2 — and halves it,
 * so the table stands as written. It is the SAME record the walking speed
 * comes from: `+0x04` is the thirteen `Pig::Walk` grants of the requested 64
 * (lib/game/movement.ts), so one table describes a class and health is its
 * first field.
 *
 * **A grunt has fifty, not a hundred**, which is five bayonet swings.
 *
 * **All SEVENTEEN reachable rows are here now.** The table used to stop at
 * class 11 and every class past it fell through to a grunt's fifty - so a
 * MEDIC, a SURGEON and a HERO, the whole top of the medic career and the
 * summit of every career, walked around on 50. Read out of the exe on
 * 2026-08-26 (the record's `+0x00` is health times 128: 6400 for the
 * grunt's 50), and a fan walkthrough independently lists the same numbers
 * class for class, 200 for the LEGEND included. The same truncation had
 * already been found and fixed in the KIT table (lib/game/kits.ts) a week
 * earlier; this half of the record was missed then.
 *
 * 15 is the ACE - the same 150 as a HERO - and 16 the LEGEND, the 200 that
 * only the final mission fields. These are a one-player game's; in a game of
 * more than one player a pig's health is its family's (`FAMILY_HEALTH`).
 */
export const CLASS_HEALTH = [
  50, // 0  GRUNT
  75, // 1  GUNNER
  90, // 2  BOMBARDIER
  120, // 3  PYROTECH
  130, // 4  COMMANDO
  80, // 5  SAPPER
  100, // 6  ENGINEER
  120, // 7  SABOTEUR
  75, // 8  SCOUT
  90, // 9  SNIPER
  120, // 10 SPY
  60, // 11 ORDERLY
  80, // 12 MEDIC
  120, // 13 SURGEON
  150, // 14 HERO
  150, // 15 ACE
  200 // 16 LEGEND
]

/**
 * The FAMILY records' health, 17..22 — what every pig starts with in a game
 * of more than one player, whatever its rank inside the family. The
 * constructor takes it from the picked record in such a game (0x466A8C;
 * `skills/class-records.md`, read whole by `skills/class-records.py`).
 */
export const FAMILY_HEALTH: ReadonlyMap<ClassRecord, number> = new Map<ClassRecord, number>([
  [17, 60], // the GRUNT
  [18, 70], // the gunners, 1..3
  [19, 75], // the engineers, 5..7
  [20, 70], // the spies, 8..10
  [21, 70], // the medics, 11..13
  [22, 65] // the commando and the heroes, 4 and 14 up
])

/** What a pig built from this record starts and tops out at — the exe's
 * `[pig+0x3B8]`. A record off the end of the table is a grunt, the same
 * fallback its art takes (three/soldiers.ts). */
export const maxHealthFor = (record: ClassRecord): number =>
  CLASS_HEALTH[record] ?? FAMILY_HEALTH.get(record) ?? CLASS_HEALTH[0]

/**
 * How far past dead a pig comes apart (0x467cb1: `< -0x1e00`, −7680 in
 * 128ths). Only some kinds of damage can reach it and hand-to-hand is not
 * one of them, so nothing here produces it yet — it is written down because
 * it is the other half of the same test.
 */
export const GIB_BELOW = -60

/**
 * Dead is BELOW ONE WHOLE POINT, not at zero: the exe's test is
 * `health <= 0x7f` (0x467d15) and 0x80 is a point.
 *
 * It used to be written as `<= 0` here, which is the same thing while every
 * amount in the game is a whole number of points — and one is not. Water takes
 * as little as a hundred-and-twenty-eighth of a point at a time
 * (lib/game/drowning.ts), so the fraction has to be where the exe put it.
 */
export const DEAD_BELOW = 1

/**
 * What the training ground floors a pig at (0x467c85 writes 0x80, one point).
 *
 * The same flag that makes every skill unlimited there (lib/game/pickups.ts)
 * also makes a pig unkillable: CAMP is a place to practise, and that includes
 * being hit. It catches anything that lands UNDER one point; landing on exactly
 * one is an ordinary hit (0x467c7f, the same `<= 0x7f` as dying).
 */
export const TRAINING_FLOOR = 1

/** What happened to a body that was hit. */
export type HitOutcome =
  /** Still standing. */
  | 'hurt'
  /** Health ran out. */
  | 'died'
  /** Sixty points past it (GIB_BELOW) — a messier death, not reachable yet. */
  | 'gibbed'
  /** The training ground would not let it die. */
  | 'spared'

/** Anything with health: a pig, and the training ground's dummies. */
export interface Body {
  health: number
}

/**
 * Take `damage` points off, and say what became of it.
 *
 * The order is the exe's: subtract first, then the training floor, then the
 * two death tests. Health is left where it fell rather than clamped to zero —
 * `Pig::TakeDamage` only zeroes it on the way out through the death path
 * (0x467d96), and how far under it went is what tells the two deaths apart.
 */
export function hurt(body: Body, damage: number, training: boolean): HitOutcome {
  body.health -= damage
  if (training && body.health < TRAINING_FLOOR) {
    body.health = TRAINING_FLOOR
    return 'spared'
  }
  if (body.health < GIB_BELOW) {
    body.health = 0
    return 'gibbed'
  }
  if (body.health < DEAD_BELOW) {
    body.health = 0
    return 'died'
  }
  return 'hurt'
}

/**
 * `hurt`, for a PIG: what happens to a pig the floor catches is more than a
 * number, because the turn goes with it when it is the one being played
 * (`damage/training-floor.md` in the disasm repo, 0x467c76). So every hit on a
 * pig comes through here, whatever caused it, and the battle hears `spared`
 * (lib/game/battle/listeners.ts). A training dummy has no turn to lose and
 * takes plain `hurt`.
 *
 * Any amount but none is also `hurt`, announced first: the exe's arm that
 * cancels an attack — the burst among it — runs on every call with a non-zero
 * amount, whatever the cause, before the subtraction and the floor
 * (0x467BD6; an amount of exactly 0 jumps past it at 0x467B7F;
 * `damage/hit-cancels-attack.md`).
 */
export function hurtPig(
  pig: Body & { id: PigId },
  damage: number,
  training: boolean,
  emit: Emit
): HitOutcome {
  if (damage !== 0) emit({ kind: 'hurt', pig: pig.id, amount: damage })
  const outcome = hurt(pig, damage, training)
  if (outcome === 'spared') emit({ kind: 'spared', pig: pig.id })
  return outcome
}

/**
 * Put `amount` points back — and there is NO ceiling.
 *
 * `Pig::Heal` (0x467fd0) adds and stops; nothing in it compares against the
 * maximum the constructor worked out and kept at `[pig+0x3b8]`. A 50-point
 * crate on a 50-point grunt leaves it at a hundred, and the original allows
 * it. That is why `maxHealthFor` is a STARTING value here and not a clamp.
 */
export function heal(body: Body, amount: number): void {
  if (amount <= 0) return
  body.health += amount
}

/** Whether a body is out of it — under one whole point, which is the exe's own
 * `<= 0x7f` (see `DEAD_BELOW`). */
export const isDead = (body: Body): boolean => body.health < DEAD_BELOW

/**
 * The WOUND bands — the exe's own, read 2026-08-24 out of `Pig::Walk`
 * (0x46AD38: over 0xC80 untouched, over 0x500 the step ×2/3, at or under
 * ×1/3) and the run-cycle picker (0x46C4A5, same two compares → clips
 * 0/1/2) and the idle picker (0x472040 test 8: at or under 0x500 the
 * WOUNDED stance). **ABSOLUTE points, not a fraction of the class
 * maximum** — `[pig+0x3B8]` is read by nothing in the movement or anim
 * code — so 25 and 10 are the numbers whatever the pig started with.
 */
export const HOBBLED_AT = 25
export const CRIPPLED_AT = 10

/** 0 sound, 1 hobbled (10..25], 2 crippled (≤10). What the stride, the run
 * cycle and the unarmed idle all key on (lib/game/locomotion.ts). */
export const woundBand = (health: number): 0 | 1 | 2 =>
  health <= CRIPPLED_AT ? 2 : health <= HOBBLED_AT ? 1 : 0
