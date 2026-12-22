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
import type { BattleEvent, Emit, PigId } from './events'

/**
 * What a pig of each class starts with, and its ceiling.
 *
 * The constructor reads it out of a 128-byte record per class at 0x4d02e0
 * (0x466a9d), multiplies by `[0x4d1008] & 0xff` — 2 under FIELD CONDITIONS'
 * HEALTH NORMAL — and halves it, so the table stands as written at NORMAL
 * (`startingHealth`). It is the SAME record the walking speed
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

/** What a pig built from this record starts and tops out at under HEALTH
 * NORMAL — the exe's `[pig+0x3B8]` with `[0x4D1008]` at 2. A record off the
 * end of the table is a grunt, the same fallback its art takes
 * (three/soldiers.ts).
 *
 * The heal ceilings read this whatever HEALTH stands at; the exe's read the
 * pig's own `[pig+0x3B8]`, which HEALTH scales: a `[gap]`, see
 * docs/facts/field-conditions.md. */
export const maxHealthFor = (record: ClassRecord): number =>
  CLASS_HEALTH[record] ?? FAMILY_HEALTH.get(record) ?? CLASS_HEALTH[0]

/** FIELD CONDITIONS' HEALTH row's states (lib/game/fieldConditions.ts). */
export enum HealthRow {
  Normal = 0,
  Half = 1,
  Double = 2
}

/** `[0x4D1008]`, what the constructor multiplies a record's health by before
 * halving it: 2 at NORMAL, 1 at HALF, 4 at DOUBLE. */
export type HealthFactor = number

/** The battle's setup writes `{2, 1, 4}[byte 0x52077C]` into `[0x4D1008]`
 * (0x430783..0x4307A6), in every battle, the campaign's included (0x430780
 * at 0x47E298). */
export const HEALTH_FACTORS: readonly HealthFactor[] = [2, 1, 4]

/** The factor at NORMAL, which leaves the table as written. */
export const NORMAL_HEALTH: HealthFactor = HEALTH_FACTORS[HealthRow.Normal]

/** The factor a HEALTH row sets (`HEALTH_FACTORS`). */
export const healthFactorOf = (row: HealthRow): HealthFactor => HEALTH_FACTORS[row]

/**
 * What a pig built from this record starts with, and what a death-match pig
 * comes back with: `record hp × [0x4D1008] / 2`, the constructor's
 * (0x466A6F..0x466AAB) and the respawn's (0x4672E6..0x467309) alike — the
 * record's whole health at NORMAL, half at HALF, double at DOUBLE. In 128ths
 * the record's health is even, so the halving is exact.
 */
export const startingHealth = (record: ClassRecord, factor: HealthFactor): number =>
  (maxHealthFor(record) * factor) / 2

/**
 * How far past dead a pig comes apart (0x467cb1: `< -0x1e00`, −7680 in
 * 128ths), at the hit: the one way a blow kills on the spot
 * (`damage/dying-body.md` § No blow kills on the spot).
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

/**
 * WHAT a hurt was dealt by: `Pig::TakeDamage`'s second argument, numbered as
 * the exe numbers it. It decides whether a pig left under one point dies there
 * (`damage/dying-body.md` § No blow kills on the spot, 0x467D15..0x467D28).
 */
export enum Cause {
  /** Every weapon, blade, hull and blast. It kills nobody short of the
   * overkill (0x467D23): the pig lives on at that health until the turn-end
   * pass or the water takes it. */
  Blow = 0,
  /** The water's bite (0x4700CE, 0x4700FF, 0x470131). It kills. */
  Water = 1,
  /** The poison at the top of the pig's own turn (0x47041E). It kills. */
  Poison = 3,
  /** A hard landing (0x4AA0A4). It kills nobody, like a blow (0x467D1F). */
  Landing = 4,
  /** The turn-end pass's own, with an amount of 0 (0x467EF2..0x467F03). It
   * kills every pig under a point. */
  Pass = 5
}

/** Whether a hurt of this cause leaves a pig under one point ALIVE, the
 * overkill aside: causes 0 and 4 (0x467D1F, 0x467D23). The same two are the
 * only ones that can gib (0x467CA8). */
const spares = (cause: Cause): boolean => cause === Cause.Blow || cause === Cause.Landing

/** What happened to a body that was hit. */
export type HitOutcome =
  /** Still alive, under one point or not. */
  | 'hurt'
  /** It dies of it: the caller announces that (`kill`), which takes the
   * health away. */
  | 'died'
  /** Sixty points past it (GIB_BELOW): the body comes apart at the hit. */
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
 * two death tests. Health is left where it fell, under zero included, whatever
 * comes of it: the kill handler adds what is left to the acting pig's tally
 * (0x467E33; lib/game/scoreboard.ts), and only after that does the dying arm
 * zero it (0x467D34, then 0x467D96; `kill`).
 */
export function hurt(body: Body, damage: number, training: boolean, cause = Cause.Blow): HitOutcome {
  body.health -= damage
  if (training && body.health < TRAINING_FLOOR) {
    body.health = TRAINING_FLOOR
    return 'spared'
  }
  if (spares(cause)) return body.health < GIB_BELOW ? 'gibbed' : 'hurt'
  return body.health < DEAD_BELOW ? 'died' : 'hurt'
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
  pig: Body & Mortal & { id: PigId },
  damage: number,
  training: boolean,
  emit: Emit,
  cause = Cause.Blow
): HitOutcome {
  if (damage !== 0) emit({ kind: 'hurt', pig: pig.id, amount: damage })
  const outcome = hurt(pig, damage, training, cause)
  if (outcome === 'spared') emit({ kind: 'spared', pig: pig.id })
  if (outcome === 'died' || outcome === 'gibbed') pig.dead = true
  return outcome
}

/**
 * A pig's DEATH, in the exe's order: the kill handler first, with the health the
 * pig has at that moment, under zero included, and the zero after it (0x467D34,
 * 0x467D96; `damage/kill-handler.md`). The `killed` is that handler's call, and
 * the battle's listener reads the health off the pig as it hears it.
 */
export const kill = (
  pig: Body & Mortal & { id: PigId },
  emit: Emit,
  how: Omit<Extract<BattleEvent, { kind: 'killed' }>, 'kind' | 'pig'> = {}
): void => {
  pig.dead = true
  emit({ kind: 'killed', pig: pig.id, ...how })
  pig.health = 0
}

/** Dead by an arm that credits nobody with its health: no shore in reach, or a
 * removal (`remove`). The health goes with it. */
export const die = (pig: Body & Mortal): void => {
  pig.health = 0
  pig.dead = true
}

/**
 * A pig taken OFF THE FIELD: its health zeroed, its state set to 8, REMOVED,
 * and no longer drawn. No blow and no kill handler, so no hurt, no corpse, no
 * dying, no boots and nobody's kill. Two arms do it: the death dispatcher's
 * kind 4, a departed side's (0x46823C, 0x468232, 0x4682C0;
 * lib/game/battle/departure.ts), and 51 SUICIDE's own (0x47CBD7, 0x47CBDE,
 * 0x47CBE4; lib/game/suicide.ts).
 */
export const remove = (pig: Body & Mortal & { id: PigId; gone: boolean }, emit: Emit): void => {
  die(pig)
  pig.gone = true
  emit({ kind: 'pigRemoved', pig: pig.id })
}

/**
 * THE WOUND PASS on one pig, as far as death goes (0x467EC0): a negative health
 * is put up to 0 (0x467ECE..0x467EED), and a pig under one point dies of cause
 * 5 (0x467EF2..0x467F03). True when it did. The rest of that routine, the
 * damage it reads and the reaction it plays, is lib/game/reaction.ts's.
 */
export const bleedOut = (pig: Body & Mortal & { id: PigId }, emit: Emit): boolean => {
  if (pig.health < 0) pig.health = 0
  // No floor to ask: the training ground never leaves a pig under a point.
  if (hurtPig(pig, 0, false, emit, Cause.Pass) !== 'died') return false
  kill(pig, emit)
  return true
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

/** What can die: a pig, and not a prop, which breaks at its own line. */
export interface Mortal {
  /** Whether it has died: the exe's states 6, 7 and 8 of `[pig+0x2EC]`. Absent
   * while it lives. NOT its health, which a blow can leave under a point on a
   * living pig. */
  dead?: boolean
}

/** Whether a pig has died (`Mortal`) — never a question about its health. */
export const isDead = (pig: Mortal): boolean => pig.dead === true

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
