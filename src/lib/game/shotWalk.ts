// THE COMPUTER'S WALK TO SHOOT — whether a pig that means to shoot walks
// first, where to, and the walk that takes it there (`ai/walk.md` § The
// shot's walk: 0x445820 and 0x447A50, § The choosers).
//
// A pig walks to shoot only from outside a building, once a plan, and never
// as a GUNNER, BOMBARDIER or PYROTECH on foot in a game of one player. Where
// to is the first of the exe's choosers to answer, in the exe's order:
//
// 1. the line of the side's last shot (lib/game/shotLine.ts), always first;
// 2. the map script's fallback spot (lib/game/fallbackSpot.ts), which in a
//    game of one player also puts its own spot in place of the line's;
// 3. within 4096 of the target, a lobbed shot's spot (lib/game/lobSpot.ts),
//    and any other shot is fired from where the pig stands;
// 4. farther, the advance a third of the way to the target for a pig in a
//    vehicle or after the target it last dealt with (not a medic); else, on
//    an odd re-think count, the line again, and on an even one the class's
//    chooser: the advance, the high ground (lib/game/highGround.ts), the line
//    or the advance by the skill or the pig's health.
//
// The walk 0x444920 takes it there with radius 1. The pig then turns to face
// the target and fires — from wherever the walk ended, whether it arrived,
// stalled, or found no path at all — unless the walk took the map script's
// point: then it thinks again instead (lib/game/scriptPoint.ts).
//
// The same order of choosers is the walk of a plan out of a building or a
// vehicle (lib/game/leaveWalk.ts), whose record names the mount left, not the
// target: the advance goes to that and the search leaves it unringed
// (`ai/executor-arms.md` § 0x447A50 for kinds 0x100, 0x400 and 0x10000).
//
// Pure: the brain's world and the walk's memory in, an order or nothing out.

import type { AiWorld, FieldPig, Seen } from './ai'
import type { Order } from './orders'
import type { PathObject, SearchKeep } from './pathSearch'
import { pigKeep } from './pathSearch'
import type { Fallback } from './fallbackSpot'
import { fallbackSpot } from './fallbackSpot'
import { exeDistance } from './targetPick'
import { thirdOfTheWay } from './thirdOfTheWay'
import { isLobbed, lobSpot } from './lobSpot'
import { highGround } from './highGround'
import { shotLine } from './shotLine'
import { firstBearing } from './walkPatch'
import { exeBodyY } from './aiGround'
import { walkOrder } from './walkOrder'
import { SKILL } from './skills'

/** Within this of its target a shot that is not lobbed is fired from where
 * the pig stands, and a lobbed one takes the lob's spot (0x1000, the test
 * 0x447C02..0x447C0B; the advance's own 0x447E76). */
export const SHOT_RANGE = 0x1000

/** The walk's radius for a walk to shoot (0x447D0D..0x447D41). */
export const SHOT_RADIUS = 1

/** The ranks of the heavy-weapons family: GUNNER, BOMBARDIER, PYROTECH
 * (`[pig+0x19C]` 1..3, 0x44586F..0x4458A7). */
const HEAVY = new Set([1, 2, 3])

/** The healing skills, 52 HEALING HANDS, 17 MEDIC DART and 33 MEDICINE BALL
 * (0x447BAF..0x447BC3). */
const HEALING = new Set<number>([SKILL.HEALING_HANDS, SKILL.MEDIC_DART, SKILL.MEDICINE_BALL])

/** Under this much health, in points, a hero walks off the line rather than
 * advancing (`cmp 0x32`, 0x447CDE; the health is `[pig+0x4C]` >> 7,
 * 0x447A75..0x447A81). */
const HERO_LOW = 50

/** Which chooser the class table at 0x447D90 gives each rank, by the bytes
 * at 0x447DAC: 0..7 the advance (cases 0..2, 0x447CF1), 8..10 the high
 * ground (case 3, 0x447CC0), 11..13 the medics' (case 4, 0x447CCA), 14..16
 * the heroes' (case 5, 0x447CDE). */
enum ClassChooser {
  Advance,
  HighGround,
  Medic,
  Hero
}

const classChooser = (rank: FieldPig['rank']): ClassChooser => {
  if (rank <= 7) return ClassChooser.Advance
  if (rank <= 10) return ClassChooser.HighGround
  if (rank <= 13) return ClassChooser.Medic
  return ClassChooser.Hero
}

/** The medic family, ranks 11..13, whom the first test passes over
 * (0x447C46..0x447C4E). */
const isMedic = (rank: FieldPig['rank']): boolean => rank >= 11 && rank <= 13

/**
 * **Whether this shot may walk first** — 0x445B53..0x445B70: not from inside
 * a building, and not by the heavy-weapons family on foot in a game of one
 * player (`[0x5206F0]` = 1: the campaign and a one-player skirmish).
 */
export function walksToShoot(world: AiWorld): boolean {
  const me = world.acting
  if (me.inside !== null && me.inside.mount === 'building') return false
  return !(HEAVY.has(me.rank) && me.inside === null && world.players === 1)
}

/** 0x4A8800 from the acting pig to its target (lib/game/targetPick.ts,
 * `exeDistance`). */
export const distanceTo = (world: AiWorld, target: Seen): number => exeDistance(world.acting, target)

/**
 * **The advance: 0x447DC0** (`ai/walk.md` § The choosers). A path to the
 * record's `+8` itself, (4, 1) then (3, 0), that never in its own way: the
 * search's keep is it (0x447EA0). One leg: the point a third of the way from
 * the pig, `target − (target − pig) × 2 × ⅓` (0x447EE8..0x447F35); more: the
 * waypoint ⌊2n/3⌋ counted from the target (0x447F4A..0x447F81); none: the
 * nearest point the search came (0x447F98..0x447FB4). It answers a point in
 * all three. Its own test of 4096 first is `shotPoint`'s.
 */
export function advancePoint(
  paths: PathObject,
  from: { x: number; z: number },
  target: { x: number; z: number },
  keep: SearchKeep
): { x: number; z: number } {
  const goal = { x: Math.trunc(target.x), z: Math.trunc(target.z) }
  const pig = { x: Math.trunc(from.x), z: Math.trunc(from.z) }
  return thirdOfTheWay(paths, pig, goal, keep)
}

/**
 * **What a walk of 0x447A50 is for, besides the controller's target**: the
 * record's `+8`, which the advance goes to (0x447E17, 0x447E88..0x447EA6),
 * and `[ai+0x108]`, the searches' keep. A shot's are its target; a plan out of
 * a building or a vehicle names the mount left, the keep its arm wrote
 * (`ai/executor-arms.md` § 0x447A50 for kinds 0x100, 0x400 and 0x10000).
 * `goal` null is a mount destroyed since the think (lib/game/leaveWalk.ts).
 */
export interface WalkRecord {
  goal: { x: number; y: number; z: number } | null
  keep: SearchKeep
}

/** What the order of the choosers reads besides the world (lib/game/
 * walkMemory.ts). */
export interface ShotMemory {
  /** `[ai+0x116]`, the bearing the side last aimed on, or null before its
   * first aim of the battle. */
  aimed: number | null
  /** `[ai+0x4FC]`, the turn's re-think count. */
  count: number
  /** `[pig+0x80]`, the pig the acting one last dealt with, or null for no
   * one. */
  dealt: FieldPig['id'] | null
  /** `[pig+0x1F0..0x1F8]`, the acting pig's fallback state. */
  fallback: Fallback
}

/** Where the walk to shoot ends, or null for none, the fallback state the
 * map script's chooser leaves, and its answer. */
export interface ShotChoice {
  point: { x: number; z: number } | null
  fallback: Fallback
  /** 0x448440's answer, which 0x447BDB writes into `[ai+0x4F8]` on every
   * call (lib/game/scriptPoint.ts). */
  scriptPoint: boolean
}

/** The walk of 0x447A50 as an order (`shotWalk`). */
export interface ShotWalk extends ShotChoice {
  order: Order | null
}

/**
 * **The order of the choosers, 0x447B6A..0x447D07.** `[ai+0x462]` is set by
 * the first that answers true, and the point is what the last to write it
 * left in `[ai+0x464]`, `[ai+0x468]`; none chosen is "arrived", and the shot
 * is fired from where the pig stands (0x447D07). `target` is the
 * controller's `[ai+0x3C4]`, `skill` the record's; `record` is a shot's own
 * target unless the walk is for another record.
 */
export function shotPoint(
  world: AiWorld,
  target: Seen,
  skill: number,
  memory: ShotMemory,
  record: WalkRecord = { goal: target, keep: pigKeep(target) }
): ShotChoice {
  const me = world.acting
  const keep = record.keep
  // `[ai+0x116]` before the side's first aim: a word the exe never wrote,
  // which the walk's patch reads as the bearing to the target
  // (lib/game/walkPatch.ts).
  const bearing = memory.aimed ?? firstBearing(world.patches, me, target)
  const line = (): { found: boolean; point: { x: number; z: number } } =>
    shotLine(world.pathObject(), world.cells(), me, bearing, memory.count, keep, world.roll)

  // 1. The line of the last shot, always first (0x447B7D).
  const first = line()
  let chosen = first.found
  // 2. The map script's point (0x447BD4), which writes its own spot over the
  // line's in a game of one player whatever it answers (0x448493..0x4484B6).
  const spot = fallbackSpot(
    world.pathObject(),
    memory.fallback,
    me.health,
    me.maxHealth,
    world.players,
    world.handovers,
    first.point
  )
  const fallback = spot.state
  // Its answer, written into `[ai+0x4F8]` whatever it is (0x447BDB).
  const scriptPoint = spot.answer
  if (spot.answer) chosen = true
  if (chosen) return { point: spot.point, fallback, scriptPoint }

  // 3. The range test (0x447BF8..0x447C0B): within 4096 only a lobbed skill
  // has a spot (0x447C0D..0x447C22), and any other chooses nothing (0x447CFF).
  if (distanceTo(world, target) < SHOT_RANGE) {
    if (!isLobbed(skill)) return { point: null, fallback, scriptPoint }
    const inVehicle = me.inside !== null && me.inside.mount === 'vehicle'
    return {
      point: lobSpot(world.pathObject(), world.cells(), me, target, skill, inVehicle, world.roll),
      fallback,
      scriptPoint
    }
  }

  // 4. Beyond 4096, the first test (0x447C2C..0x447C87): `[pig+0x7C]` is 1
  // here every time, 0x448570 having just set it (0x448844), so its odd arm,
  // the advance, is taken whenever the target is the pig this one last dealt
  // with and it is not a medic, or it sits in a vehicle.
  const advance = (): ShotChoice => {
    const goal = record.goal
    // The advance's own test: false within 4096 of the record's `+8`
    // (0x447E69..0x447E85), never met by a shot, which comes here only beyond
    // 4096 of its target. A mount destroyed since the think: lib/game/
    // leaveWalk.ts.
    if (goal === null || exeDistance(me, goal) < SHOT_RANGE) return { point: null, fallback, scriptPoint }
    return { point: advancePoint(world.pathObject(), me, goal, keep), fallback, scriptPoint }
  }
  const same = memory.dealt !== null && memory.dealt === (target.id ?? null) && !isMedic(me.rank)
  if (same || (me.inside !== null && me.inside.mount === 'vehicle')) return advance()
  // …else an odd re-think count takes the line again (0x447C8C..0x447CA5)…
  const again = (): ShotChoice => {
    const next = line()
    return { point: next.found ? next.point : null, fallback, scriptPoint }
  }
  if (memory.count % 2 !== 0) return again()
  // …and an even one the class's chooser (0x447CAC..0x447CF4).
  switch (classChooser(me.rank)) {
    case ClassChooser.Advance:
      return advance()
    case ClassChooser.HighGround: {
      const pig = { x: Math.trunc(me.x), y: exeBodyY(me.y), z: Math.trunc(me.z) }
      return { point: highGround(world.pathObject(), world.cells(), pig, keep), fallback, scriptPoint }
    }
    case ClassChooser.Medic:
      return HEALING.has(skill) ? advance() : again()
    case ClassChooser.Hero:
      return Math.trunc(me.health) < HERO_LOW ? again() : advance()
  }
}

/**
 * **The walk to shoot, as an order**: the chosen point, and the walk's own
 * search to it (0x444A00..0x444A14: `0x44A170(x, z, [ai+0x108], 4, 1)`).
 * Null when nothing is chosen (0x447D07: "arrived") or that search finds no
 * path — the walk answers −2 — and the shot is fired from where the pig
 * stands (0x447D48..0x447D81). `point` is the one chosen, whether or not the
 * search finds a path to it.
 */
export function shotWalk(
  world: AiWorld,
  target: Seen,
  skill: number,
  memory: ShotMemory,
  record: WalkRecord = { goal: target, keep: pigKeep(target) }
): ShotWalk {
  const choice = shotPoint(world, target, skill, memory, record)
  const point = choice.point
  return { ...choice, order: point === null ? null : walkOrder(world, point, SHOT_RADIUS, record.keep, null) }
}
