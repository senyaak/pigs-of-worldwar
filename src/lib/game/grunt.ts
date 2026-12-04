// The GRUNT: the first real brain, and the bottom of the ladder docs/ai.md
// climbs. One thought at a time, nothing clever on purpose.
//
// THE CHOOSING IS NOT HERE, and since 2026-08-24 neither is the DECIDING.
// The price list weighs every carried thing against every target and finds
// the mark each could be struck from (lib/game/evaluate.ts); the PLAN takes
// that and decides the whole turn before a step is taken — target, weapon,
// mark, and the crate worth collecting on the way (lib/game/plan.ts).
// What is left here is the CARRYING OUT:
//
//   1. no plan the world still supports — make one; none to be made, pass.
//   2. the walk the exe's arm for the plan takes — a shot's
//      (lib/game/shotWalk.ts), a blow's (lib/game/blowWalk.ts), a crate's
//      (lib/game/crateWalk.ts) — and a blow's own end, its face, strike.
//   3. the plan's weapon not in hand — take it out.
//   4. a friend on a GUN's firing line — step aside instead of shooting
//      through him. A lob arcs over friends and a blade never reaches one:
//      their own risks are already in the price.
//   5. facing off — turn onto the bearing.
//   6. pitch once — a GUN at the target, soles to soles, which is chest to
//      chest; a lob at the come-up its charge was solved at. What the clamp
//      refuses stays refused.
//   7. fire, at the option's own charge.
//
//   An AIMED weapon's bearing, pitch and charge each carry the exe's aim
//   error on top (lib/game/aimError.ts).
//
// **THE PLAN IS DROPPED, NEVER EDITED.** Play's model: "мир не меняется!
// свин меняет мир своими действиями — его передвижение не меняет его
// намерений." So a mull is not a re-election. The plan goes when the world
// actually moved under it — the target died, the kit changed (a pickup is
// the pig changing the world), the legs were refused — and a fresh one is
// made from where the pig now stands.
//
// A `blocked` walk twice over flips the one bit of memory: a friend on the
// firing line with nowhere to step is a pass. Better a pass than a pig
// grinding a wall until the clock takes the turn away.

import type { AiWorld, Brain, FieldPig, Seen, Thought } from './ai'
import { passOrder } from './orders'
import type { Order } from './orders'
import { shortest } from './actuator'
import { AIM_LOB, AIM_UNITS } from './aim'
import { aimDivisor, aimPushes, exeRange, isAimed, pushedCharge } from './aimError'
import type { AimPush } from './aimError'
import { blowTooHigh, blowWalk, blowWalks } from './blowWalk'
import { crateWalk } from './crateWalk'
import { GAUGE_FULL } from './gauge'
import { gunLineClear } from './gunLine'
import type { LeftOut, Option } from './evaluate'
import { BLAST_CORE } from './grenade'
import { GRID_STEP } from './pathfind'
import type { Plan } from './plan'
import { makePlan, stillStands } from './plan'
import { TILE_STEP } from '../formats/pmg'
import { lateInTurn } from './ai'
import { shotWalk, walksToShoot } from './shotWalk'
import { solverBearing } from './shotLine'
import { createWalkMemory, dealtBy, fallbackNow, thought as rethought } from './walkMemory'
import type { RethinkCount } from './walkMemory'
import { enemyList, giveUp, pickTarget } from './targetPick'
import type { EnemyList } from './targetPick'

/** Close enough on the heading to trust the shot — under two turn steps. */
export const FACING = 0.02

/** A friend within this of the firing line is IN THE WAY (a pig's body is
 * ~32 across; the lane is wider because the grunt is careful, not precise). */
export const FRIEND_CLEARANCE = 60

/** How far aside the grunt steps to clear a friend off the line. */
export const SIDE_STEP = 150

/** The pitch is corrected when it is off by more than this (aim units) —
 * twice the actuator's own arrival tolerance, so a wanted angle it has
 * already reached is never re-asked. */
export const PITCH_WITHIN = 12

/** How far a pig runs from a charge it has planted before it stops
 * worrying — TNT's own rim is ~1700 (lib/game/grenade.ts, `blastReach`),
 * and the margin is a stride. `[deliberate]`. */
export const FLEE_CLEAR = 1900

/** Under this speed (units/s) a thrown grenade counts as DOWN to the brain
 * and the detonator is pressed — four exe-units a frame, a crawl. The
 * renderer's own `resting` bar is 1/frame, low enough that a missed throw
 * rolled until its fuse beat the press (see the thrown arm). `[deliberate]`.
 * The FALLBACK bar: a priced throw carries a PLAN instead (`flight`). */
export const SETTLED = 60

/** How long past the PLANNED landing the press waits, seconds — the dry run
 * lands on its first ground contact and the real throw's charge is wobbled,
 * so pressing dead on the plan can burst in the air short of the spot. A
 * beat late is a landed grenade; early is a wasted one. `[deliberate]`. */
export const PRESS_GRACE = 0.2

/**
 * How badly the DUMBEST brain misjudges what a thing is worth — the
 * docs/ai.md knob table's "estimate error", applied to the JUDGMENT: the
 * price list's arithmetic stays exact and what a low-wits brain gets wrong
 * is what it makes of the numbers, so its odd choices are honest mistakes,
 * not dice ("the pig genuinely aimed with a bad estimate, it did not roll a
 * die"). Play asked for it in as many words: "умность слишком большая — они
 * всегда выбирали бить свиней гранатами, и никогда ящик или винтовку."
 *
 * Each (kind, skill) pair is misjudged ONCE PER TURN — the factor is rolled
 * lazily off the battle's one stream and held until `reset` — because a
 * judgment re-rolled every mull flip-flops the plan mid-carry (the
 * rifle-skip-rifle class of bug, already paid for once). At wits 0 a score
 * reads anywhere in ±MISJUDGE of itself; at wits 1 the judgment is the
 * truth. `[deliberate]` — play's dial.
 */
export const MISJUDGE = 0.75

/**
 * **THE WHIM: at the bottom of the scale WHICH weapon answers is a TOSS,
 * not an estimate.** Play, mission 2 (2026-08-26), watching a gunner stand
 * point-blank and knife every turn: "тупой должен рандомно решать какое
 * использовать оружие - и если надо отойти - он отходит."
 *
 * The rule has two ends, like every wits rule here. The smart end THINKS:
 * the judgment is the priced score, misjudged a little (`MISJUDGE`). The
 * dumb end is a REFLEX: it grabs whichever workable blow comes to snout,
 * so its judgment of a playable option is a flat roll on this scale, worth
 * and all unread. The blend is by wits — no gate anywhere — and the roll
 * is one per (kind, skill) per turn off the battle's own stream, so the
 * same world still answers the same way twice, which lockstep needs.
 *
 * Two things the whim never does: it never resurrects an option the price
 * list KILLED (score ≤ 0 keeps its misjudged self, and the election takes
 * nothing under zero), and it never touches the dumb eye — nearness still
 * picks the TARGET (`NEAR_POINTS` swamps everything at the bottom); the
 * whim only tosses between the weapons that can be brought to bear on it.
 *
 * Sized at the score scale — a shot is worth about twenty, a crate fifty —
 * so mid-scale the toss and the estimate genuinely argue. `[deliberate]` —
 * play's dial.
 */
export const WHIM_POINTS = 30

/**
 * **THE DUMB EYE: at the bottom of the scale a judgment is NEARNESS AND
 * CHANCE, and the worth is not in it at all.**
 *
 * Play's model, in play's words (2026-08-24): "я тупой = что ближе всего —
 * ящик/свин — это моя цель. вижу цель — стреляю. чем умнее — тем больше свин
 * думает." And the two corrections that finished it a day later, both about
 * the same thing — that a three-year-old does not READ VALUES:
 *
 *   - "50 очков. но тупой это не различает." A health crate is fifty points
 *     and a rifle shot is twenty, and the dumb pig cannot tell which is the
 *     better of them. It does not need a rule: `NEAR_POINTS` is sized so
 *     that at the bottom of the scale the eye SWAMPS the arithmetic — sixty
 *     points at the trotters against a shot worth twenty — so the worth is
 *     in the sum and is not what decides.
 *
 *     **Taking it out of the sum ALTOGETHER was built and measured and it
 *     does not work**: with the worth gone the machine could not finish
 *     mission 1 at all — no verdict in 3600 simulated seconds against 402
 *     with it, thirty shots for three kills — because a brain that cannot
 *     tell a foe from a box has no reason to close on anything. Nearness
 *     that DOMINATES is play's rule; nearness ALONE is a pig that never
 *     finishes the battle.
 *   - "я б сделал своего рода рандом — тупой может и ящик взять, может и
 *     тупо стрельнуть." Nearness sets the ODDS; the misjudgment factor
 *     (`MISJUDGE`, rolled once a turn off the battle's own stream) is what
 *     turns them into an answer. Two things about equally near come out a
 *     toss, and the same world still answers the same way twice — which
 *     lockstep needs and a die would break.
 *
 * The bonus is `(1 − wits) · NEAR_POINTS / (1 + tiles / NEAR_HALF)`. An
 * option the price list KILLED (a blocked shot's 0, a doused lob) earns no
 * bonus — nearness must never resurrect the unplayable, and that is the one
 * thing the dumbest pig still tells apart. `[deliberate]` — play's dial.
 *
 * **BOTH NUMBERS WERE RESIZED 2026-08-25 off a play session, and the old ones
 * are why the eye did nothing.** Play: "второй свин побежал мимо двух которые
 * ближе, к третьему у которого хп поменьше — я ж говорил, просто ближайшего
 * тупой берёт, откуда у него мысли про добивания?" The log
 * (`_tmp/telemetry-2026-08-25T17-03-25.log`) says it was never a thought about
 * finishing anybody off — the kill bonus is `KILL_BONUS · wits`, under two
 * points at mission one — and it was not arithmetic either. It was that the
 * eye had no weight left at map range: GINGER's three grenade options scored
 * 28, 28 and 27, every foe about thirty tiles off across the bay, and
 * `60 / (1 + 30)` is under two points of separation between the nearest and
 * the furthest. What actually chose was `MISJUDGE`, whose spread at these wits
 * is ±72 per cent — a toss, over a field where nearness was noise.
 *
 * So the eye is sized against the SCORE SCALE rather than against nothing (a
 * shot is worth about twenty and a health crate fifty), and it FALLS OFF on
 * the map's own scale rather than the tile's: `NEAR_HALF` is the distance at
 * which the pull is halved, eight tiles, so an option ten tiles off still
 * outbids one thirty tiles off by fifty-odd points instead of by three. The
 * old `1 + tiles` had halved it at a single tile, which on a map fifty tiles
 * across meant every option outside spitting distance looked equally far.
 */
export const NEAR_POINTS = 240

/** Where the dumb eye's pull is HALVED, in tiles — the map's scale, not the
 * tile's (see NEAR_POINTS). `[deliberate]` — play's dial. */
export const NEAR_HALF = 8

/** How many refusals in a row before the grunt stops trying to close in. A
 * body steps aside, a wall does not, and one re-plan is what tells them
 * apart (play: "он не обходит свина, а толкается в него"). `[deliberate]`. */
export const REFUSALS_BEFORE_GROUNDED = 2

/** The nearest DRY ground, by ring search off the crow line: what a pig
 * with no business in the water swims for. An ocean with no shore in reach
 * is watched to its end. */
const shore = (world: AiWorld): Order => {
  const me = world.acting
  for (const radius of [250, 450, 700, 1000, 1400]) {
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * 2 * Math.PI
      const x = me.x + Math.sin(angle) * radius
      const z = me.z + Math.cos(angle) * radius
      if (!world.wet(x, z)) return { kind: 'walkTo', x, z }
    }
  }
  return { kind: 'watch' }
}

/** The friend most in the way of a shot from `at` toward `target`, or null
 * for a clear lane. Flat geometry: distance from the segment, 2D. */
const inTheWay = (
  at: { x: number; z: number },
  target: Seen,
  friends: Seen[]
): { across: number } | null => {
  const dx = target.x - at.x
  const dz = target.z - at.z
  const span = Math.hypot(dx, dz)
  if (span === 0) return null
  const ux = dx / span
  const uz = dz / span
  for (const friend of friends) {
    const along = (friend.x - at.x) * ux + (friend.z - at.z) * uz
    if (along <= 0 || along >= span) continue
    const across = (friend.x - at.x) * uz - (friend.z - at.z) * ux
    if (Math.abs(across) < FRIEND_CLEARANCE) return { across }
  }
  return null
}

/** Which plan an arm gave up: its kind, its skill and its target. */
const refusalKey = (option: Option): string =>
  `${option.kind}:${option.skill}:${option.target.id ?? `${option.target.x},${option.target.z}`}`

export function createGruntBrain(): Brain {
  /** Walking has been refused for good: stop trying to close in. */
  let grounded = false
  /** …and how many refusals it has taken so far this turn. */
  let refusals = 0
  /** The pitch has been set (or refused by the clamp): do not chase it. */
  let pitched = false
  /** The PLANNED press: seconds after the release the priced throw comes
   * down (the dry-run's own clock, wobble applied), or null for a throw
   * fired without a plan. */
  let press: number | null = null
  /** The last decision explained — telemetry's copy, never read back. */
  let thought: Thought | null = null
  /** This turn's misjudgments, one factor per (kind, skill) — rolled once,
   * held to the handover, so a bad judgment is a bad PLAN, not a wobble. */
  const judgments = new Map<string, number>()
  /** …and this turn's whims, one roll per (kind, skill) — the dumb end's
   * toss between workable weapons (WHIM_POINTS), held the same way. */
  const whims = new Map<string, number>()
  /** This turn's AIM ERROR (lib/game/aimError.ts): the exe's pushes on the
   * charge, the pitch and the bearing, rolled once for the skill they were
   * rolled for and held — a bearing that moved between decisions is a pig
   * re-turning forever. Null pushes for an unaimed weapon. */
  let error: { skill: number; push: AimPush | null } | null = null
  /** **THE TURN'S PLAN** (lib/game/plan.ts). Made once, dropped whole, never
   * edited. */
  let plan: Plan | null = null
  /** The crates whose walk found no path this turn — the plan given up for
   * the next (`ai/walk.md` § The turn, 0x4416E4), so no plan goes back to
   * one. */
  const tried = new Set<string>()
  /** The blows whose walk found no path, or whose target stood too high,
   * and the gun shots the aim's test flights refused — given up for the next
   * plan the same way. */
  const refused = new Set<string>()
  /** The plan whose gun shot the aim has tested: the solve runs once a plan
   * (lib/game/gunLine.ts). */
  let lined: Plan | null = null
  /** The arm's walk is behind this plan: the walk answers "there" at once
   * from then on (`[ai+0x43C]` below 0, `ai/walk.md` § The walk, step 1). */
  let armWalked = false
  /** …and the decision after it is the call the walk answered "there" on,
   * which a blow strikes on without facing first (0x444EF9). */
  let arrived = false
  /** A crate's arm has been there this turn: the plans after it are made
   * with every kind but the crates (the mask 0xFFBF, 0x445481). */
  let cratesOff = false
  /** **The side has been handed a crate** this turn: the brain's
   * `[ai+0x4E0]`, which the exe's crate code sets (0x4653F8, 0x4659F7). Set
   * in `decide` when a crate is gone from what the brain saw the decision
   * before: on its own turn only the acting pig collects
   * (lib/game/battle/driving.ts), and a crate leaves the ground only by
   * being collected (lib/game/scenery.ts). Cleared only by `reset()` at the
   * handover; the exe clears it at a fresh think (0x44454C), which nothing
   * reads while no crate is planned after the first
   * (docs/facts/computer-walk.md, #441). */
  let handed = false
  let lastCrates: { x: number; z: number }[] | null = null
  /** What the kit looked like when the plan was made — a pickup or a spent
   * slot is the pig CHANGING the world, and that re-opens the election. */
  let kitSign = ''
  /** The shot's walk is behind this plan, `[ai+0x47C]` (`ai/walk.md` § The
   * shot's walk): it walks once a plan, then aims and fires from wherever the
   * walk ended. */
  let shotWalked = false
  /** The turn is late and the plan was given up for it (`LATE_SECONDS`):
   * once a turn, and nothing more is done (lib/game/ai.ts). */
  let late = false
  /** **WHOM THE TURN IS FOR** (lib/game/targetPick.ts): the enemy list built
   * at the turn's first think, and the target the exe's picker took off it.
   * Held to the handover; the give-up moves it down the list. */
  let list: EnemyList | null = null
  let chosen: FieldPig | null = null
  /** The give-up has run the list out: nothing is left to go for. */
  let spent = false
  /** `[ai+0x4FC]`, the turn's re-think count, and where it last started
   * (lib/game/walkMemory.ts): null before the turn's first think. */
  let rethinks: RethinkCount | null = null
  /** **What the shot's walk remembers across turns** (lib/game/
   * walkMemory.ts): each side's last aimed bearing, the pig each pig last
   * dealt with, and the fallback spots taken. The battle's, so `reset` leaves
   * it. */
  const memory = createWalkMemory()

  // Passing takes the hands (SKIP TURN is fired like any skill), and
  // swimming hands are EMPTY — the engine strips them (lib/game/battle.ts)
  // — so a pass decided in the water becomes the swim out of it.
  const pass = (world: AiWorld): Order =>
    world.swimming ? shore(world) : passOrder(world.acting.holding)

  const signOf = (world: AiWorld): string =>
    world.acting.carrying.map((slot) => `${slot.skill}:${slot.amount}`).join(',')

  return {
    decide(world) {
      // The account of THIS decision, filled as the ladder runs: `say` stamps
      // which rung answered, the price list pours its candidates in below.
      const told: Thought = { rung: '?', candidates: [], chose: null }
      thought = told
      const say = (rung: string, order: Order): Order => {
        told.rung = rung
        return order
      }

      // `[ai+0x4E0]`: a crate gone since the last decision was handed to
      // this side (`handed` above).
      const now = world.crates.map((crate) => ({ x: crate.x, z: crate.z }))
      if (lastCrates !== null && lastCrates.some((one) => !now.some((crate) => crate.x === one.x && crate.z === one.z))) {
        handed = true
      }
      lastCrates = now

      // A REFUSAL is the world saying no. The first one drops the plan — the
      // ground is not what the route thought it was, or a body is standing
      // in it — and the second gives up on closing in altogether.
      if (world.previous === 'blocked') {
        refusals++
        plan = null
        if (refusals >= REFUSALS_BEFORE_GROUNDED) grounded = true
      }

      // IN THE WATER a non-swimmer has exactly one thought: THE SHORE.
      // Water kills it by degrees, the engine strips the weapon from
      // swimming hands, and pricing a kit mid-drowning is how a pig once
      // stood in the bay re-taking its grenade every second until it died
      // (the log is in the commit). A SWIMMER falls through: the water is
      // not killing it, so the plan below carries on — transit only, the
      // gate past the price list keeps the hands out of it.
      if (world.swimming && !world.swims) return say('shore', shore(world))

      // A grenade of OURS is in the air or rolling: the fire key is the
      // detonator now, and timing it is the whole decision. Set it off the
      // moment it stops, or the moment it rolls inside the CORE of a foe —
      // full damage, no reason to let it roll away again. Otherwise watch.
      if (world.thrown !== null) {
        const thrown = world.thrown
        // **THE DETONATION WINDOW IS THE WITS DIAL.** Play's spec, whole:
        // "нажимать взрыв — тупёж это плохо, надо в радиусе свина нажимать;
        // тупняк только насколько далеко — на самом краю, что единичку
        // снесёт, или в центре; чем тупее, тем ближе к краю." So everybody
        // presses inside the blast's own radius of a foe — the dumbest the
        // moment it grazes the RIM (a point or two), the sharpest not until
        // the CORE (full damage). A grenade that never comes near anybody
        // is still set off the moment it rests, at every level.
        const trigger = BLAST_CORE + (thrown.rim - BLAST_CORE) * (1 - world.wits)
        const near = world.foes.some(
          (foe) => Math.hypot(foe.x - thrown.x, foe.z - thrown.z) <= trigger
        )
        // THE PLAN, not the sensors (play: "траектория уже должна быть у
        // мозга и он точно должен знать когда нажать"): the dry run that
        // priced the throw already flew it, so the press is a CLOCK — the
        // planned flight, wobble applied, plus PRESS_GRACE — with the
        // near-a-foe window still allowed to fire it early. The sensors
        // (`resting`, SETTLED) stay only for a throw that never carried a
        // plan.
        const due =
          press !== null
            ? thrown.age >= press + PRESS_GRACE
            : thrown.resting || thrown.speed < SETTLED
        return due || near
          ? say('detonate', { kind: 'fire' })
          : say('fuse', { kind: 'watch' })
      }

      const me = world.acting

      // A charge of OURS is armed in the ground: BE SOMEWHERE ELSE. Run out
      // of its rim — away from it, or straight backwards when it lies at
      // our own feet (the pig plants facing its target; backwards is away
      // from both). The turn was hurried to four seconds by the planting
      // (lib/game/spend.ts); this is what they are for.
      if (world.planted !== null) {
        const charge = world.planted
        const away = Math.hypot(me.x - charge.x, me.z - charge.z)
        if (away >= FLEE_CLEAR) return say('fled', { kind: 'watch' })
        const dirX = away < 1 ? -Math.sin(me.heading) : (me.x - charge.x) / away
        const dirZ = away < 1 ? -Math.cos(me.heading) : (me.z - charge.z) / away
        const corners = world.route({
          x: charge.x + dirX * FLEE_CLEAR,
          z: charge.z + dirZ * FLEE_CLEAR
        })
        const next = corners?.find(
          (corner) => Math.hypot(corner.x - me.x, corner.z - me.z) > GRID_STEP / 2
        )
        return say('flee', next ? { kind: 'walkTo', x: next.x, z: next.z } : { kind: 'watch' })
      }

      // **LATE IN THE TURN, THE PLAN IS GIVEN UP.** `[exe]` With 500 hundredths
      // or less left (800 inside a vehicle or a building) and nothing in the
      // air, the computer drops what it was doing, once a turn, for a re-think
      // that lists only heals of its own side (`ai/walk.md` § The turn,
      // 0x44165C..0x4416B7). This brain prices no heal yet (docs/ai.md), so
      // what is left of the turn is nothing.
      if (late || lateInTurn(world.timeLeft, me.inside !== null)) {
        late = true
        plan = null
        return say('late', { kind: 'watch' })
      }

      // The brain's own reading of a score (see MISJUDGE): wide at the
      // bottom of the wits scale, the truth at the top.
      const spread = MISJUDGE * (1 - world.wits)
      const judge = (one: Option): number => {
        const key = `${one.kind}:${one.skill}`
        let factor = judgments.get(key)
        if (factor === undefined) {
          factor = 1 + spread * (2 * world.roll() - 1)
          judgments.set(key, factor)
        }
        // The dumb eye (NEAR_POINTS above): the nearest thing pulls the
        // judgment toward itself, harder the lower the wits — and not at
        // all for an option the price list already killed.
        //
        // **HOW FAR IS WHAT THE LEGS PAY**, not what the crow flies: the
        // greater of the walk to the mark and the line to the target itself.
        // Play watched a pig cross half a map for a crate past every enemy
        // ("второй свин побежал через пол карты за ящиком — мимо всех
        // врагов"), and the log says why — the crate was 31 tiles off in a
        // straight line and NINETY-NINE round the bay (`walk 50855, legs
        // 23`), so by the crow's line it looked about as near as the foes.
        // The line to the target is still in it, because a foe you can shoot
        // from where you stand costs no walk at all and must still read as
        // near or far.
        const away = Math.max(
          Math.hypot(one.target.x - me.x, one.target.z - me.z),
          Number.isFinite(one.walk) ? one.walk : 0
        )
        const near =
          one.score <= 0 ? 0 : ((1 - world.wits) * NEAR_POINTS) / (1 + away / TILE_STEP / NEAR_HALF)
        // The WHIM (WHIM_POINTS above): a playable option's believed worth
        // slides from the estimate to a flat toss as the wits fall — the
        // reflex end grabs whatever weapon comes to snout. A killed option
        // (score ≤ 0) keeps its misjudged self and stays unelectable.
        let whim = whims.get(key)
        if (whim === undefined) {
          whim = world.roll()
          whims.set(key, whim)
        }
        one.believed =
          one.score <= 0
            ? one.score * factor
            : world.wits * one.score * factor + (1 - world.wits) * WHIM_POINTS * whim
        // **THE MISJUDGMENT IS ABOUT THE VALUE, NEVER ABOUT THE DISTANCE** —
        // which is why the eye is ADDED to the misjudged score instead of
        // being misjudged with it. A three-year-old cannot tell fifty points
        // from twenty; it can tell what is under its nose. With the eye
        // inside the product a generous factor multiplied the nearness too,
        // and that is exactly what play watched: NOBBY judged a grenade at a
        // foe seven tiles off 257 and a rifle at one HALF A TILE away 227,
        // because the grenade's roll came up 1.7 and scaled its 121 points of
        // nearness with it (`_tmp/telemetry-2026-08-25T18-16-01.log`). Added
        // instead, the near foe wins 227 to 172 — and the toss still decides
        // between things that are equally near, which is what it was for.
        one.judged = one.believed + near
        return one.judged
      }

      // **THE TARGET, the exe's pick at the turn's first think** (lib/game/
      // targetPick.ts; `ai/walk-choice.md` § The opening target): the enemy
      // list is built from where the pig stands, and the picker's four stages
      // choose one enemy off it.
      const self = world.field.find((pig) => pig.id === me.id)
      if (self === undefined) return say('pass-unlisted', pass(world))
      /** The picker 0x448F70(pig, 0) on the turn's list. */
      const pickOff = (enemies: EnemyList): FieldPig | null => {
        const pick = pickTarget({
          field: world.field,
          me: self,
          list: enemies,
          carrying: me.carrying,
          players: world.players,
          head: false
        })
        return pick === null ? null : pick.target
      }
      if (list === null) {
        list = enemyList(world.field, self)
        chosen = pickOff(list)
      }

      // **AT THE CRATE** — kind 0x40's arm (lib/game/crateWalk.ts): its walk
      // done, it is there, and it takes a new target off the picker
      // (0x448F70(pig, 0), 0x44544B) and thinks again with every kind but the
      // crates (0xFFBF, 0x445481). Asked before the plan is weighed, because a
      // pickup changes the kit and a collected crate leaves the errand behind
      // it, and either would drop the plan before its arm saw it was there.
      const crateOf = (one: Plan): Option | null =>
        one.errand ?? (one.option.kind === 'crate' ? one.option : null)
      const crateThere = (enemies: EnemyList): void => {
        chosen = pickOff(enemies)
        // `[pig+0x7C]` = 1 and `[pig+0x80]` the new target (0x445454,
        // 0x445464; lib/game/walkMemory.ts).
        memory.dealt.set(me.id, chosen === null ? null : chosen.id)
        cratesOff = true
        plan = null
      }
      if (plan !== null && crateOf(plan) !== null && armWalked) crateThere(list)

      // **THE PLAN.** Kept while the world it was made about still stands;
      // a pickup or a spent slot is the pig having CHANGED that world, and
      // re-opens the election on the kit it now holds.
      const sign = signOf(world)
      if (kitSign !== sign) {
        plan = null
        kitSign = sign
      }
      if (plan !== null && !stillStands(plan, world)) plan = null
      if (plan === null) {
        // What the turn has given up stays out of every plan after it.
        const out: LeftOut = {
          crate: (crate) => cratesOff || tried.has(`${crate.x},${crate.z}`),
          blow: (option) => refused.has(refusalKey(option))
        }
        // On the target, and failing it **the give-up's next target**: the
        // next entry of the same list, nearest first, the target given up
        // passed over (0x449FC0, `ai/inside.md` § A failed plan, and the
        // give-up). A target this brain can make no plan on — or one gone
        // from the field — is given up; the list spent, the pig passes.
        // A medic's FRIEND is one: this brain prices no heal (docs/ai.md), and
        // the exe answers a think that lists nothing for a friend with the
        // head (0x4418CD..0x44190B), which is the give-up's first pull too.
        // With no enemy to pick at all (every one hidden), the think still
        // lists what needs no target: a crate.
        // Every listing is a think: the turn's first, or a re-think
        // (`[ai+0x4FC]`, lib/game/walkMemory.ts).
        if (chosen === null && !spent) {
          rethinks = rethought(rethinks, me)
          plan = makePlan(world, null, judge, (one) => told.candidates.push(one), out)
        }
        while (chosen !== null && plan === null) {
          const wanted: FieldPig = chosen
          const aim = world.foes.find((foe) => foe.id === wanted.id)
          if (aim !== undefined) {
            rethinks = rethought(rethinks, me)
            plan = makePlan(world, aim, judge, (one) => told.candidates.push(one), out)
          }
          if (plan === null) {
            chosen = giveUp(list, wanted.id)
            spent = chosen === null
          }
        }
        shotWalked = false
        armWalked = false
        arrived = false
      } else {
        // The plan HOLDS, and `candidates` stays EMPTY on purpose: the price
        // list is what a turn spends its time on, and re-running it to fill
        // a log is the bill the plan was made to stop paying. The kit line
        // was written the decision the plan was made.
        told.held = true
      }
      told.chose = plan?.option ?? null
      if (plan === null) {
        // SKIP TURN with the list run out: `[pig+0x80]` is the target the
        // give-up left, no one (0x44183F, 0x44A023).
        memory.dealt.set(me.id, null)
        return say('pass-nothing', pass(world))
      }

      const option = plan.option
      const target = option.target
      const dx = target.x - me.x
      const dz = target.z - me.z
      const distance = Math.hypot(dx, dz)

      // **A SHOT WALKS THE EXE'S WAY** (lib/game/shotWalk.ts): not to the
      // mark the price list found, but to the first of the exe's choosers to
      // answer — the line of the side's last shot, the map script's spot, the
      // lob's spot or the advance, the class's own — and then it fires from
      // wherever the walk ended.
      const shot = option.kind === 'gun' || option.kind === 'lob'
      told.plan = {
        goal: plan.goal,
        walk: plan.errand ? plan.errand.walk : plan.option.walk,
        errand: plan.errand !== null,
        cells: plan.cells
      }

      // The walk to shoot comes first, wet or dry: the exe's walk wades where
      // its search let it (`ai/path-search.md`, the 0x4000 cells).
      const crate = crateOf(plan)
      if (shot && crate === null && !shotWalked) {
        shotWalked = true
        if (walksToShoot(world)) {
          const engine = me.fallback
          const walk = shotWalk(world, target, option.skill, {
            aimed: memory.aimed.get(self.side) ?? null,
            count: rethinks === null ? 0 : rethinks.count,
            dealt: dealtBy(memory, me.id),
            fallback: fallbackNow(engine, memory.taken.get(me.id))
          })
          // The map script's chooser took the spot (0x44851C..0x448525).
          if (walk.fallback.ended === -1) memory.taken.set(me.id, engine.ended)
          if (walk.order !== null) return say('walk-to-shoot', walk.order)
        }
      }

      // **A CRATE, kind 0x40** (lib/game/crateWalk.ts) — the price list's
      // errand on the way to a blow is a crate plan of its own here: the walk
      // to it with radius 20 (0x445434), the pickup on the way (lib/game/
      // scenery.ts), and its "there" above. With the side already handed a
      // crate it is there without walking (`[ai+0x4E0]`, 0x4453DD). No path
      // is −2: the crate is given up for the next plan.
      if (crate !== null) {
        if (handed) {
          crateThere(list)
          return say('crate-there', { kind: 'watch' })
        }
        armWalked = true
        const order = crateWalk(world, crate.target)
        if (order !== null) return say('walk-to-crate', order)
        tried.add(`${crate.target.x},${crate.target.z}`)
        plan = null
        return say('crate-no-path', { kind: 'watch' })
      }

      /** −2 from an arm: the plan given up for the next. */
      const dropPlan = (rung: string): Order => {
        refused.add(refusalKey(option))
        plan = null
        return say(rung, { kind: 'watch' })
      }

      // **A BLOW, kind 2** (lib/game/blowWalk.ts): 300 or more off the target
      // the arm walks to it, radius 200, once a plan (0x444EB7..0x444EDD).
      const blow = option.kind === 'melee'
      if (blow && !armWalked && blowWalks(me, target)) {
        armWalked = true
        arrived = true
        const order = blowWalk(world, target)
        if (order !== null) return say('walk-to-strike', order)
        return dropPlan('blow-no-path')
      }

      // A SWIMMER with no walk to make: nothing is done IN the water — the
      // hands are empty and the engine keeps them so — so it makes for the
      // shore. Play's rule: "в воде делать нечего — максимум сократить путь."
      if (world.swimming) return say('shore', shore(world))

      if (blow) {
        // Nearer than 300 it turns to face the target, and facing is there
        // (0x448860, 0x444EEB); farther, past its walk, the walk answers
        // "there" at once, and on the call the walk answered it the arm is
        // there without facing (0x444EF9).
        const there = arrived || blowWalks(me, target)
        arrived = false
        const bearing = Math.atan2(dx, dz)
        if (!there && Math.abs(shortest(bearing - me.heading)) > FACING) {
          return say('face', { kind: 'turnTo', heading: bearing })
        }
        // There: a target more than 300 apart in height is given up for the
        // next plan (0x444F65..0x444F73); otherwise the skill in hand
        // (0x444F82..0x444F96), then the blow (0x444FA5..0x444FB8).
        if (blowTooHigh(me, target)) return dropPlan('blow-too-high')
        if (me.holding !== option.skill) return say('hold', { kind: 'hold', skill: option.skill })
        return say('strike', { kind: 'fire' })
      }

      // Only a GUN's shot travels the flat line a friend can stand in; a lob
      // clears heads (and its blast already paid for whoever it lands near).
      const friend = option.kind === 'gun' ? inTheWay(me, target, world.friends) : null

      // A friend in the way with nowhere to step is a pass — and it is asked
      // BEFORE the hands: asked after, a grounded pig flip-flopped forever
      // between taking the option's weapon and taking SKIP TURN to pass
      // (measured: 249 hold decisions in one battle, rifle-skip-rifle-skip).
      // A shot is fired from where the walk left it, in reach or not
      // (`ai/walk.md` § The shot's walk, 0x447D48..0x447D81).
      if (friend !== null && grounded) return say('pass-hopeless', pass(world))

      if (me.holding !== option.skill) return say('hold', { kind: 'hold', skill: option.skill })

      // PLANTING happens where the pig already stands: press, and the flee
      // above takes over next decision.
      if (option.kind === 'plant') return say('plant', { kind: 'fire' })

      if (friend !== null) {
        // Step off the line the OTHER way from where the friend leans.
        const ux = dx / distance
        const uz = dz / distance
        const side = -Math.sign(friend.across) * SIDE_STEP
        return say('sidestep', { kind: 'walkTo', x: me.x + uz * side, z: me.z - ux * side })
      }

      // **THE AIM'S TEST OF A GUN SHOT** (lib/game/gunLine.ts;
      // `ai/aim-solver.md`): the solver aims a gun straight at the target's
      // body at full charge and flies it twice unseen; when either flight
      // fails, the kind-1 arm answers −2 (0x445C93..0x445C9A) and the plan is
      // dropped for the next (`ai/walk.md` § The turn, 0x4416E4). Once a plan,
      // from where the walk left the pig. A gun whose margin is not read
      // (`groundMargin`) is not tested.
      if (option.kind === 'gun' && lined !== plan) {
        lined = plan
        if (gunLineClear(world, option.skill, me, target) === false) return dropPlan('gun-no-line')
      }

      // THE AIM ERROR, the exe's (lib/game/aimError.ts; `ai/aim-error.md`
      // § 0x446DF0): an AIMED weapon's charge, pitch and bearing are each
      // pushed off the solved aim by a divisor of the shooter's tier, the
      // sides, the range and the map id. Rolled once for the skill.
      if (error === null || error.skill !== option.skill) {
        error = {
          skill: option.skill,
          push: isAimed(option.skill)
            ? aimPushes(
                aimDivisor({
                  skill: option.skill,
                  rank: me.rank,
                  players: world.players,
                  range: exeRange(me, target),
                  mapId: world.mapId
                }),
                world.roll
              )
            : null
        }
      }
      const push = error.push
      const bearing =
        Math.atan2(dx, dz) + (push === null ? 0 : (push.bearing / AIM_UNITS) * 2 * Math.PI)
      // …which the aim leaves in `[ai+0x116]`, the side's, in the solver's
      // measure: a quarter turn less the heading (0x41585F, 0x446F85..
      // 0x4470E0; lib/game/walkMemory.ts).
      memory.aimed.set(self.side, solverBearing(me, target) - (push === null ? 0 : push.bearing))
      if (Math.abs(shortest(bearing - me.heading)) > FACING) {
        return say('turn', { kind: 'turnTo', heading: bearing })
      }

      // The pitch: Y-DOWN, so standing ABOVE the target means my y is the
      // smaller and the barrel goes DOWN — atan2 of the drop over the reach,
      // in the aim's own 4096-a-turn units — for a GUN; a lob's is the
      // come-up the price list solved its charge at, 45° unless it tuned one
      // (evaluate.ts, TUNE_PITCH_WITS), and for the MORTAR the come-up IS the
      // range. The error's push goes on top. Once.
      if ((option.kind === 'gun' || option.kind === 'lob') && !pitched) {
        const solved =
          option.kind === 'gun'
            ? Math.round((Math.atan2(me.y - target.y, distance) / (2 * Math.PI)) * AIM_UNITS)
            : (option.aim ?? AIM_LOB)
        const wanted = solved + (push === null ? 0 : push.pitch)
        if (Math.abs(wanted - me.aim) > PITCH_WITHIN) {
          pitched = true
          return say('pitch', { kind: 'aimTo', angle: wanted })
        }
      }
      if (option.charge === undefined) return say('fire', { kind: 'fire' })
      // The solved gauge, pushed — in the gauge's own units of 0xFFF, where
      // the exe's clamp works (lib/game/aimError.ts, `pushedCharge`).
      const solvedCharge = option.charge * GAUGE_FULL
      const charge =
        push === null ? solvedCharge : pushedCharge(Math.round(solvedCharge), push.charge)
      // A lob's press is PLANNED here, before the button goes down: the
      // dry-run's flight, stretched as the charge was — time of flight scales
      // with the launch speed, so the push is accounted once, not sensed later.
      if (option.kind === 'lob' && option.flight !== undefined) {
        press = option.flight * (solvedCharge > 0 ? charge / solvedCharge : 1)
      }
      return say('fire', { kind: 'fire', charge: charge / GAUGE_FULL })
    },
    explain: () => thought,
    reset() {
      grounded = false
      refusals = 0
      pitched = false
      press = null
      thought = null
      judgments.clear()
      whims.clear()
      error = null
      plan = null
      tried.clear()
      refused.clear()
      lined = null
      armWalked = false
      arrived = false
      cratesOff = false
      handed = false
      lastCrates = null
      kitSign = ''
      shotWalked = false
      late = false
      list = null
      chosen = null
      spent = false
      rethinks = null
    }
  }
}
