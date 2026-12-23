// PHASE 002 (domain) — the GRUNT brain. Pure, no Electron.
//
// A brain is a function: world in, one order out (lib/game/grunt.ts). So the
// spec is a set of small worlds and the order each one deserves — no engine,
// no clock, no pig. The guns the worlds carry are the engine's own, and
// every range and damage below is computed from its tables
// (lib/game/projectile.ts) rather than written down, so a rebalance cannot
// rot this file.

import { test, expect } from '@playwright/test'

import { createGruntBrain, SIDE_STEP, FRIEND_CLEARANCE } from '../src/lib/game/grunt'
import { lobFrom } from '../src/lib/game/lobSolver'
import { PILLBOX } from '../src/lib/game/targetPick'
import { RETHINK_NO_TARGET } from '../src/lib/game/exeFault'
import { Kind } from '../src/lib/game/lister'
import { rowDamage } from '../src/lib/game/shotPrice'
import { BLAST_CORE } from '../src/lib/game/grenade'
import type { AiWorld, FieldPig, MountFact, Seen } from '../src/lib/game/ai'
import type { Order } from '../src/lib/game/orders'
import type { Outcome } from '../src/lib/game/actuator'
import { TurnBit } from '../src/lib/game/stepBack'
import type { FireAim } from '../src/lib/game/fireStep'
import { SKILL } from '../src/lib/game/skills'
import { UNLIMITED } from '../src/lib/game/inventory'
import { damageOf, projectileOf, rangeOf } from '../src/lib/game/projectile'
import { GRID_OFFSET, buildGrid } from '../src/lib/game/searchGrid'
import { createPathObject } from '../src/lib/game/pathSearch'
import type { PathObject } from '../src/lib/game/pathSearch'
import { stillClock } from '../src/lib/game/searchClock'
import type { SearchClock } from '../src/lib/game/searchClock'
import { PIG_CORNER } from '../src/lib/game/searchMarks'
import { SHOT_RANGE } from '../src/lib/game/shotWalk'
import type { MapCells } from '../src/lib/game/mapCells'
import type { Obstacle } from '../src/lib/game/obstacles'
import { AIM_UNITS } from '../src/lib/game/aim'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { mapId } from '../src/lib/game/missions'
import { NO_FALLBACK } from '../src/lib/game/fallbackSpot'
import type { Fallback } from '../src/lib/game/fallbackSpot'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { Patches } from '../src/lib/game/patches'
import { barrelHinge, barrelOf } from '../src/lib/game/barrel'
import { bodyPoint } from '../src/lib/game/aiGround'
import { boundsFor } from '../src/lib/game/walkPatch'
import { PilotPhase } from '../src/lib/game/jetpack'
import { thinkList } from '../src/lib/game/plan'
import { BUILDING_NEAR } from '../src/lib/game/scriptPoint'

/** The walk's patch on (lib/game/walkPatch.ts): the worlds below pin the
 * walk the exe would take were its search allowed to run, unless a test
 * plays the shipped core. */
const WALK_PATCH: Patches = { ...SHIPPED_PATCHES, walk: true }

/** The computer's path object on an OPEN FIELD round the acting pig: no
 * tile flags, no objects, nobody ringed — the exe's own grid build and
 * search (lib/game/searchGrid.ts, lib/game/pathSearch.ts) with nothing to go
 * round. */
const openField = (
  rank: number,
  players: number,
  at: { x: number; z: number },
  tiles: (tx: number, tz: number) => number = () => 0,
  clock: SearchClock = stillClock,
  patches: Patches = WALK_PATCH
): PathObject => {
  const start = { x: at.x + GRID_OFFSET, z: at.z + GRID_OFFSET }
  const grid = buildGrid(tiles, [], { ...start, y: 0, size: PIG_CORNER, rank, inVehicle: false }, players)
  return createPathObject(grid, start, () => [], clock, boundsFor(patches))
}

/** The map's cells, unless a test says otherwise: every tile a WALL (bit 7
 * of the flag byte). No direction round a target is open, so the lob's spot
 * chooses nothing and a lob within 4096 is thrown from where the pig stands
 * (lib/game/lobSpot.ts) — what the throw specs below are about. The path
 * search's grid is the open field all the same: only the lob reads these. */
const WALLED: MapCells = { flags: () => 0x80, height: () => 0 }

/** …and the open field's own: dry, open, flat. */
const OPEN_CELLS: MapCells = { flags: () => 0, height: () => 0 }

const RANGE = rangeOf(projectileOf(SKILL.RIFLE)!)

/** Where a foe stands unless a test says otherwise: in the rifle's reach and
 * inside 4096 — near enough that a shot is fired from where the pig stands,
 * with no walk first (lib/game/shotWalk.ts, `SHOT_RANGE`). */
const NEAR = SHOT_RANGE - 96

const foe = (over: Partial<Seen> = {}): Seen => ({ x: 0, y: 0, z: NEAR, health: 50, ...over })

/** The ids the world hands its foes and friends, in their order, where a
 * test names none. */
const FOE_IDS = 100
const FRIEND_IDS = 200

/** 50 points of a 100-point ceiling: not under 30%, so a pig with no spot of
 * its own does not take the map script's chooser (0x4484BD..0x4484D8). The
 * acting pig's ceiling unless a test says otherwise. */
const HALF_HEALTH = 100

/** 50 points of a 500-point ceiling: under 30%, so the map script's chooser
 * takes the point the line of the last shot left, and answers whether a path
 * leads there (0x4484BD..0x4484D8, 0x448547..0x448557); and under a quarter,
 * so a tent is worth having (`ai/scorer-arms.md` § Kind 0x80). */
const LOW_HEALTH = 500

type Seated = NonNullable<AiWorld['acting']['inside']>
type SeatIn = Omit<Seated, 'hinge'> & { hinge?: Seated['hinge'] }

/** Where the barrel of the mount round a pig at `at` is hung (exe:
 * objects/barrels.md, 0x43E85E..0x43E916): its level middle a body's height
 * over the ground, turned the pig's way. */
const seatHinge = (inside: SeatIn, at: { x: number; z: number }, heading: number): Seated['hinge'] => {
  const row = barrelOf(inside.mount, inside.kind)
  return row === null ? null : barrelHinge({ x: at.x, y: -160, z: at.z }, heading - Math.PI / 2, row, { pitch: 0, roll: 0 })
}

const world = (over: {
  holding?: number | null
  carrying?: { skill: number; amount: number }[]
  heading?: number
  aim?: number
  foes?: Seen[]
  friends?: Seen[]
  /** The friends' ceiling in points: their health, at full, unless a test
   * hurts them. */
  friendCeiling?: number
  previous?: Outcome | null
  thrown?: AiWorld['thrown']
  /** `[game+0x519]`: a planted charge's wait, down unless a test raises it. */
  chargeWait?: boolean
  /** `[game+0x536]`: nobody has called an air strike unless a test says so. */
  airCalled?: boolean
  /** The jetpack's hold on the acting pig, and the battle clock in hundredths. */
  jet?: AiWorld['jet']
  hundredths?: number
  crates?: AiWorld['crates']
  bursts?: AiWorld['bursts']
  wet?: AiWorld['wet']
  swimming?: boolean
  /** The acting pig's clip is a swim's, 5, 6 or 0x4A (0x470160): never unless a
   * test says so. */
  swimClip?: boolean
  swims?: boolean
  /** The pig is on its way home, state 2: never unless a test says so. */
  goingHome?: boolean
  wits?: number
  roll?: AiWorld['roll']
  timeLeft?: number
  /** The acting pig's ceiling in points, its health being 50: `HALF_HEALTH`
   * unless a test says otherwise. */
  maxHealth?: number
  rank?: number
  players?: number
  mapId?: number
  /** `[ai+0x509]`: the first lap unless a test plays the second. */
  secondLap?: boolean
  /** The seat; its barrel's hinge is `seatHinge`'s unless a test hangs it. */
  inside?: SeatIn | null
  cells?: MapCells
  /** The collision world's boxes: none unless a test stands one on the field. */
  solids?: readonly Obstacle[]
  /** Where the acting pig stands: the origin unless a test moves it. */
  at?: { x: number; z: number }
  /** The path search's tile flags, open ground unless a test walls some. */
  tiles?: (tx: number, tz: number) => number
  /** The clock the path search's budget runs on: the still one unless a
   * test runs it out (lib/game/searchClock.ts). */
  clock?: SearchClock
  /** The acting pig's fallback state as the engine keeps it: none unless a
   * test gives one (lib/game/fallbackSpot.ts). */
  fallback?: Fallback
  /** `[game+0x40C]`: the battle's first turn unless a test says otherwise. */
  handovers?: number
  /** The patches on: the walk's unless a test plays the shipped core. */
  patches?: Patches
  /** `Pig::MayAct` (lib/game/ai.ts): free to act unless a test holds it. */
  mayAct?: boolean
  /** The buildings and vehicles on the map: none unless a test stands one. */
  mounts?: AiWorld['mounts']
  /** The acting pig's door scan: nothing in reach unless a test says so. */
  doors?: AiWorld['doors']
}): AiWorld => {
  const patches = over.patches ?? WALK_PATCH
  const at = over.at ?? { x: 0, z: 0 }
  // Every pig named, the way the battle names them, and the PIG LIST the
  // target pick walks (lib/game/targetPick.ts): the acting pig, its friends,
  // then its foes, each a grunt at full health on foot.
  const foes = (over.foes ?? [foe()]).map((one, at) => ({ id: FOE_IDS + at, ...one }))
  const friends = (over.friends ?? []).map((one, at) => ({ id: FRIEND_IDS + at, ...one }))
  const listed = (one: Seen & { id: number }, side: number): FieldPig => ({
    id: one.id,
    x: one.x,
    y: one.y,
    z: one.z,
    side,
    nation: side,
    rank: 0,
    health: one.health,
    maxHealth: one.health,
    inside: null,
    hidden: false,
    poisoned: false,
    frozen: false,
    mad: false,
    feetDown: true,
    swimming: false,
    kills: 0,
    dealt: 0
  })
  return ({
  timeLeft: over.timeLeft ?? 45,
  wits: over.wits ?? 0,
  mapId: over.mapId ?? 0,
  secondLap: over.secondLap ?? false,
  patches,
  // 0.5 is the NEUTRAL roll unless a test rigs one.
  roll: over.roll ?? (() => 0.5),
  previous: over.previous ?? null,
  // `Pig::MayAct`: a pig free to act unless a test holds it.
  mayAct: over.mayAct ?? true,
  acting: {
    id: 0,
    x: at.x,
    y: 0,
    z: at.z,
    heading: over.heading ?? 0,
    aim: over.aim ?? 0,
    health: 50,
    maxHealth: over.maxHealth ?? HALF_HEALTH,
    // A healthy grunt's stride, 64 × 13 / 16 (lib/game/computerWalk.ts).
    walkStep: 52,
    rank: over.rank ?? 0,
    inside:
      over.inside === undefined || over.inside === null
        ? null
        : { hinge: seatHinge(over.inside, at, over.heading ?? 0), ...over.inside },
    holding: over.holding ?? null,
    carrying: over.carrying ?? [{ skill: SKILL.RIFLE, amount: UNLIMITED }],
    fallback: over.fallback ?? NO_FALLBACK
  },
  handovers: over.handovers ?? 0,
  round: 0,
  centre: false,
  foes,
  friends,
  field: [
    {
      ...listed({ id: 0, x: at.x, y: 0, z: at.z, health: 50 }, 0),
      swimming: over.swimClip ?? false,
      rank: over.rank ?? 0,
      maxHealth: over.maxHealth ?? HALF_HEALTH,
      inside: over.inside === undefined || over.inside === null ? null : { mount: over.inside.mount, kind: over.inside.kind }
    },
    ...friends.map((one) => ({ ...listed(one, 0), maxHealth: over.friendCeiling ?? one.health })),
    ...foes.map((one) => listed(one, 1))
  ],
  // No pig is off the map unless a test takes one off (`dying` below).
  gone: [],
  wet: over.wet ?? (() => false),
  swimming: over.swimming ?? false,
  goingHome: over.goingHome ?? false,
  swims: over.swims ?? false,
  players: over.players ?? 1,
  // One per decision, the way the exe builds one per think.
  pathObject: (() => {
    let paths: PathObject | null = null
    return () => {
      if (paths === null) paths = openField(over.rank ?? 0, over.players ?? 1, at, over.tiles, over.clock, patches)
      return paths
    }
  })(),
  cells: () => over.cells ?? WALLED,
  // No box stands on the field: a gun line meets only the pigs (lib/game/gunLine.ts).
  solids: () => over.solids ?? [],
  thrown: over.thrown ?? null,
  chargeWait: over.chargeWait ?? false,
  airCalled: over.airCalled ?? false,
  jet: over.jet ?? null,
  clock: over.hundredths ?? 0,
  crates: over.crates ?? [],
  bursts: over.bursts ?? 0,
  pathField: { pigs: [], decoys: [], built: [], mines: [], loose: [] },
  mounts: (() => {
    const mounts = over.mounts ?? []
    const inside = over.inside ?? null
    // The mount the pig sits in is on the map, whole: what the scorer reads of
    // its seat (lib/game/plan.ts).
    if (inside === null || mounts.some((one) => one.id === inside.id)) return mounts
    return [
      ...mounts,
      {
        id: inside.id,
        mount: inside.mount,
        kind: inside.kind,
        x: at.x,
        y: 0,
        z: at.z,
        radius: 300,
        health: 100 * 128,
        magazine: inside.magazine,
        room: 2,
        aboard: 1,
        holder: 0
      }
    ]
  })(),
  doors: over.doors ?? { building: null, vehicle: null }
})
}

/**
 * The first decision past the walk to shoot, the walk ended where it began
 * (`afterWalk` below): the fire the hands carry out frame by frame
 * (lib/game/fireStep.ts, unit/computerFire.spec.ts).
 */
const handsTo = (brain: ReturnType<typeof createGruntBrain>, over: Parameters<typeof world>[0]): Order => {
  for (let step = 0; step < 3; step++) {
    const order = brain.decide(world(over))
    if (!walkedToShoot(brain)) return order
  }
  throw new Error('the hands never got past walking')
}

/** The skill a fire order fires, or the order's kind for any other. */
const shot = (order: Order): number | Order['kind'] => (order.kind === 'shoot' ? order.aim.skill : order.kind)

/** Whether the brain's last order was the walk to shoot. */
const walkedToShoot = (brain: ReturnType<typeof createGruntBrain>): boolean => {
  const told = brain.explain === undefined ? null : brain.explain()
  return told !== null && told.rung === 'walk-to-shoot'
}

/**
 * **One decision with the walk to shoot behind it.** A plan that may walk
 * tries the shot's choosers first, and in an open field the first of them,
 * the line of the side's last shot, finds its path (exe: ai/walk.md § The
 * shot's walk, 0x447B7D; lib/game/shotWalk.ts): the plan's first order is
 * that walk. The specs of what comes after it take the walk as ended where it
 * began, stalled; the shot is then fired from wherever the walk ended
 * (0x447D48..0x447D81), and the next decision is the shot's.
 */
const afterWalk = (brain: ReturnType<typeof createGruntBrain>, at: AiWorld): Order => {
  const order = brain.decide(at)
  return walkedToShoot(brain) ? brain.decide(at) : order
}

/**
 * **The search grid with the line of the last shot's goal walled off.** For a
 * pig at the origin and a target up +z, the line's point is (−3134, 7568) on
 * a roll of 0.5 and (3134, 7568) on a roll of 0 (lib/game/shotLine.ts: the
 * bearing 1024 turned 256 either way, 12288 along it, two thirds of each
 * axis), tiles (25, 46) and (38, 46), and at a re-think count of 1
 * (−3982, 5959) and (3982, 5959), tiles (24, 43) and (39, 43); with the map's
 * cells open the line stops there. Walling those tiles and their neighbours
 * in the path search's grid leaves the line with no path (0x448836..0x44884F
 * answers false), so the specs below reach the choosers after it. The
 * fallback spot is left untaken by a pig at half its health (`HALF_HEALTH`).
 */
const LINE_WALLED = (tx: number, tz: number): number =>
  tz >= 42 && tz <= 47 && ((tx >= 23 && tx <= 26) || (tx >= 37 && tx <= 40)) ? 0x80 : 0

/** Where a computer's walk ends and with what radius — or, for any other
 * order, its kind. */
const walkEnd = (order: Order): { end: { x: number; z: number }; radius: number } | Order['kind'] =>
  order.kind === 'walkPath' ? { end: order.points[order.points.length - 1], radius: order.radius } : order.kind

test('no gun is the stub game: SKIP TURN in hand, then the pass', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ carrying: [] }))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  // exe: ai/late-drop.md § An empty list, 0x44A11B..0x44A154 — FIRE once more
  // than 100 hundredths have passed since the stamp.
  expect(brain.decide(world({ carrying: [], holding: SKILL.SKIP_TURN, hundredths: 101 }))).toEqual({ kind: 'fire' })
})

test('no foes left is a pass too', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ foes: [] }))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
})

test('#595 R1: a SCOUT, SNIPER or SPY on foot that gives up asks for 55 HIDE and presses FIRE a second later', { tag: '@nodata' }, () => {
  for (const rank of [8, 9, 10]) {
    const brain = createGruntBrain()
    // exe: ai/late-drop.md § An empty list, 0x44A0CE..0x44A0ED — the class
    // `[pig+0x19C]` from 8 to 10 and `[pig+0x170]` clear: 0x37020000, 55 HIDE,
    // with the clock stamped (0x44A0F2).
    expect(brain.decide(world({ foes: [], rank, hundredths: 1000 })), `class ${rank}`).toEqual({ kind: 'hold', skill: SKILL.HIDE })
    expect(brain.explain?.()?.rung).toBe('pass-nothing')
    // exe: 0x44A11B..0x44A12C — with 55 in hand nothing until MORE than 0x64
    // hundredths have passed since the stamp…
    expect(brain.decide(world({ foes: [], rank, holding: SKILL.HIDE, hundredths: 1100 }))).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('pass-wait')
    // …and `Pig::MayAct` 0x467A10 agrees (0x44A12E..0x44A138)…
    expect(brain.decide(world({ foes: [], rank, holding: SKILL.HIDE, hundredths: 1101, mayAct: false }))).toEqual({ kind: 'watch' })
    // …then FIRE (0x44A13A..0x44A154; ai/inside.md § A failed plan, and the
    // give-up, step 4).
    expect(brain.decide(world({ foes: [], rank, holding: SKILL.HIDE, hundredths: 1101 }))).toEqual({ kind: 'fire' })
    expect(brain.explain?.()?.rung).toBe('pass-nothing')
  }
})

test('#595 R1: the late drop\'s give-up HIDEs a SPY on foot too', { tag: '@nodata' }, () => {
  // The scene of R2 below (#441): a foe 40000 off, nothing listed late.
  const scene = { ...FAR, foes: [foe({ z: 40000 })], rank: 10 }
  const brain = createGruntBrain()
  brain.decide(world({ ...scene, timeLeft: 30 }))
  expect(brain.decide(world({ ...scene, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
  // exe: ai/late-drop.md § An empty list — the give-up 0x449FC0(1) asks for
  // 55 HIDE for classes 8..10 on foot (0x44A0C1..0x44A118).
  expect(brain.decide(world({ ...scene, timeLeft: 5 }))).toEqual({ kind: 'hold', skill: SKILL.HIDE })
})

test('#595 R2: any other class, and a SCOUT, SNIPER or SPY inside, gives up with 65 SKIP TURN', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md § An empty list, 0x44A0CE..0x44A10F — a class under 8
  // or over 10 asks for 0x41020000, 65 SKIP TURN.
  for (const rank of [0, 7, 11, 16]) {
    expect(createGruntBrain().decide(world({ foes: [], rank })), `class ${rank}`).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  }
  // exe: 0x449FE3..0x449FE5, 0x44A0DE — `[pig+0x170]` set, inside, is 65 for
  // classes 8..10 as well. A BIG_GUN with its target within 2560 lists
  // nothing (#456 R1 below).
  const gun = { id: 50, mount: 'building' as const, kind: 1, magazine: [{ skill: 39, amount: 1 }] }
  for (const rank of [8, 9, 10]) {
    const brain = createGruntBrain()
    expect(brain.decide(world({ inside: gun, carrying: [], rank, foes: [foe({ z: 0xa00 })] })), `class ${rank}`).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
    expect(brain.decide(world({ inside: gun, carrying: [], rank, foes: [foe({ z: 0xa00 })], holding: SKILL.SKIP_TURN, hundredths: 101 }))).toEqual({ kind: 'fire' })
  }
})

test('past the walk the plan’s gun is fired — taken in hand by the fire itself', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 3 — the weapon is asked for by the fire, facing
  // (0x448CC8), so nothing in hand is no rung of its own.
  const brain = createGruntBrain()
  expect(shot(afterWalk(brain, world({})))).toBe(SKILL.RIFLE)
})

test('too far, the line walled off: the walk to shoot goes a third of the way along the path', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const distant = foe({ z: 9000 })
  const scene = { holding: SKILL.RIFLE, foes: [distant], cells: OPEN_CELLS, tiles: LINE_WALLED, maxHealth: HALF_HEALTH }
  const order = brain.decide(world(scene))
  // exe: ai/walk.md § The shot's walk — the line of the last shot finds no
  // path (0x447B7D), the map's point is not taken (0x447BD4), the target is
  // beyond 4096, and a grunt (class 0) on the turn's first think takes the
  // class table's advance (0x447CAC..0x447CF4).
  // exe: ai/walk.md § The choosers, 0x447DC0 — a path of one leg (the open
  // field's straight line, 0x463683) gives `target − (target − pig) × 2 × ⅓`
  // (0x447EE8..0x447F35, the float 1/3 at 0x4BC6EC): 9000 − 6000. The walk's
  // own search to it is the straight line again, from the pig itself, and the
  // radius of a walk to shoot is 1 (0x447D0D..0x447D41).
  expect(order).toEqual({
    kind: 'walkPath',
    points: [
      { x: 0, z: 0 },
      { x: 0, z: 3000 }
    ],
    radius: 1,
    step: 52,
    door: null,
    frames: null
  })
  // Walked, the shot is fired from wherever the walk ended — out of the
  // rifle's reach or not (0x447D48..0x447D81): no second walk this plan.
  expect(brain.decide(world({ ...scene, previous: 'done' })).kind).toBe('shoot')
})

test('within 4096, the line walled off, the shot is fired from where the pig stands', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The shot's walk, the range test 0x447C02..0x447C0B —
  // once the line and the map's point have answered false, any shot that is
  // not lobbed at a target within 0x1000 chooses no point.
  const walled = { holding: SKILL.RIFLE, cells: OPEN_CELLS, tiles: LINE_WALLED, maxHealth: HALF_HEALTH }
  expect(createGruntBrain().decide(world({ ...walled, foes: [foe({ z: SHOT_RANGE - 1 })] })).kind).toBe('shoot')
  expect(createGruntBrain().decide(world({ ...walled, foes: [foe({ z: SHOT_RANGE + 1 })] })).kind).toBe(
    'walkPath'
  )
  // exe: 0x447B7D — the line comes first, before the range test: with its
  // goal open the pig walks even at a target within 4096.
  expect(
    createGruntBrain().decide(world({ holding: SKILL.RIFLE, cells: OPEN_CELLS, foes: [foe({ z: SHOT_RANGE - 1 })] }))
      .kind
  ).toBe('walkPath')
})

test('the heavy-weapons family never walks to shoot in a game of one player', { tag: '@nodata' }, () => {
  const distant = [foe({ z: 9000 })]
  // exe: ai/walk.md § The shot's walk, the flag at 0x44586F..0x4458A7 —
  // ranks 1..3 (GUNNER, BOMBARDIER, PYROTECH) on foot with [0x5206F0] = 1.
  for (const rank of [1, 2, 3]) {
    expect(createGruntBrain().decide(world({ holding: SKILL.RIFLE, rank, foes: distant })).kind).toBe('shoot')
    // …and in a game of two they walk like anybody.
    expect(
      createGruntBrain().decide(world({ holding: SKILL.RIFLE, rank, players: 2, foes: distant })).kind
    ).toBe('walkPath')
  }
  // A grunt (0) and a commando (4) walk in the campaign.
  for (const rank of [0, 4]) {
    expect(createGruntBrain().decide(world({ holding: SKILL.RIFLE, rank, foes: distant })).kind).toBe(
      'walkPath'
    )
  }
})

test('from inside a building a shot never walks, and is the building’s own round', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The shot's walk — `[pig+0x2EC]` not 4 (0x445B53).
  // exe: ai/inside.md § What the lister offers a pig inside — kind 1 lists
  // the building's cells with an amount, never the pig's own slots
  // (0x441FF1..0x442072): a PILLBOX's 45.
  const pillbox = { id: 9, mount: 'building' as const, kind: PILLBOX, magazine: [{ skill: 45, amount: 3 }] }
  const order = createGruntBrain().decide(world({ holding: 45, inside: pillbox, foes: [foe({ z: 9000 })] }))
  expect(order.kind).toBe('shoot')
  // …so with the magazine empty the rifle in its own kit is not offered, and
  // what is left is getting out: a PILLBOX with no cell holding an amount is
  // +1000 (exe: ai/scorer-arms.md § Kind 0x100, 0x4433B1..0x4433DD), and with
  // nothing in hand the pig asks for 61 (#501; ai/executor-arms.md § The
  // arms, 0x445175).
  const empty = createGruntBrain()
  expect(empty.decide(world({ inside: { ...pillbox, magazine: [] }, foes: [foe({ z: 9000 })] }))).toEqual({
    kind: 'door',
    skill: 61
  })
  expect(empty.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.OutOfBuilding, 1000]])
})

/** The late drop's scene: a foe 9000 up the axis, the line of the last shot
 * walled off, so the turn's plan is a walk to shoot (the walk spec above). */
const FAR = { foes: [foe({ z: 9000 })], cells: OPEN_CELLS, tiles: LINE_WALLED, maxHealth: HALF_HEALTH }

/** (50 − d / 512) × 100 at 9000: 9000 / 512 is 17 to zero
 * (exe: ai/late-drop.md, 0x443F39..0x443F59). */
const NEAR_9000 = (50 - 17) * 100

/** The kinds, skills and prices of the last decision's list. */
const standList = (brain: ReturnType<typeof createGruntBrain>): { kind: number; skill: number; price: number }[] =>
  (brain.explain?.()?.candidates ?? []).map(({ kind, skill, price }) => ({ kind, skill, price }))

test('R1: WHEN 5 s or less are left with nothing in hand THEN whatever plan it has is dropped', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...FAR, timeLeft: 30 })).kind).toBe('walkPath')
  expect(brain.lateDroppable()).toBe(true)
  // A hundredth over 5 s the plan goes on: the walk was walked, the shot is next.
  expect(brain.decide(world({ ...FAR, timeLeft: 5.01, previous: 'done' })).kind).toBe('shoot')
  // exe: ai/late-drop.md § The gate, 0x44165C..0x4416B2 — 500 hundredths or
  // less left, no drop since the last re-think, FIRE not pressed
  // (0x441693), nothing in hand (0x44169B), not swimming (0x470160): the
  // re-think with 0x20000 (0x4416B4..0x4416BF), the latch set (0x4416C4) and
  // the step answers nothing (0x4416CB).
  const late = createGruntBrain()
  late.decide(world({ ...FAR, timeLeft: 30 }))
  expect(late.decide(world({ ...FAR, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(late.explain?.()?.rung).toBe('late')
  // exe: 0x443F19..0x443F59 — the rifle at 9000: a quarter of its row and
  // (50 − 17) × 100; not lobbed.
  expect(standList(late)).toEqual([{ kind: Kind.Stand, skill: SKILL.RIFLE, price: Math.trunc(rowDamage(SKILL.RIFLE) / 4) + NEAR_9000 }])
  expect(late.lateDroppable(), 'the latch').toBe(false)
})

test('R1: the gate stays shut with something in hand, in the water or with FIRE pressed', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md § The gate — `[game+0x458]` not 0 (0x44169B).
  const holding = createGruntBrain()
  holding.decide(world({ ...FAR, timeLeft: 30 }))
  holding.decide(world({ ...FAR, timeLeft: 5, holding: SKILL.RIFLE }))
  expect(holding.explain?.()?.rung).not.toBe('late')
  // exe: 0x4416A3..0x4416B2 — the clip 5, 6 or 0x4A: a swimmer swimming.
  const swimming = createGruntBrain()
  swimming.decide(world({ ...FAR, timeLeft: 30, swims: true }))
  swimming.decide(world({ ...FAR, timeLeft: 5, swims: true, swimming: true }))
  expect(swimming.explain?.()?.rung).not.toBe('late')
  // exe: 0x441693 — `[ai+0x45C]`, FIRE pressed for the plan: shut until a
  // re-think's reset (0x444409). The fire counts it for an aimed weapon when
  // it lets go (ai/fire.md § 6, 0x448E5A): a grenade's fire carried out to
  // its end.
  const fired = createGruntBrain()
  const lob = { carrying: [{ skill: SKILL.GRENADE, amount: 3 }], foes: [foe({ z: 3000 })] }
  expect(shot(handsTo(fired, lob))).toBe(SKILL.GRENADE)
  expect(fired.lateDroppable(), 'not pressed yet').toBe(true)
  expect(fired.decide(world({ ...lob, previous: 'done' }))).toEqual({ kind: 'watch' })
  expect(fired.explain?.()?.rung).toBe('second-press')
  expect(fired.lateDroppable()).toBe(false)
  fired.decide(world({ ...lob, timeLeft: 5 }))
  expect(fired.explain?.()?.rung).not.toBe('late')
})

test('R1: inside a building or a vehicle the drop comes at 8 s', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md § The gate, 0x44165C..0x441689 — + 0x12C when
  // `[pig+0x170]` is set: 800 hundredths.
  const pillbox = { id: 9, mount: 'building' as const, kind: PILLBOX, magazine: [{ skill: 45, amount: 3 }] }
  const scene = { inside: pillbox, foes: [foe({ z: 9000 })] }
  const early = createGruntBrain()
  early.decide(world({ ...scene, timeLeft: 30 }))
  early.decide(world({ ...scene, timeLeft: 8.01 }))
  expect(early.explain?.()?.rung).not.toBe('late')
  const late = createGruntBrain()
  late.decide(world({ ...scene, timeLeft: 30 }))
  expect(late.decide(world({ ...scene, timeLeft: 8 }))).toEqual({ kind: 'watch' })
  expect(late.explain?.()?.rung).toBe('late')
  // exe: ai/late-drop.md § What it lists — inside, each cell of the
  // magazine; 45 is not lobbed.
  expect(standList(late)).toEqual([{ kind: Kind.Stand, skill: 45, price: Math.trunc(rowDamage(45) / 4) + NEAR_9000 }])
  // On foot, 8 s left is not late.
  const foot = createGruntBrain()
  foot.decide(world({ ...FAR, timeLeft: 30 }))
  foot.decide(world({ ...FAR, timeLeft: 8, previous: 'done' }))
  expect(foot.explain?.()?.rung).not.toBe('late')
})

test('R1: WHEN it has re-thought THEN the drop can happen again in the same turn', { tag: '@nodata' }, () => {
  const pillbox = { id: 9, mount: 'building' as const, kind: PILLBOX, magazine: [{ skill: 45, amount: 3 }] }
  const brain = createGruntBrain()
  brain.decide(world({ inside: pillbox, foes: [foe({ z: 9000 })], timeLeft: 30 }))
  brain.decide(world({ inside: pillbox, foes: [foe({ z: 9000 })], timeLeft: 8 }))
  expect(brain.explain?.()?.rung).toBe('late')
  // Dropped, the latch holds the gate shut for the plan the drop made.
  expect(brain.lateDroppable()).toBe(false)
  // exe: ai/late-drop.md § A list — on foot with a round of 39..49 the arm
  // re-thinks with 0x20000 (0x445578..0x445592): the PILLBOX's 45, the pig
  // now out of it. That re-think lists the rifle of its own kit.
  expect(brain.decide(world({ foes: [foe({ z: 9000 })], timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('stand-again')
  expect(standList(brain)).toEqual([{ kind: Kind.Stand, skill: SKILL.RIFLE, price: Math.trunc(rowDamage(SKILL.RIFLE) / 4) + NEAR_9000 }])
  // exe: ai/late-drop.md § The latch — its reset cleared `[ai+0x494]`
  // (0x44444D), so the next step drops that plan too.
  expect(brain.lateDroppable()).toBe(true)
  expect(brain.decide(world({ foes: [foe({ z: 9000 })], timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
})

test('R2: WHEN the target is an enemy THEN the best-priced shot is fired from where the pig stands', { tag: '@nodata' }, () => {
  const kit = [
    { skill: SKILL.RIFLE, amount: UNLIMITED },
    { skill: SKILL.GRENADE, amount: 3 }
  ]
  const brain = createGruntBrain()
  brain.decide(world({ ...FAR, carrying: kit, timeLeft: 30 }))
  expect(brain.decide(world({ ...FAR, carrying: kit, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  // exe: ai/late-drop.md § What it lists, and the price — the grenade is
  // lobbed, +1000 (0x443F13), its row 0xF00 / 4; the rifle its row / 4; the
  // list highest first (0x4419BA..0x4419C9).
  expect(standList(brain)).toEqual([
    { kind: Kind.Stand, skill: SKILL.GRENADE, price: 1000 + 0xf00 / 4 + NEAR_9000 },
    { kind: Kind.Stand, skill: SKILL.RIFLE, price: Math.trunc(rowDamage(SKILL.RIFLE) / 4) + NEAR_9000 }
  ])
  // exe: ai/late-drop.md § A list: the plan that runs — the arm 0x4454A0
  // never walks: it aims from where the pig stands and fires (0x44580F).
  expect(shot(brain.decide(world({ ...FAR, carrying: kit, timeLeft: 4 })))).toBe(SKILL.GRENADE)
})

test('R2: WHEN nothing can be listed THEN the turn is skipped', { tag: '@nodata' }, () => {
  // A foe 40000 off: the rifle's walking shot is priced, its shot from where
  // the pig stands is not — (50 − 78) × 100 takes it under 0
  // (exe: ai/late-drop.md, 0x443F39..0x443F85).
  const scene = { ...FAR, foes: [foe({ z: 40000 })] }
  const brain = createGruntBrain()
  brain.decide(world({ ...scene, timeLeft: 30 }))
  expect(brain.decide(world({ ...scene, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
  expect(standList(brain)).toEqual([])
  // exe: ai/late-drop.md § An empty list — an enemy target: the give-up
  // 0x449FC0(1), whose request for 65 SKIP TURN comes on the next step
  // (0x44155A..0x44156E).
  expect(brain.decide(world({ ...scene, timeLeft: 5 }))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  // exe: 0x44A11B..0x44A154 — FIRE once more than 100 hundredths have passed.
  expect(brain.decide(world({ ...scene, timeLeft: 4, holding: SKILL.SKIP_TURN, hundredths: 101 }))).toEqual({ kind: 'fire' })
})

test('the give-up with its list spent re-thinks on the head with 0x20000, once', { tag: '@nodata' }, () => {
  // A pig in a PILLBOX whose one round (a rifle's, the fixture's) cannot
  // make the aim's test flight past a wall: the kind-1 plan answers −2.
  const wall: Obstacle = {
    id: 1, x: 0, z: 2093, top: -200, bottom: 0, halfX: 100, halfZ: 50, turn: 0, sloped: false
  }
  const pillbox = { id: 9, mount: 'building' as const, kind: PILLBOX, magazine: [{ skill: SKILL.RIFLE, amount: 3 }] }
  const scene = { inside: pillbox, carrying: [], foes: [foe({ z: 3000 })], solids: [wall], holding: SKILL.RIFLE }
  const brain = createGruntBrain()
  expect(brain.decide(world(scene))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
  // exe: ai/inside.md § A failed plan, and the give-up — in a building the
  // give-up runs at once (0x44178F); no next target (0x44A01C), no slot of
  // 19..34 (0x44A990), so the head becomes the target and a re-think with
  // 0x20000 runs (0x44A092..0x44A0B5): the same round from where it sits.
  expect(standList(brain).map(({ kind, skill }) => ({ kind, skill }))).toEqual([{ kind: Kind.Stand, skill: SKILL.RIFLE }])
  // That plan fails the same test; the plan last dropped was of kind
  // 0x20000 (0x44A092), so the give-up skips.
  expect(brain.decide(world(scene))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
  expect(brain.decide(world(scene))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  // exe: 0x44A042..0x44A067 — inside with a slot of 19..34 that has an
  // amount it re-thinks with 0x100 instead, to get out (#501; the plan the
  // spec of #501 below carries out).
  const lobbing = createGruntBrain()
  const heavy = { ...scene, carrying: [{ skill: SKILL.GRENADE, amount: 1 }] }
  lobbing.decide(world(heavy))
  expect(lobbing.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.OutOfBuilding])
})

/** The bearing `[ai+0x116]` a fire order turns to, 0..0xFFF. */
const bearingOf = (order: Order): number | Order['kind'] => (order.kind === 'shoot' ? order.aim.bearing : order.kind)

test('the fire carries the solver’s bearing, in the exe’s yaw', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The straight branch, 0x41585F — the bearing to the
  // target in 4096ths, masked (ai/aim-error.md, 0x446D6B): a foe square to the
  // RIGHT (+x) is yaw 0, one straight ahead (+z) a quarter, 1024 (the exe's
  // yaw goes the other way round from the heading, lib/game/targeting.ts).
  const brain = createGruntBrain()
  expect(bearingOf(afterWalk(brain, world({ holding: SKILL.RIFLE, foes: [foe({ x: NEAR, z: 0 })] })))).toBe(0)
  expect(bearingOf(afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE })))).toBe(1024)
})

test('R2: a gun shot the aim’s test flight cannot make is given up for the next plan', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § For an unaimed weapon — a box standing on the
  // line at its 7th frame end (z 7 × 299 = 2093), in the shooter's 3 × 3
  // cells, stops the second flight short of √(d² − 256²) (0x41588F..
  // 0x4158C6); the kind-1 arm answers −2 (0x445C93..0x445C9A) and the turn
  // drops the plan for the next (ai/walk.md § The turn, 0x4416E4).
  const wall: Obstacle = {
    id: 1, x: 0, z: 2093, top: -200, bottom: 0, halfX: 100, halfZ: 50, turn: 0, sloped: false
  }
  const blocked = world({ holding: SKILL.RIFLE, foes: [foe({ z: 3000 })], solids: [wall] })
  const brain = createGruntBrain()
  expect(afterWalk(brain, blocked)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
  // With the rifle the only weapon the list is run out: the first time in a
  // turn the pig thinks again on its target with kind 0x10000 alone
  // (ai/walk.md § The turn, 0x441798), the target once more (#594's specs).
  // exe: ai/scorer-arms.md § Kinds 0x10000 and 0x20000, 0x443E1C..0x443E21 —
  // a flat 10000.
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.Target, 10000]])
  // The same shot with nothing on the line is fired.
  const clear = world({ holding: SKILL.RIFLE, foes: [foe({ z: 3000 })] })
  expect(shot(afterWalk(createGruntBrain(), clear))).toBe(SKILL.RIFLE)
})

test('of two foes the NEARER one is the target when the pay is even', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // 3500 out: the aim's test flight's frame ends 11 and 12 (3289, 3588)
  // fall 211 short of him and 88 past, both outside his box's 80 along the
  // line (unit/gunLine.spec.ts), so the shot is taken. At 0.4 of the range
  // one lands on the box's near side and the shot is declined.
  const near = foe({ x: 3500, z: 0 })
  const far = foe()
  // Same health, same worth — the grunt fires on the near one, down +x.
  expect(bearingOf(afterWalk(brain, world({ holding: SKILL.RIFLE, foes: [far, near] })))).toBe(0)
})

test('WHOM IT GOES FOR is the exe pick, at every wits: a grunt takes the nearest, not the one a shot would finish', { tag: '@nodata' }, () => {
  // The target is the exe's pick (lib/game/targetPick.ts). A
  // GRUNT with an enemy inside 4144 takes the list's head, the nearest
  // measured flat (exe: ai/walk-choice.md, 0x449007 → 0x449480; the order
  // 0x44A500) — even with a dying foe straight ahead that one rifle shot
  // would finish. So it turns to the side to face the healthy one, sharp or
  // dull.
  const nearHealthy = foe({ x: RANGE * 0.3, z: 0, health: 120 })
  const aheadDying = foe({ health: Math.min(1, damageOf(SKILL.RIFLE)) })
  for (const wits of [0, 1]) {
    const order = afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, wits, foes: [nearHealthy, aheadDying] }))
    expect(bearingOf(order)).toBe(0)
  }
})

test('a foe two tiles off is shot from where the walk left the pig, smart or dumb', { tag: '@nodata' }, () => {
  // A SHOT walks the exe's way (lib/game/shotWalk.ts) and is fired from
  // wherever that walk ended (exe: ai/walk.md § The shot's walk,
  // 0x447D48..0x447D81): no walk to the mark.
  const near = foe({ z: 2 * 512 })
  expect(afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, foes: [near] })).kind).toBe('shoot')
  expect(afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, wits: 1, foes: [near] })).kind).toBe('shoot')
})

test('#574 R2: the fire’s second is waited once a decision — a re-think waits it again', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 3 — the stamp `[ai+0x44C]` is cleared only by the
  // reset every think and re-think runs (0x4443FD): a fire given again in
  // the same decision finds it set.
  const brain = createGruntBrain()
  const scene = world({ holding: SKILL.RIFLE })
  expect(afterWalk(brain, scene)).toMatchObject({ kind: 'shoot', wait: true })
  // The fire cut short (no outcome) and given again: no second wait.
  expect(brain.decide(scene)).toMatchObject({ kind: 'shoot', wait: false })
  // A re-think's reset: the late drop's, with nothing in hand
  // (ai/late-drop.md § The gate, 0x4416B4) — its plan waits once more.
  expect(brain.decide(world({ timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
  expect(brain.decide(world({ timeLeft: 5 }))).toMatchObject({ kind: 'shoot', wait: true })
})

test('a friend on the firing line means a step aside, not a shot through him', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const order = afterWalk(
    brain,
    world({
      holding: SKILL.RIFLE,
      // Halfway to the foe and just inside the lane, leaning +x…
      friends: [foe({ x: FRIEND_CLEARANCE / 2, z: RANGE * 0.25 })]
    })
  )
  // …so the step is to -x, off the line the other way.
  expect(order).toEqual({ kind: 'walkTo', x: -SIDE_STEP, z: 0 })
})

test('a friend BEYOND the foe is not in the way', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const order = afterWalk(brain, world({ holding: SKILL.RIFLE, friends: [foe({ z: RANGE * 0.75 })] }))
  expect(shot(order)).toBe(SKILL.RIFLE)
})

test('higher ground raises the barrel: the fire’s pitch is the straight line up to the foe', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // The foe's soles are 500 ABOVE (Y-DOWN: smaller y), 2550 out — where no
  // frame end of the aim's test flight lands on the near side of his box,
  // 80 along the line (unit/gunLine.spec.ts); at a quarter of the range one
  // does and the shot is declined.
  const uphill = world({ holding: SKILL.RIFLE, foes: [foe({ y: -500, z: 2550 })] })
  const order = afterWalk(brain, uphill)
  if (order.kind !== 'shoot') throw new Error(`no fire: ${order.kind}`)
  // exe: ai/aim-solver.md § The straight branch, 0x4157E9..0x4157F3 — the
  // pitch of the straight line to the target, in aim units.
  expect(order.aim.pitch).toBe(Math.round((Math.atan2(500, 2550) / (2 * Math.PI)) * AIM_UNITS))
  // exe: 0x446D3D — the aim step's preset full charge; a gun is unaimed.
  expect(order.aim).toMatchObject({ charge: GAUGE_FULL, aimed: false, mount: null })
})

test('R1: a lob within 4096 walks a third of the way to the lob’s spot first', { tag: '@nodata' }, () => {
  // Issue #419, R1. A GRENADE (19) at a foe 3000 off — past 2560, inside which
  // the scorer offers no lob (exe: ai/scorer.md § Kind 1, 0x442952) — open
  // ground all round but the line of the last shot's goal, which the path
  // search cannot reach (`LINE_WALLED`): the line and the map's point answer
  // false first (#437; exe: ai/walk.md § The shot's walk, 0x447B7D, 0x447BD4).
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  const near = { carrying: kit, foes: [foe({ z: 3000 })], cells: OPEN_CELLS, tiles: LINE_WALLED, maxHealth: HALF_HEALTH }
  // exe: ai/walk-choice.md § The lobbed shot's spot — within 4096 a lobbed
  // skill takes 0x447FD0 (0x447C0D..0x447C22). A roll of 0 takes the first
  // open direction, (0, 1) (0x4C2F00, 0x449D6C..0x449D78): the spot is
  // (0, 3000 + 4096), and a path of one leg ends a third of the way,
  // 7096 − trunc(14192 × 0.33333334) = 2366 (0x448159..0x4481A6).
  const order = createGruntBrain().decide(world({ ...near, roll: () => 0 }))
  expect(order.kind).toBe('walkPath')
  if (order.kind !== 'walkPath') return
  expect(order.points[order.points.length - 1]).toEqual({ x: 0, z: 2366 })
  // exe: 0x447C17..0x447CFF — not lobbed, the same range chooses nothing: a
  // RIFLE (7) is held and fired from where the pig stands.
  const rifle = [{ skill: SKILL.RIFLE, amount: UNLIMITED }]
  expect(shot(createGruntBrain().decide(world({ ...near, carrying: rifle })))).toBe(SKILL.RIFLE)
  // exe: 0x448056 — no direction open (every tile a wall): nothing chosen, and
  // the grenade is taken up where the pig stands. The map's cells walled, the
  // line steps on past its first point to the clamp, (−6268, 11775), tile
  // (19, 54) (0x4486A3..0x4487B6), which the search grid walls here too.
  const clamped = (tx: number, tz: number): number => (tx >= 18 && tx <= 20 && tz >= 53 ? 0x80 : LINE_WALLED(tx, tz))
  expect(shot(createGruntBrain().decide(world({ ...near, cells: WALLED, tiles: clamped, roll: () => 0.5 })))).toBe(
    SKILL.GRENADE
  )
})

test('a lob is fired WITH its solved charge, an aimed weapon', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  const order = handsTo(brain, { carrying: kit, foes: [foe({ z: 3000 })] })
  if (order.kind !== 'shoot') throw new Error(`no fire: ${order.kind}`)
  // The charge is the throw's AIM: searched, not the preset full one
  // (lib/game/lobSolver.ts).
  expect(order.aim.charge).toBeGreaterThan(0)
  expect(order.aim.charge).toBeLessThan(GAUGE_FULL)
  // exe: ai/fire.md, 0x448A70..0x448A98 — 19 is in the aimed set.
  expect(order.aim.aimed).toBe(true)
})

test('a grenade with no plan is WATCHED while it lives, DETONATED on a foe', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  // Mid-flight, far from anybody: nothing to do this beat.
  expect(
    brain.decide(
      world({
        carrying: kit,
        holding: SKILL.GRENADE,
        thrown: { x: 0, z: 300, rim: 600, age: 0.5 }
      })
    )
  ).toEqual({ kind: 'watch' })
  // Still moving but INSIDE a foe's core: full damage, no reason to let it
  // roll away again.
  expect(
    brain.decide(
      world({
        carrying: kit,
        holding: SKILL.GRENADE,
        foes: [foe({ z: 800 })],
        thrown: { x: 0, z: 750, rim: 600, age: 1 }
      })
    )
  ).toEqual({ kind: 'fire' })
})

test('#569 R2: a grenade lying far from anybody holds the wait until it leaves the list — no speed test', { tag: '@nodata' }, () => {
  // exe: turns/aftermath.md § `0x436DD0` — the wait holds while a projectile
  // is in state 0..2 or 4..6 (0x436DE5..0x436E00), and a grenade on its fuse
  // is in state 1 until the fuse sends it to 6; nothing stills it on the
  // ground (weapons/fire/blast-push-projectile.md § A grenade lying on the
  // ground, 0x4322C7). So long after the throw, lying out of every foe's
  // reach, it is still watched, never pressed for being down.
  const brain = createGruntBrain()
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  const lying = world({
    carrying: kit,
    holding: SKILL.GRENADE,
    foes: [foe({ z: 20000 })],
    thrown: { x: 0, z: 5000, rim: 600, age: 4 }
  })
  expect(brain.decide(lying)).toEqual({ kind: 'watch' })
})

test('a SOLVED throw is pressed on the PLAN, not the sensors', { tag: '@nodata' }, () => {
  // Play: "разбор до нажатия броска идёт — траектория уже должна быть у
  // мозга и он точно должен знать когда нажать." The same brain that fires
  // the throw carries its search's last flight; the press is a clock.
  const brain = createGruntBrain()
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  // Held, then turned and pitched onto the aim and its error: the throw.
  const armed = handsTo(brain, { carrying: kit, holding: SKILL.GRENADE, foes: [foe({ z: 3000 })] })
  expect(armed.kind).toBe('shoot')
  // Young and fast and far from the foe: the plan says not yet.
  const flying = (age: number): ReturnType<typeof world> =>
    world({
      carrying: kit,
      holding: SKILL.GRENADE,
      foes: [foe({ z: 3000 })],
      thrown: { x: 0, z: 6000, rim: 600, age }
    })
  expect(brain.decide(flying(0.5))).toEqual({ kind: 'watch' })
  // Past the planned landing: press, still rolling or not.
  expect(brain.decide(flying(5))).toEqual({ kind: 'fire' })
})

test('the detonation window is the wits dial: the dumb press at the RIM', { tag: '@nodata' }, () => {
  // Play's spec: "надо в радиусе свина нажимать; тупняк только насколько
  // далеко — на самом краю, что единичку снесёт, или в центре."
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  const rolling = (wits: number): ReturnType<typeof world> =>
    world({
      carrying: kit,
      holding: SKILL.GRENADE,
      wits,
      foes: [foe({ z: 800 })],
      // The grenade grazes the blast's outer edge of the foe: outside the
      // core, inside the rim.
      thrown: { x: 0, z: 800 - (BLAST_CORE + 300), rim: BLAST_CORE + 400, age: 1 }
    })
  expect(createGruntBrain().decide(rolling(0))).toEqual({ kind: 'fire' })
  expect(createGruntBrain().decide(rolling(1))).toEqual({ kind: 'watch' })
})

test('a SWIMMING pig has one thought — the nearest shore', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // Dry land starts at z=400; everything the list could offer is
  // ignored — the water is killing him.
  const order = brain.decide(
    world({ swimming: true, wet: (_x, z) => z < 400, foes: [foe()] })
  )
  expect(order).toEqual({ kind: 'walkTo', x: 0, z: 450 })
  // …and an ocean with no shore in reach is watched to its end.
  expect(brain.decide(world({ swimming: true, wet: () => true }))).toEqual({ kind: 'watch' })
})

test('a SWIMMER mid-crossing with a far foe walks to shoot the way the exe does', { tag: '@nodata' }, () => {
  // The walk to shoot is the exe's wherever the pig is (lib/game/shotWalk.ts):
  // the advance's point a third of the way to the target, wet or dry.
  const order = createGruntBrain().decide(
    world({ swims: true, swimming: true, wet: (_x, z) => z < 3000, foes: [foe({ z: 9000 })] })
  )
  expect(order.kind).toBe('walkPath')
})

test('a SWIMMER with nothing to swim FOR makes for the shore like anybody', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const order = brain.decide(
    world({ swims: true, swimming: true, wet: (_x, z) => z < 400, foes: [], carrying: [] })
  )
  expect(order).toEqual({ kind: 'walkTo', x: 0, z: 450 })
})

test('blocked in range: shoot from where it stands', { tag: '@nodata' }, () => {
  // ONE refusal drops the plan and lists again — a body steps aside where a
  // wall does not. TWO is the world saying no: stop closing in and fire. The
  // shot's walk is walked once a TURN: `[ai+0x47C]` is cleared only on the
  // turn's first think (exe: ai/walk.md § The shot's walk; the reset's fresh
  // path, 0x444546), so the second list's shot does not walk again.
  const brain = createGruntBrain()
  const near = [foe()]
  brain.decide(world({ holding: SKILL.RIFLE, previous: 'blocked', foes: near }))
  expect(walkedToShoot(brain)).toBe(true)
  expect(shot(brain.decide(world({ holding: SKILL.RIFLE, previous: 'blocked', foes: near })))).toBe(SKILL.RIFLE)
})

/** The pig at the origin is in tile row 32; a wall on row 34 from column 29
 * to 35 stands between it and a target 2000 off, which a search goes round. */
const WALLED_SHORT = (tx: number, tz: number): number => (tz === 34 && tx >= 29 && tx <= 35 ? 0x80 : 0)

/** A clock already at the budget when each search begins: every cell is
 * refused (`ai/path-search.md` § The budget, 0x4638C6..0x4638D3). */
const RUN_OUT: SearchClock = { begin: () => 0, tick: () => 8 }

test('R1: a walk to shoot whose searches run out of time: the shot is fired from where the pig stands', { tag: '@nodata' }, () => {
  // A target past 4096 behind the wall: the whole search goes round it, and
  // the pig walks off toward the advance's point.
  const scene = { holding: SKILL.RIFLE, tiles: WALLED_SHORT, foes: [foe({ z: 9000 })] }
  const whole = createGruntBrain().decide(world(scene))
  expect(whole.kind).toBe('walkPath')
  expect(walkEnd(whole)).not.toEqual({ end: { x: 0, z: 0 }, radius: 1 })
  // exe: run out, the advance's search answers none with the nearest point
  // as it began, the pig itself (0x463660..0x46366B); with no path the
  // advance takes that point (ai/walk.md § The choosers, 0x447F98..0x447FB4),
  // the walk's search to it is the straight line from the pig (0x463683), and
  // the shot is fired from wherever the walk ended (0x447D48..0x447D81).
  const brain = createGruntBrain()
  expect(walkEnd(brain.decide(world({ ...scene, clock: RUN_OUT })))).toEqual({ end: { x: 0, z: 0 }, radius: 1 })
  expect(shot(brain.decide(world({ ...scene, clock: RUN_OUT, previous: 'done' })))).toBe(SKILL.RIFLE)
})

/** A grenade at a foe 3000 down +z — past 2560, where a lob is offered at all
 * (exe: ai/scorer.md § Kind 1, 0x442952) — so the true bearing is zero and
 * whatever heading the grunt turns to IS the error it carries. A roll of 1 is
 * every `rand % e` at its top and every coin on the minus side
 * (lib/game/aimError.ts, `aimPushes`). */
const throwAt = (over: Parameters<typeof world>[0] = {}): AiWorld =>
  world({
    holding: SKILL.GRENADE,
    carrying: [{ skill: SKILL.GRENADE, amount: UNLIMITED }],
    foes: [foe({ z: 3000 })],
    roll: () => 1,
    ...over
  })

/** The aim the lobbed branch searches from where the pig stands
 * (lib/game/lobSolver.ts): the error's pushes go on top of it. */
const searched = (at: AiWorld): { pitch: number; charge: number } => {
  const solved = lobFrom(at, SKILL.GRENADE, bodyPoint(at.acting), at.foes[0], false)
  if (solved === null) throw new Error('no throw was searched')
  return solved.aim
}

/** The aim a fire order carries out. */
const aimOf = (order: Order): FireAim => {
  if (order.kind !== 'shoot') throw new Error(`no fire: ${order.kind}`)
  return order.aim
}

test('R1: a GRUNT on ROAD throws with the exe’s error at divisor 8', { tag: '@nodata' }, () => {
  // exe: ai/aim-error.md § 0x446DF0 — a GRUNT (tier 0) at 3000 on ROAD
  // (map 0) has a divisor of 8; at the top of every draw the bearing is
  // pushed by −(8 + 3·7) = −29, the pitch by −(8 + 2·7) = −22, the charge by
  // −(7·64 + 8) = −456 (§ What that makes the error, last paragraph).
  // The bearing word is the solver's 1024, less the push (0x446F63); the
  // pitch and the charge are the searched ones, pushed.
  expect(aimOf(afterWalk(createGruntBrain(), throwAt()))).toMatchObject({
    bearing: 1024 + 29,
    pitch: searched(throwAt()).pitch - 22,
    charge: searched(throwAt()).charge - 456
  })
})

test('R2: in a skirmish the same throw is at the floor, divisor 2', { tag: '@nodata' }, () => {
  // exe: 0x446E3C..0x446E47 — more than one side is tier 2 whatever the rank,
  // and PLAY1 is map 44, so 6 − 44/4 floors at 2: bearing −(2 + 3) = −5,
  // pitch −(2 + 2) = −4, charge −(64 + 2) = −66 (the note's table).
  const skirmish = { players: 2, mapId: mapId('PLAY1'), rank: 16 }
  expect(aimOf(afterWalk(createGruntBrain(), throwAt(skirmish)))).toMatchObject({
    bearing: 1024 + 5,
    pitch: searched(throwAt(skirmish)).pitch - 4,
    charge: searched(throwAt(skirmish)).charge - 66
  })
})

test('#706 R3: on the campaign\'s second lap the same throw carries no error at all', { tag: '@nodata' }, () => {
  // exe: ai/aim-error.md § The second lap — with `[ai+0x509]` set, which the
  // battle setup copies from the player's lap byte (0x430A13..0x430A25),
  // 0x446DF5 returns before any draw: the solver's bearing and the searched
  // pitch and charge go out as they are.
  const lap = throwAt({ secondLap: true })
  expect(aimOf(afterWalk(createGruntBrain(), lap))).toMatchObject({
    bearing: 1024,
    pitch: searched(lap).pitch,
    charge: searched(lap).charge
  })
})

test('an unaimed weapon carries none of the aimed branch’s error', { tag: '@nodata' }, () => {
  // exe: the rifle (7) is not in 19..34, 39..44, 47..49 (0x445836..0x44586A),
  // so 0x446DF0 leaves it at 0x446E5E. Its own light branch is a [gap]
  // (docs/facts/computer-aim.md): the rifle fires on the solved bearing.
  const order = afterWalk(
    createGruntBrain(),
    world({
      holding: SKILL.RIFLE,
      carrying: [{ skill: SKILL.RIFLE, amount: UNLIMITED }],
      foes: [foe({ z: 1200 })],
      roll: () => 1
    })
  )
  expect(aimOf(order)).toMatchObject({ bearing: 1024, pitch: 0, charge: GAUGE_FULL, aimed: false })
})

test('the shipped core: the search refuses, and a pig that would walk fires from where it stands', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The refusal, 0x461AD8..0x461B0F — every goal inside the
  // map is answered "no path", so the walk's own search 0x444A00..0x444A14
  // answers −2 and the shot is fired from where the pig stands
  // (0x447D48..0x447D81): on the PC computer pigs never walk. The same worlds
  // walk with the walk's patch on (the tests above).
  const distant = [foe({ z: 9000 })]
  const shipped = { holding: SKILL.RIFLE, cells: OPEN_CELLS, patches: SHIPPED_PATCHES }
  for (const rank of [0, 4]) {
    expect(createGruntBrain().decide(world({ ...shipped, rank, foes: distant })).kind).toBe('shoot')
    expect(createGruntBrain().decide(world({ ...shipped, rank, foes: distant, patches: WALK_PATCH })).kind).toBe(
      'walkPath'
    )
  }
  // The line's goal open within 4096: walks with the patch, not without.
  expect(createGruntBrain().decide(world({ ...shipped, foes: [foe({ z: SHOT_RANGE - 1 })] })).kind).toBe('shoot')
  // …and the side's first walk, before its first aim, the same: it turns to
  // its foe and fires, never walking.
  expect(handsTo(createGruntBrain(), { ...shipped, foes: [foe({ x: 9000, z: 0 })] }).kind).toBe('shoot')
})

test('R1 exe-fix: the side’s first walk of the battle sets off toward its target', { tag: '@nodata' }, () => {
  // exe-fix: ai/walk-state.md § What the two early reads expect, 0x448598 —
  // before the side has aimed, the line of its last shot is the bearing to
  // the target, 0 for a foe down +x, turned 256 the + way on the neutral
  // roll: (7568, 3134), 8192 out toward the foe (lib/game/shotLine.ts).
  const order = createGruntBrain().decide(
    world({ holding: SKILL.RIFLE, cells: OPEN_CELLS, foes: [foe({ x: 9000, z: 0 })] })
  )
  expect(walkEnd(order)).toEqual({ end: { x: 7568, z: 3134 }, radius: 1 })
})

test('R1: the side’s last aim is the next turn’s line, across the handover', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The choosers — 0x448570 reads `[ai+0x116]`, the
  // bearing the side's controller last aimed on (the solver's store,
  // 0x41585F), and the controller lives the whole battle. A rifle shot up
  // +z (unaimed: no error, bearing 1024) …
  const brain = createGruntBrain()
  const north = { holding: SKILL.RIFLE, cells: OPEN_CELLS, foes: [foe({ z: 9000 })] }
  expect(handsTo(brain, north).kind).toBe('shoot')
  // …and next turn, a foe down +x: the walk follows the line up +z, turned
  // 256, (−3134, 7568) — not the bearing to the new foe.
  brain.reset()
  const order = brain.decide(world({ ...north, foes: [foe({ x: 9000, z: 0 })] }))
  expect(walkEnd(order)).toEqual({ end: { x: -3134, z: 7568 }, radius: 1 })
})

// ——— the exe's list (lib/game/plan.ts) ———

/** Two weapons of the GRUNT's kit (lib/game/kits.ts): the rifle and the grenade. */
const RIFLE_AND_GRENADE = [
  { skill: SKILL.RIFLE, amount: UNLIMITED },
  { skill: SKILL.GRENADE, amount: 3 }
]

/** The think's list as the telemetry tells it: each plan's skill and price. */
const listed = (brain: ReturnType<typeof createGruntBrain>): [number, number][] =>
  (brain.explain?.()?.candidates ?? []).map((one) => [one.skill, one.price])

test('R2: the plan is the head of the list — the rifle within 4096, the grenade beyond', { tag: '@nodata' }, () => {
  // exe: ai/scorer.md § What the player sees, ESTU — at 3642 the RIFLE is
  // 640 + 1000 (within 4096, 0x442D00) = 1640 against the GRENADE's 960, and
  // the rifle is taken; at 10376 the rifle is 640 and the grenade 960, and
  // the pig lobs (scorer-shot.py).
  const near = createGruntBrain()
  near.decide(world({ carrying: RIFLE_AND_GRENADE, foes: [foe({ z: 3642 })] }))
  expect(listed(near)).toEqual([
    [SKILL.RIFLE, 1640],
    [SKILL.GRENADE, 960]
  ])
  expect(near.explain?.()?.chose?.skill).toBe(SKILL.RIFLE)
  const far = createGruntBrain()
  far.decide(world({ carrying: RIFLE_AND_GRENADE, foes: [foe({ z: 10376 })] }))
  expect(listed(far)).toEqual([
    [SKILL.GRENADE, 960],
    [SKILL.RIFLE, 640]
  ])
  expect(far.explain?.()?.chose?.skill).toBe(SKILL.GRENADE)
})

test('R2: nothing priced above 0 is no plan, and the pig skips', { tag: '@nodata' }, () => {
  // exe: ai/scorer.md § Kind 1 — a lob at 2560 or nearer is priced 0
  // (0x442952..0x442958) and not kept (0x443F85); the think's empty list on
  // an enemy is SKIP TURN (ai/walk.md § The think, 0x441914..0x441929).
  const brain = createGruntBrain()
  expect(brain.decide(world({ carrying: [{ skill: SKILL.GRENADE, amount: 3 }], foes: [foe({ z: 2000 })] }))).toEqual({
    kind: 'hold',
    skill: SKILL.SKIP_TURN
  })
  expect(listed(brain)).toEqual([])
})

/** A box on the line to a foe up +z at the rifle round's 7th frame end
 * (7 × 299 = 2093): the aim's second test flight stops short of it
 * (unit/gunLine.spec.ts). */
const ON_THE_LINE: Obstacle = {
  id: 1, x: 0, z: 2093, top: -200, bottom: 0, halfX: 100, halfZ: 50, turn: 0, sloped: false
}

/** The same for a gunner in a PILLBOX facing up +z: its test flights start at
 * the barrel's hinge, 320 forward (exe: 0x4405D0; objects/barrels.md). */
const ON_THE_GUNS_LINE: Obstacle = { ...ON_THE_LINE, z: 320 + 2093 }

test('R3: a plan its arm gives up is followed by the next in the list', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The turn, 0x4416E4..0x441729 — the kind-1 arm answers
  // −2 for a gun shot its test flight cannot make (0x445C93..0x445C9A), and
  // the cursor moves on one: the entry there, priced 0 or more, is the plan.
  // The rifle heads the list at 3000 (1640) and the grenade is next (960).
  const scene = world({ holding: SKILL.RIFLE, carrying: RIFLE_AND_GRENADE, foes: [foe({ z: 3000 })], solids: [ON_THE_LINE] })
  const brain = createGruntBrain()
  expect(afterWalk(brain, scene)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
  // The grenade, from where the pig stands: the shot's walk was this turn's.
  expect(shot(brain.decide(scene))).toBe(SKILL.GRENADE)
})

test('#593 R3: a throw the lobbed branch cannot land is given up for the next plan', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The lobbed branch — at 10376 the grenade's full
  // charge at 45° comes down 9302 out (unit/lobSolver.spec.ts), short, so
  // the branch answers 0 (0x41590C..0x415935, 0x415B75); the aim step answers
  // a distance and the kind-1 arm gives the shot up, −2 (0x445C7A..0x445C9A;
  // ai/shot-arm.md § The walk, and the aim). The grenade heads the list there
  // (960 against the rifle's 640), and the next entry is the rifle.
  const scene = world({ holding: SKILL.GRENADE, carrying: RIFLE_AND_GRENADE, foes: [foe({ z: 10376 })] })
  const brain = createGruntBrain()
  expect(afterWalk(brain, scene)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('lob-no-landing')
  expect(brain.explain?.()?.chose?.skill).toBe(SKILL.GRENADE)
})

/** The heavy-weapons family: GUNNER, BOMBARDIER, PYROTECH
 * (exe: ai/shot-arm.md § The head, `[pig+0x19C]` 1..3, 0x44586F..0x4458A7). */
const HEAVY_RANKS = [1, 2, 3]

/** The rifle behind the box on its line at 3000, the grenade next in the list
 * (the spec of R3 above): the rifle's aim finds no solution. */
const RIFLE_BLOCKED = { holding: SKILL.RIFLE, carrying: RIFLE_AND_GRENADE, foes: [foe({ z: 3000 })], solids: [ON_THE_LINE] }

test('#635 R1: a heavy pig whose aim fails walks once, then drops the shot without aiming again', { tag: '@nodata' }, () => {
  for (const rank of HEAVY_RANKS) {
    const scene = { ...RIFLE_BLOCKED, rank }
    const brain = createGruntBrain()
    // exe: ai/shot-arm.md § The heavy family's second try — the aim answered
    // a distance and `[ai+0x47C]` is clear (the family never walked first,
    // 0x445B53..0x445B70): `[ai+0x111]` set and the walk 0x447A50 called once,
    // its answer the arm's (0x445D0A..0x445D28). With the walk's patch on the
    // line of the last shot finds its path (0x447B7D), and the walk answers
    // that one exe frame's word.
    const walk = brain.decide(world(scene))
    expect(brain.explain?.()?.rung).toBe('gun-no-line-heavy-walk')
    expect(walk).toMatchObject({ kind: 'walkPath', radius: 1, frames: 1 })
    // exe: 0x445CEE..0x445D02 → 0x445C8F..0x445C9A — on the step after,
    // `[ai+0x111]` set skips the aim (0x445BE5) and `[ai+0x480]` still holds
    // the failed answer: −2, and the turn drops the plan (ai/walk/turn.md,
    // 0x4416E4).
    expect(brain.decide(world({ ...scene, previous: 'done' }))).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('heavy-walked')
    // The next in the list, the grenade, from where the pig stands.
    expect(shot(brain.decide(world(scene)))).toBe(SKILL.GRENADE)
  }
})

test('#635 R1: with the walk patch off the heavy pig’s walk is refused and the shot dropped', { tag: '@nodata' }, () => {
  for (const rank of HEAVY_RANKS) {
    const scene = { ...RIFLE_BLOCKED, rank, patches: SHIPPED_PATCHES }
    const brain = createGruntBrain()
    // exe: ai/walk/refusal.md — every search on the PC answers no path, so the
    // walk 0x447A50 answers −1 (0x447D07 → 0x447AB2 with no point chosen, the
    // shot within 4096; 0x447D48..0x447D7A with one), a step with no input,
    // and the step after it −2 (ai/shot-arm.md, 0x445C8F..0x445C9A).
    expect(brain.decide(world(scene))).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('gun-no-line-heavy-no-walk')
    expect(shot(brain.decide(world(scene)))).toBe(SKILL.GRENADE)
  }
})

test('#635 R1: a heavy pig that has walked for this plan repeats the aim, and the shot is dropped', { tag: '@nodata' }, () => {
  // The grenade heads the list at 10376 and cannot land there; the rifle is
  // next and cannot make its test flight (the specs of #593 R3 above).
  const scene = { holding: SKILL.GRENADE, carrying: RIFLE_AND_GRENADE, foes: [foe({ z: 10376 })], solids: [ON_THE_LINE] }
  for (const rank of HEAVY_RANKS) {
    const brain = createGruntBrain()
    // The grenade's failed aim with the walk refused: beyond 4096 the advance
    // chooses a point (ai/walk/shot-walk.md, 0x447CAC..0x447CF4) that the
    // walk's search finds no path to, so the walk answers −1 with
    // `[ai+0x47C]` set (exe: ai/walk/shot-walk.md, 0x447D48..0x447D7A).
    brain.decide(world({ ...scene, rank, patches: SHIPPED_PATCHES }))
    expect(brain.explain?.()?.rung).toBe('lob-no-landing-heavy-no-walk')
    // The rifle's failed aim, `[ai+0x47C]` set and `[ai+0x111]` clear: the
    // same aim again at once from the same start to the same point, the
    // same answer, −2 (exe: ai/shot-arm.md § The heavy family's second try,
    // 0x445D37..0x445D88 → 0x445C93). No walk, even with the walk's patch
    // on for this step: a pig that had not walked would walk here.
    expect(brain.decide(world({ ...scene, rank }))).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('gun-no-line-again')
  }
  // The same rifle with nothing walked before it walks its one frame.
  const fresh = createGruntBrain()
  fresh.decide(world({ ...scene, rank: 1 }))
  expect(fresh.explain?.()?.rung).toBe('lob-no-landing-heavy-walk')
  fresh.decide(world({ ...scene, rank: 1, previous: 'done' }))
  expect(fresh.decide(world({ ...scene, rank: 1 }))).toMatchObject({ kind: 'walkPath', frames: 1 })
  expect(fresh.explain?.()?.rung).toBe('gun-no-line-heavy-walk')
})

test('#635 R1: any other class, or the family in a game of two, drops the failed shot at once', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md § The walk, and the aim — not `heavy`: `[ai+0x111]`
  // cleared and −2 at once (0x445CEE → 0x445C8F..0x445C9A), and the turn
  // takes the next entry (0x4416E4).
  const others = [0, ...Array.from({ length: 13 }, (_, at) => at + 4)].map((rank) => ({ rank, players: 1 }))
  // …and the family is `heavy` only with `[0x5206F0]` = 1 (0x445893..0x4458A0).
  const twoPlayers = HEAVY_RANKS.map((rank) => ({ rank, players: 2 }))
  for (const { rank, players } of [...others, ...twoPlayers]) {
    const brain = createGruntBrain()
    expect(afterWalk(brain, world({ ...RIFLE_BLOCKED, rank, players }))).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('gun-no-line')
    expect(shot(brain.decide(world({ ...RIFLE_BLOCKED, rank, players })))).toBe(SKILL.GRENADE)
  }
})

test('#593 R3: kind 0x20000 throws the held aim with no landing', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md § A list: the plan that runs — the arm 0x4454A0
  // takes any answer of a lobbed skill as aimed (0x445766..0x445797), so the
  // grenade the late drop lists at 10376 is thrown on the aim the branch
  // held: full charge at 45° (step 2, 0x4158E7..0x415935), the error on top.
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  const far = { foes: [foe({ z: 10376 })], cells: OPEN_CELLS, tiles: LINE_WALLED, maxHealth: HALF_HEALTH }
  const brain = createGruntBrain()
  brain.decide(world({ ...far, carrying: kit, timeLeft: 30 }))
  expect(brain.decide(world({ ...far, carrying: kit, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(standList(brain)[0]).toMatchObject({ kind: Kind.Stand, skill: SKILL.GRENADE })
  const order = brain.decide(world({ ...far, carrying: kit, timeLeft: 4, roll: () => 0.5 }))
  expect(shot(order)).toBe(SKILL.GRENADE)
})

test('R3: in a building, the list run out gives the target up for the next', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The turn, 0x44178F — with the list run out a pig in a
  // building gives up at once: the give-up 0x449FC0 takes the next entry of
  // the enemy list (0x44A01C) and thinks again on it with 0x2043 (0x44A02E).
  // A PILLBOX's gunner takes the nearest (0x448FAD): the foe up +z, whose
  // line is blocked; the next is the foe down +x.
  const pillbox = { id: 9, mount: 'building' as const, kind: PILLBOX, magazine: [{ skill: 45, amount: 3 }] }
  const scene = world({
    holding: 45,
    inside: pillbox,
    foes: [foe({ z: 3000 }), foe({ x: 3500, z: 0 })],
    solids: [ON_THE_GUNS_LINE]
  })
  const brain = createGruntBrain()
  expect(brain.decide(scene)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
  // The foe down +x, fired on from inside the building: from the hinge at
  // (0, 320), 0x4405D0, the solver's bearing is 1024 − trunc(atan2(3500, −320))
  // = −59, and the light branch adds a GRUNT's 8 / 2 on the middle roll
  // (exe: 0x4470A7..0x4470CC), masked.
  expect(aimOf(brain.decide(scene))).toMatchObject({ bearing: 4096 - 59 + 4, skill: 45, mount: 'building' })
})

// **#859: THE PITCH A MOUNT'S GUN IS HANDED** (exe: ai/mount-pitch.md). The
// PILLBOX of `seatHinge` hangs its barrel at (0, 320), 256 over the ground;
// what comes of the pitch in a battle is unit/computerPillbox.spec.ts.

const PILLBOX_GUNNER = { id: 9, mount: 'building' as const, kind: PILLBOX, magazine: [{ skill: 45, amount: 3 }] }

/** A foe whose body is 1405 over that hinge and 1120 past it: the line at
 * trunc(atan2(1405, 1120) · 4096/2π) = 585 = 0x249, over 45°. */
const STEEP = { holding: 45, inside: PILLBOX_GUNNER, foes: [foe({ y: -1501, z: 1440 })] }
const STEEP_PITCH = 585

test('#859 R2: a pitch over 0x200 is cut there for a pig in a building, when the error was pushed', { tag: '@nodata' }, () => {
  // exe: ai/aim-error.md, 0x447046..0x4470E0 — on the middle roll the light
  // branch pushes a GRUNT's by 8 / 2 = 4 up; then in a building the pitch is
  // cut at 0x200 (0x4470E7..0x447101).
  expect(aimOf(createGruntBrain().decide(world(STEEP)))).toMatchObject({ skill: 45, pitch: 0x200 })
  // …a target under it is not: 256 over the ground, 160 the foe's body.
  const level = { ...STEEP, foes: [foe({ y: -96, z: 1500 })] }
  expect(aimOf(createGruntBrain().decide(world(level)))).toMatchObject({ skill: 45, pitch: 4 })
})

test('#859 R2: the light branch’s draw with no error leaves the pitch uncut', { tag: '@nodata' }, () => {
  // exe: 0x44706F — `rand % 3` of 0 returns past the pushes and the cut alike.
  expect(aimOf(createGruntBrain().decide(world({ ...STEEP, roll: () => 0 })))).toMatchObject({ skill: 45, pitch: STEEP_PITCH, bearing: 1024 })
})

test('#859 R2: on the second lap the shot’s arm leaves the pitch uncut, and the late shot’s cuts it itself', { tag: '@nodata' }, () => {
  // exe: 0x446DFD — the second lap returns before anything, the cut too.
  const lap = { ...STEEP, secondLap: true }
  expect(aimOf(createGruntBrain().decide(world(lap)))).toMatchObject({ skill: 45, pitch: STEEP_PITCH })
  // exe: 0x4457BB..0x4457CB — kind 0x20000's arm cuts a building's at 0x200
  // after the error step, whatever that did.
  const brain = createGruntBrain()
  expect(shot(brain.decide(world({ ...lap, timeLeft: 30, holding: null })))).toBe(45)
  expect(brain.decide(world({ ...lap, timeLeft: 5, holding: null }))).toEqual({ kind: 'watch' })
  expect(standList(brain)[0]).toMatchObject({ kind: Kind.Stand, skill: 45 })
  expect(aimOf(brain.decide(world({ ...lap, timeLeft: 4 })))).toMatchObject({ skill: 45, pitch: 0x200 })
})

test('#859 R2: a BIG_GUN’s shell is cut at 0x200 too, after the aimed branch’s push', { tag: '@nodata' }, () => {
  // A lob 13000 off, its pitch searched to 489: a GRUNT's divisor is 8 + 13000 / 3072
  // = 12 (exe: 0x446E53..0x446E82), so the pitch is pushed by up to
  // 12 + 2 · 11 = 34, over 0x200; cut there (0x446F2F..0x446F44).
  const gun = { id: 50, mount: 'building' as const, kind: 1, magazine: [{ skill: 39, amount: 1 }] }
  let draws = 0
  // Sizes at the top, coins 0: every push added.
  const roll = (): number => (draws++ % 2 === 0 ? 0.999 : 0)
  const scene = { inside: gun, carrying: [], holding: 39, at: { x: 0, z: -7000 }, foes: [foe({ z: 6000 })] }
  expect(aimOf(createGruntBrain().decide(world({ ...scene, secondLap: true })))).toMatchObject({ skill: 39, pitch: 489 })
  expect(aimOf(createGruntBrain().decide(world({ ...scene, roll })))).toMatchObject({ skill: 39, pitch: 0x200 })
})

test('#859 R2: nothing holds the pitch from below', { tag: '@nodata' }, () => {
  // exe: ai/mount-pitch.md — a foe under the hinge at more than 45°: the pitch
  // goes to the fire under the barrel's −0x200 (0x440225..0x440239). The body
  // 600 past the hinge and 800 under it: −605, and the push of 4.
  const under = { ...STEEP, inside: { ...PILLBOX_GUNNER, hinge: { x: 0, y: -960, z: 320 } }, foes: [foe({ z: 920 })] }
  expect(aimOf(createGruntBrain().decide(world(under)))).toMatchObject({ skill: 45, pitch: -604 + 4 })
})

test('#859 R1: the aim is held for the plan while the mount turns its hinge away', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md — `[ai+0x111]` keeps the aim until the plan or a step
  // back past 300 clears it: the hinge taken along by the turn is not read
  // again. The foe is a quarter turn off the barrel.
  const scene = { ...STEEP, foes: [foe({ x: 2000, z: 0 })], roll: () => 0 }
  const brain = createGruntBrain()
  const first = aimOf(brain.decide(world(scene)))
  expect(first).toMatchObject({ bearing: 4096 - 103 })
  expect(aimOf(brain.decide(world({ ...scene, heading: Math.PI / 2 })))).toEqual(first)
})

test('#859: a gunner in a mount does not step aside for a friend; its test flight finds him', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md, 0x41588A — the second flight, from the hinge, meets
  // the friend's box at a frame end of 299 (the 7th, 320 + 2093) and the arm
  // gives the shot up (0x445C93..0x445C9A).
  const brain = createGruntBrain()
  const scene = { ...STEEP, foes: [foe({ z: 3500 })], friends: [{ x: 0, y: -96, z: 320 + 2093, health: 50 }] }
  expect(brain.decide(world(scene))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
})

test('#565 R1: a blow nothing outprices is the plan, and the pig takes the weapon to strike', { tag: '@nodata' }, () => {
  // exe: ai/scorer-arms.md § Kind 2 — a BAYONET between GRUNTs 200 apart:
  // 300 (0x4C2EA8) + 250 (0x442877) + 100 (0x442884) − 0 (0x442887) = 650.
  // Nearer than 300 the blow arm does not walk (lib/game/blowWalk.ts) and
  // asks for the skill in hand (0x444F82..0x444F96).
  const brain = createGruntBrain()
  const scene = world({ carrying: [{ skill: SKILL.BAYONET, amount: UNLIMITED }], foes: [foe({ z: 200 })] })
  expect(brain.decide(scene)).toEqual({ kind: 'hold', skill: SKILL.BAYONET })
  expect(listed(brain)).toEqual([[SKILL.BAYONET, 650]])
})

test('#565 R3: the crates within 8192 are priced by nearness, eight a turn', { tag: '@nodata' }, () => {
  // exe: ai/scorer-arms.md § Kind 0x40 — + 200 × (25 − d / 512)
  // (0x442F73), and `[ai+0x4E8]` at 8 prices no more (0x442F5F). Ten RIFLE
  // crates 1024 apart up −z; the foe is too far off for a shot to outprice
  // the nearest.
  const crates = Array.from({ length: 10 }, (_, i) => ({ x: 0, y: 0, z: -1024 * (i + 1), skill: SKILL.RIFLE, amount: 5 }))
  const brain = createGruntBrain()
  brain.decide(world({ crates, foes: [foe({ z: 12000 })] }))
  const priced = (brain.explain?.()?.candidates ?? []).filter((one) => one.kind === Kind.Crate).map((one) => one.price)
  expect(priced).toEqual([4600, 4200, 3800, 3400, 3000, 2600, 2200, 1800])
  expect(brain.explain?.()?.chose?.kind).toBe(Kind.Crate)
  // …and the count holds for the turn: a later think prices none of them.
  brain.decide(world({ crates, foes: [foe({ z: 12000 })], previous: 'blocked' }))
  expect((brain.explain?.()?.candidates ?? []).filter((one) => one.kind === Kind.Crate)).toEqual([])
})

test('#565 R2: a medic heals a hurt friend — HEALING HANDS through the blow’s arm', { tag: '@nodata' }, () => {
  // exe: ai/scorer-arms.md § Kind 0x10 — 52 within 2048 is +100 (0x442E51);
  // the friend a GRUNT, class 0, gains nothing for its hurt (0x442D66). The
  // arm 0x446BF0 runs 52 through the blow's 0x444CF0 (0x446C6B..0x446C7A).
  const brain = createGruntBrain()
  const scene = world({
    rank: 12,
    carrying: [{ skill: SKILL.HEALING_HANDS, amount: UNLIMITED }],
    friends: [{ x: 0, y: 0, z: 200, health: 10 }],
    friendCeiling: 80,
    // Beyond the picker's first stage, 4144 (lib/game/targetPick.ts): the
    // medic's own stage takes the friend at 60% or under.
    foes: [foe({ z: 12000 })]
  })
  expect(brain.decide(scene)).toEqual({ kind: 'hold', skill: SKILL.HEALING_HANDS })
  expect(brain.explain?.()?.chose?.kind).toBe(Kind.Heal)
  expect(listed(brain)).toEqual([[SKILL.HEALING_HANDS, 100]])
  expect(brain.decide({ ...scene, acting: { ...scene.acting, holding: SKILL.HEALING_HANDS } })).toEqual({ kind: 'fire' })
})

test('#565 R2: a medic heals a hurt friend — the MEDIC DART through the shot’s arm', { tag: '@nodata' }, () => {
  // exe: ai/scorer-arms.md § Kind 0x10 — 17 is − 25 × k' (k' = 1 at 1000)
  // and +200 from a medic above half and under three quarters of its ceiling
  // (0x442ECB..0x442F0E): 50 of 80. The arm 0x446BF0 runs 17 through the
  // shot's 0x445820 (0x446C5E..0x446CA7), which takes the skill in hand.
  const brain = createGruntBrain()
  const scene = {
    rank: 12,
    maxHealth: 80,
    carrying: [{ skill: SKILL.MEDIC_DART, amount: UNLIMITED }],
    friends: [{ x: 0, y: 0, z: 1000, health: 10 }],
    friendCeiling: 80,
    foes: [foe({ z: 12000 })]
  }
  const thinker = createGruntBrain()
  thinker.decide(world(scene))
  expect(listed(thinker)).toEqual([[SKILL.MEDIC_DART, 175]])
  expect(shot(handsTo(brain, scene))).toBe(SKILL.MEDIC_DART)
  expect(brain.explain?.()?.chose?.kind).toBe(Kind.Heal)
})

/** A medic whose only heal is 33, a hurt friend 3000 down +z and 300 up, and no
 * aim error: the second lap draws none (exe: 0x446DF5), so the fire carries the
 * searched aim. Every foe stands past 4144 of the medic, the picker's first
 * stage, so its own stage takes the friend (lib/game/targetPick.ts). */
const BALL_FRIEND = { x: 0, y: -300, z: 3000, health: 10 }
const BALL_SCENE = {
  rank: 12,
  secondLap: true,
  carrying: [{ skill: SKILL.MEDICINE_BALL, amount: UNLIMITED }],
  friends: [BALL_FRIEND],
  friendCeiling: 80
}

/** What the throw search answers for the ball thrown at `to` from where the
 * medic stands (lib/game/lobSolver.ts). */
const ballAt = (scene: Parameters<typeof world>[0], to: { x: number; y: number; z: number }): { bearing: number; pitch: number; charge: number } => {
  const at = world(scene)
  const solved = lobFrom(at, SKILL.MEDICINE_BALL, bodyPoint(at.acting), to, false)
  if (solved === null) throw new Error('no throw was searched')
  expect(solved.landed, 'the throw lands').toBe(true)
  return { bearing: solved.aim.bearing, pitch: solved.aim.pitch, charge: Math.round(solved.aim.charge) }
}

test('#830 R1: with no enemy within 1536 of the friend the ball is lobbed at the friend', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md § 33 MEDICINE BALL — 0x447640 packs a point only for
  // one enemy or more nearer than 0x600 (`jge` at 0x447749), so an enemy 1536
  // off leaves the record as it was, and the arm aims at the friend's body
  // (0x445A61..0x445ADF).
  const scene = { ...BALL_SCENE, foes: [foe({ y: -300, z: 3000 + 1536 })] }
  const brain = createGruntBrain()
  const aim = aimOf(handsTo(brain, scene))
  expect(brain.explain?.()?.chose?.kind).toBe(Kind.Heal)
  expect(aim).toMatchObject({ skill: SKILL.MEDICINE_BALL, ...ballAt(scene, BALL_FRIEND) })
  // Straight down +z.
  expect(aim.bearing).toBe(1024)
})

test('#830 R2: among enemies the ball is lobbed at the middle of the friend and all of them, at the friend’s height', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md § 33 MEDICINE BALL — 0x442E69 passes 0x447640 the
  // shot's side, so each enemy nearer than 1536 of the friend joins the mean
  // on x and z (0x447744, 0x4478E0..0x447914), and the arm aims there at the
  // friend's own height (0x445A00..0x445A57). An exe defect
  // (docs/facts/exe-fixes.md).
  const near = foe({ x: 800, z: 4100 })
  const nearToo = foe({ x: -400, z: 4200 })
  // One enemy: halfway, (400, 3550), the bearing 1024 − atan2(400, 3550) in
  // 4096ths. Two: a third of the three's sums, (400, 11300) / 3 truncated
  // (`idiv`, 0x4478EC, 0x4478F5).
  for (const [foes, middle, bearing] of [
    [[near], { x: 400, z: 3550 }, 950],
    [[near, nearToo], { x: 133, z: 3766 }, 1000]
  ] as const) {
    const scene = { ...BALL_SCENE, foes: [...foes, foe({ z: 12000 })] }
    const aim = aimOf(handsTo(createGruntBrain(), scene))
    expect(aim, `${foes.length} near`).toMatchObject({
      skill: SKILL.MEDICINE_BALL,
      ...ballAt(scene, { ...middle, y: BALL_FRIEND.y })
    })
    expect(aim.bearing, `${foes.length} near`).toBe(bearing)
    // The enemies stand on the ground, 300 under the friend: at their height,
    // or at the group's, the search answers another throw.
    expect(ballAt(scene, { ...middle, y: 0 })).not.toMatchObject({ pitch: aim.pitch, charge: aim.charge })
  }
})

test('#830 R3: the late drop’s ball is lobbed at the friend whoever stands near', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md § 33 MEDICINE BALL — kind 0x20000's price
  // (0x443E32..0x443F5D) does not call 0x447640, so its record carries no
  // point and its arm (0x4455C3) aims at the friend's body.
  const scene = { ...BALL_SCENE, foes: [foe({ x: 800, z: 4100 })] }
  const brain = createGruntBrain()
  brain.decide(world({ ...scene, timeLeft: 30 }))
  expect(brain.decide(world({ ...scene, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(standList(brain)[0]).toMatchObject({ kind: Kind.Stand, skill: SKILL.MEDICINE_BALL })
  expect(aimOf(brain.decide(world({ ...scene, timeLeft: 4 })))).toMatchObject({
    skill: SKILL.MEDICINE_BALL,
    ...ballAt(scene, BALL_FRIEND)
  })
})

/** A crate 1024 behind the pig: it heads the think's list (4600), and in the
 * shipped game its walk is refused (docs/facts/exe-fixes.md), so the next plan
 * is carried out a step after the think. */
const REFUSED_CRATE = { x: 0, y: 0, z: -1024, skill: SKILL.SNIPER_RIFLE, amount: 5 }

/** The order of the arm after the think: `before` as the think saw it, the
 * crate's plan dropped, and `after` as the next plan's arm finds it, the step
 * its moved target re-plans between them (#1012 below). */
const stepAfterThink = (
  brain: ReturnType<typeof createGruntBrain>,
  before: Parameters<typeof world>[0],
  after: Parameters<typeof world>[0]
): Order => {
  const shipped = { patches: SHIPPED_PATCHES, crates: [REFUSED_CRATE] }
  brain.decide(world({ ...before, ...shipped }))
  expect(brain.explain?.()?.rung).toBe('crate-no-path')
  expect(brain.decide(world({ ...after, ...shipped }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('replan')
  return brain.decide(world({ ...after, ...shipped }))
}

test('#830 R2: the height is the friend’s as the ball is aimed, not as the think found it', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md § Where the shot is aimed — the point is the record's,
  // and the height is read off the friend's own body on the step the arm aims
  // (0x445A34..0x445A57).
  const foes = [foe({ x: 800, z: 4100 }), foe({ z: 12000 })]
  const before = { ...BALL_SCENE, foes }
  const after = { ...before, friends: [{ ...BALL_FRIEND, y: -600 }] }
  const aim = aimOf(stepAfterThink(createGruntBrain(), before, after))
  const middle = { x: 400, z: 3550 }
  expect(aim).toMatchObject({ skill: SKILL.MEDICINE_BALL, ...ballAt(after, { ...middle, y: -600 }) })
  expect(aim.bearing).toBe(950)
  // The search answers another throw for the height the think saw.
  expect(ballAt(after, { ...middle, y: BALL_FRIEND.y }).charge).not.toBe(aim.charge)
})

/** A rifle's foe as the think saw it and as it stands a step later, 800 across,
 * 203 up and 100 out, and the aim at it there: 1024 − atan2(800, 3100) and
 * atan2(203, √(800² + 3100²)), in 4096ths, 859.36 and 41.29. The exe makes
 * both whole by truncation (0x4157E9 calls 0x4AE390 for the pitch), and 41 is
 * the nearest whole number too (exe: ai/aim-solver.md § The straight branch,
 * 0x41571D..0x415767, 0x4157BA..0x4157F3). */
const RIFLE_BEFORE = { carrying: [{ skill: SKILL.RIFLE, amount: UNLIMITED }], foes: [foe({ z: 3000 })] }
const RIFLE_AFTER = { ...RIFLE_BEFORE, foes: [foe({ x: 800, y: -203, z: 3100 })] }
const RIFLE_AT_MOVED = { skill: SKILL.RIFLE, bearing: 859, pitch: 41 }

test('#830: a shot with no point is aimed at its target’s body as it stands on the step it aims', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md § Where the shot is aimed — the record holds the
  // target, not a place: x, y and z are read off its body on the step the arm
  // aims (0x445A61..0x445ADF).
  expect(aimOf(stepAfterThink(createGruntBrain(), RIFLE_BEFORE, RIFLE_AFTER))).toMatchObject(RIFLE_AT_MOVED)
})

test('#830: a target that died since the think is aimed at where its body last stood', { tag: '@nodata' }, () => {
  // exe: ai/dying-target.md § The executor and its arms — a target that has
  // died is still aimed at, where its body came to rest (0x468232). It dies
  // on the step after its move was seen.
  for (const gone of [false, true]) {
    const brain = createGruntBrain()
    const seen = { ...RIFLE_AFTER, patches: SHIPPED_PATCHES, crates: [REFUSED_CRATE] }
    brain.decide(world({ ...seen, foes: RIFLE_BEFORE.foes }))
    expect(brain.explain?.()?.rung).toBe('crate-no-path')
    brain.decide(world(seen))
    expect(brain.explain?.()?.rung).toBe('replan')
    expect(aimOf(brain.decide(dying(world(seen), FOE_IDS, gone)))).toMatchObject(RIFLE_AT_MOVED)
  }
})

test('#830: a throw with no point, and its error’s range, are measured to the target as it stands', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md § Where the shot is aimed, 0x445A61..0x445ADF; the
  // aim error is handed the same place (0x445C1B, 0x446E11..0x446E21). From
  // 3000 off to 3401: past 3072 the divisor of a GRUNT on ROAD is 9, not 8
  // (ai/aim-error.md § 0x446DF0, 0x446E66..0x446E73), and at the top of every
  // draw the bearing is pushed by −(9 + 3·8) = −33, not −29, and the pitch by
  // −(9 + 2·8) = −25, not −22.
  const before = { carrying: [{ skill: SKILL.GRENADE, amount: UNLIMITED }], foes: [foe({ z: 3000 })], roll: () => 1 }
  const after = { ...before, foes: [foe({ x: 600, y: -300, z: 3334 })] }
  // 1024 − atan2(600, 3334) in 4096ths.
  expect(aimOf(stepAfterThink(createGruntBrain(), before, after))).toMatchObject({
    skill: SKILL.GRENADE,
    bearing: 907 + 33,
    pitch: searched(world(after)).pitch - 25
  })
})

test('#830: a blow goes by its target’s body as it stands too', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms — the blow's arm reads the record's
  // target's body on every call (0x444D16..0x444D66): nearer than 300 it
  // turns to face it (0x444EB7, 0x444EEB), where the shipped game's refused
  // walk to the think's target, 1000 off, would drop the plan.
  const blade = { carrying: [{ skill: SKILL.BAYONET, amount: UNLIMITED }] }
  expect(stepAfterThink(createGruntBrain(), { ...blade, foes: [foe({ z: 1000 })] }, { ...blade, foes: [foe({ x: 100, z: 250 })] })).toMatchObject({
    kind: 'face',
    at: { x: 100, z: 250 }
  })
})

test('#830: a charge goes by its target’s body as it stands too', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms — the charge's arm walks to the
  // record's target's body (0x4460EF..0x446165, 0x446242). Seen with the
  // walk's patch on, the shipped game refusing that walk, and the crate's own
  // tile walled off.
  const brain = createGruntBrain()
  const charge = { ...LAYER, crates: [REFUSED_CRATE], tiles: (tx: number, tz: number) => (tz <= 31 ? 0x80 : 0) }
  brain.decide(world({ ...charge, foes: [foe({ z: 3000 })] }))
  expect(brain.explain?.()?.rung).toBe('crate-no-path')
  const moved = world({ ...charge, foes: [foe({ x: 1000, z: 3500 })] })
  brain.decide(moved)
  expect(brain.explain?.()?.rung).toBe('replan')
  expect(walkEnd(brain.decide(moved))).toEqual({ end: { x: 1000, z: 3500 }, radius: 340 })
})

/**
 * **#505: a heal by hand, past its strike.** A MEDIC with 52 HEALING HANDS
 * and a rifle, a hurt friend up +z, and an enemy beyond the picker's first
 * stage, 4144 (lib/game/targetPick.ts), so the medic's own stage takes the
 * friend at 60% or under. The walk's patch is on (`WALK_PATCH`): 1000 off,
 * the blow's arm walks to the friend first.
 */
const MEDIC_HANDS = {
  rank: 12,
  carrying: [
    { skill: SKILL.HEALING_HANDS, amount: UNLIMITED },
    { skill: SKILL.RIFLE, amount: UNLIMITED }
  ],
  friends: [{ x: 0, y: 0, z: 1000, health: 10 }],
  friendCeiling: 80,
  foes: [foe({ z: 5000 })],
  cells: OPEN_CELLS
}

/** Where the walk to strike left the medic: 150 short of the friend. */
const STRUCK_AT = { x: 0, z: 850 }

/** A brain that has walked up to the friend and laid its hands on it. */
const healedBy = (over: Parameters<typeof world>[0] = {}): ReturnType<typeof createGruntBrain> => {
  const brain = createGruntBrain()
  // exe: ai/executor-arms.md § The arms, 0x444CF0 — 300 or more off the
  // blow's arm walks (0x444EB7..0x444EDD); 52 runs it (0x446C6B..0x446C7A).
  expect(brain.decide(world({ ...MEDIC_HANDS, ...over })).kind).toBe('walkPath')
  const there = { ...MEDIC_HANDS, ...over, at: STRUCK_AT }
  expect(brain.decide(world(there))).toEqual({ kind: 'hold', skill: SKILL.HEALING_HANDS })
  expect(brain.decide(world({ ...there, holding: SKILL.HEALING_HANDS }))).toEqual({ kind: 'fire' })
  return brain
}

test('#666 R1: a blow waits while the pig may not act, and is struck on a later step', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world(MEDIC_HANDS)).kind).toBe('walkPath')
  const there = { ...MEDIC_HANDS, at: STRUCK_AT, holding: SKILL.HEALING_HANDS }
  // exe: ai/executor-arms.md § The arms, 0x444CF0 — `Pig::MayAct` false
  // answers no FIRE and changes nothing (0x444FA5..0x444FB8).
  expect(brain.decide(world({ ...there, mayAct: false }))).toEqual({ kind: 'watch' })
  expect(brain.decide(world({ ...there, mayAct: false }))).toEqual({ kind: 'watch' })
  expect(brain.decide(world(there))).toEqual({ kind: 'fire' })
})

test('#505 R2: after the heal it steps back, BACK while the tile behind is open', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446BF0 — 52's FIRE counts
  // `[ai+0x45C]` (0x446C77..0x446C98); with it set, under 0x600 of the friend
  // the step back 0x44A9E0(record, 0) (0x446C1B..0x446C32), which answers
  // BACK when the tile 768 behind is open (0x44AADB..0x44AC04).
  const brain = healedBy()
  const after = world({ ...MEDIC_HANDS, at: STRUCK_AT, holding: SKILL.HEALING_HANDS })
  expect(brain.decide(after)).toEqual({ kind: 'stepBack', turn: 0 })
  expect(brain.explain?.()?.rung).toBe('heal-step-back')
  // …and every frame after it while it is near: never a second strike
  // (the count is tested for 3 at 0x446C93, never met).
  expect(brain.decide(world({ ...MEDIC_HANDS, at: { x: 0, z: 0 }, holding: SKILL.HEALING_HANDS }))).toEqual({
    kind: 'stepBack',
    turn: 0
  })
})

test('#505 R2: with the tile behind shut it turns too, the way a coin at its think chose', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, the step back — BACK with
  // `[ai+0x504]` when the tile 768 behind is shut (0x44ABFE..0x44AC04);
  // `[ai+0x504]` is 8 on an odd `rand`, 4 on an even one (0x444481..0x4444A0),
  // and bit 4 is LEFT, bit 8 RIGHT (ai/fire.md, 0x492BEF..0x492C8D). Facing
  // +z at z 850, the tile 768 behind is row 32 (z 82); its own is row 33.
  const shut: MapCells = { flags: (_tx, tz) => (tz === 32 ? 0x80 : 0), height: () => 0 }
  for (const [roll, turn] of [[0, -1], [0.75, 1]] as const) {
    const brain = healedBy({ cells: shut })
    const after = { ...MEDIC_HANDS, cells: shut, at: STRUCK_AT, holding: SKILL.HEALING_HANDS }
    expect(brain.decide(world({ ...after, roll: () => roll }))).toEqual({ kind: 'stepBack', turn })
    // The coin is the think's, held until the next reset, whatever the
    // stream says now.
    expect(brain.decide(world({ ...after, roll: () => 0.75 - roll }))).toEqual({ kind: 'stepBack', turn })
  }
})

test('#505 R2: farther than 0x600 it takes the head of the enemy list and thinks again with 0x2053', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446BF0 — at 0x600 or more from
  // the friend (0x4A8800, 0x446C27) the picker's head 0x448F70(pig, 1) and
  // a re-think with 0x2053 (0x446C3C..0x446C54): the enemy, and the shots
  // at it.
  const brain = healedBy()
  // 1536 from the friend at z 1000.
  const off = world({ ...MEDIC_HANDS, at: { x: 0, z: 1000 - 0x600 }, holding: SKILL.HEALING_HANDS })
  expect(brain.decide(off)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('heal-rethink')
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.skill, one.at?.x, one.at?.z])).toEqual([
    [Kind.Shot, SKILL.RIFLE, 0, 5000]
  ])
  // One unit nearer and it is still stepping back.
  const near = healedBy()
  const inside = world({ ...MEDIC_HANDS, at: { x: 0, z: 1000 - 0x600 + 1 }, holding: SKILL.HEALING_HANDS })
  expect(near.decide(inside)).toEqual({ kind: 'stepBack', turn: 0 })
})

test('#505 R2: on water, a wall or a mine of its own the step back thinks again instead', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, the step back — with its second
  // argument 0 and the pig's own tile water, a wall or a mine, a re-think
  // with 2, the blows (0x44A9F5..0x44AACC); on the friend that lists nothing,
  // and an empty list on a friend takes the head of the enemy list and thinks
  // with the full mask (ai/late-drop.md § An empty list, 0x4447B0..0x4447CB).
  // The medic's own tile is row 33 (z 850).
  for (const flags of [0x80, 0x40, 0x04]) {
    const own: MapCells = { flags: (_tx, tz) => (tz === 33 ? flags : 0), height: () => 0 }
    const brain = healedBy({ cells: own })
    expect(brain.decide(world({ ...MEDIC_HANDS, cells: own, at: STRUCK_AT, holding: SKILL.HEALING_HANDS }))).toEqual({
      kind: 'watch'
    })
    expect(brain.explain?.()?.rung).toBe('heal-step-back-rethink')
    expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.at?.z])).toEqual([[Kind.Shot, 5000]])
  }
})

test('#505 R2: while it may not act the heal’s arm stands', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446BF0 — no `Pig::MayAct`, 0
  // (0x446C08..0x446C18): nothing until the pig is its own again.
  const brain = healedBy()
  const after = { ...MEDIC_HANDS, at: STRUCK_AT, holding: SKILL.HEALING_HANDS }
  expect(brain.decide(world({ ...after, mayAct: false }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('heal-stand')
  expect(brain.decide(world(after))).toEqual({ kind: 'stepBack', turn: 0 })
})

// **#438: INTO A BUILDING OR A VEHICLE, kinds 0x80 and 0x200** (lib/game/boardArm.ts).
// The pig carries nothing, so the mount is the only deed the think lists.

/** A loaded BIG_GUN, empty and of no side, 3000 off the pig on the flat. */
const bigGun = (over: Partial<MountFact> = {}): MountFact => ({
  id: 50,
  mount: 'building',
  kind: 1,
  x: 3000,
  y: 0,
  z: 0,
  radius: 301,
  health: 100 * 128,
  magazine: [{ skill: 39, amount: 3 }],
  room: 1,
  aboard: 0,
  holder: null,
  ...over
})

/** A whole TANK, empty, 3000 off the pig the other way. */
const tank = (over: Partial<MountFact> = {}): MountFact => ({
  id: 60,
  mount: 'vehicle',
  kind: 3,
  x: -3000,
  y: 0,
  z: 0,
  radius: 400,
  health: 100 * 128,
  magazine: [{ skill: 47, amount: 1 }],
  room: 1,
  aboard: 0,
  holder: null,
  ...over
})

test('#438 R1: the door scan names the building, the pig asks for 61 without a step', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const order = brain.decide(world({ carrying: [], mounts: [bigGun()], doors: { building: 50, vehicle: null } }))
  // exe: ai/executor-arms.md § The arms, 0x445065..0x445072 — 0x3D020000.
  expect(order).toEqual({ kind: 'door', skill: 61 })
  expect(brain.explain?.()?.chose?.kind).toBe(Kind.IntoBuilding)
})

test('#438 R1: otherwise it walks to the building, radius half its shape, watching for its door', { tag: '@nodata' }, () => {
  const order = createGruntBrain().decide(world({ carrying: [], mounts: [bigGun()] }))
  // exe: ai/executor-arms.md § The arms, 0x4450EC..0x44510C — the walk to the
  // building's place with radius `+0xC` >> 1, the door scan asked first on every
  // step (0x445065).
  expect(order.kind).toBe('walkPath')
  if (order.kind !== 'walkPath') return
  expect(order.points[order.points.length - 1]).toEqual({ x: 3000, z: 0 })
  expect(order.radius).toBe(150)
  expect(order.door).toEqual({ mount: 'building', id: 50 })
})

test('#438 R1: "there" drops the plan for the next; the core refuses the walk and drops it at once', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x445111..0x445116 — the walk's −1
  // becomes −2; `ai/walk.md` § The walk, step 1 — past its walk the walk answers
  // "there" at once.
  const brain = createGruntBrain()
  const scene = { carrying: [], mounts: [bigGun()] }
  expect(brain.decide(world(scene)).kind).toBe('walkPath')
  brain.decide(world(scene))
  expect(brain.explain?.()?.rung).toBe('board-there')
  // …and the plan is gone: the list run out, the turn's re-think lists the
  // target once more (`ai/walk.md` § The turn, 0x441798; #594's specs).
  expect(brain.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.Target])
  // exe: ai/walk.md § The refusal — on the PC every search is refused: no path,
  // −2 (0x444A24..0x444A3A).
  const core = createGruntBrain()
  core.decide(world({ ...scene, patches: SHIPPED_PATCHES }))
  expect(core.explain?.()?.rung).toBe('board-no-path')
})

/** A building plan whose walk ends "there" runs the list out (#438 above):
 * the scene of the target once more, its target beyond 4096, the map's cells
 * open, the map script's point untaken. */
const LIST_RUN_OUT = {
  carrying: [],
  mounts: [bigGun()],
  foes: [foe({ z: 9000 })],
  cells: OPEN_CELLS,
  maxHealth: HALF_HEALTH
}

/** The brain with the list run out on foot: the walk to the building, then
 * its "there" (#438 R1 above). */
const ranOut = (over: Parameters<typeof world>[0] = {}): ReturnType<typeof createGruntBrain> => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...LIST_RUN_OUT, ...over })).kind).toBe('walkPath')
  brain.decide(world({ ...LIST_RUN_OUT, ...over }))
  expect(brain.explain?.()?.rung).toBe('board-there')
  return brain
}

test('#594 R1: the list run out on foot, the re-think lists the target once more at 10000 and keeps it', { tag: '@nodata' }, () => {
  const brain = ranOut()
  // exe: ai/walk.md § The turn, 0x441798 — the first time a turn runs out of
  // plans, a pig on foot re-thinks on its target with kind 0x10000 alone;
  // exe: ai/scorer-arms.md § Kinds 0x10000 and 0x20000, 0x443E1C..0x443E21 →
  // 0x443F5F — the record `{0x10000, pig, target, −1}` is a flat 10000, kept.
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.price, one.at])).toEqual([
    [Kind.Target, 10000, expect.objectContaining({ id: FOE_IDS })]
  ])
  // The shipped core: the walk to the building is refused and the plan dropped
  // at once (#438), and the re-think is the same (exe: 0x441798, the turn's
  // own; the scorer reads no walk).
  const core = createGruntBrain()
  core.decide(world({ ...LIST_RUN_OUT, patches: SHIPPED_PATCHES }))
  expect(core.explain?.()?.rung).toBe('board-no-path')
  expect(core.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.Target, 10000]])
})

test('#594 R2: the plan walks toward the target, faces it, then thinks again with 0x2003', { tag: '@nodata' }, () => {
  const brain = ranOut()
  // exe: ai/executor-arms.md § The arms, kind 0x10000, 0x4448C2..0x4448D1 —
  // 0x447A50(record, 0), the shot's walk with the skill −1 (§ 0x447A50 for
  // kinds 0x100, 0x400 and 0x10000). The line of the last shot comes first
  // (ai/walk/shot-walk.md, 0x447B7D): at the re-think count 1 that the
  // turn's re-think left, its point on a roll of 0.5 is (−3982, 5959)
  // (`LINE_WALLED` above), open here; the walk's radius is 1 (0x447D39).
  const order = brain.decide(world({ ...LIST_RUN_OUT, previous: 'done' }))
  expect(brain.explain?.()?.rung).toBe('walk-to-target')
  expect(brain.explain?.()?.chose?.kind).toBe(Kind.Target)
  expect(walkEnd(order)).toEqual({ end: { x: -3982, z: 5959 }, radius: 1 })
  // exe: 0x447D57..0x447D5F — the walk there turns the pig to face the target,
  // 0x448860(record, 0) facing `[ai+0x3C4]` (0x4488D8).
  const away = brain.decide(world({ ...LIST_RUN_OUT, previous: 'done', heading: Math.PI }))
  expect(away).toEqual({ kind: 'face', at: { x: 0, z: 9000 }, mount: null })
  expect(brain.explain?.()?.rung).toBe('target-face')
  // exe: 0x444901..0x444913 — its −1 with `[ai+0x4F8]` clear: a re-think with
  // 0x2003, the shots, blows and special kit. The building, kind 0x80, is not
  // in it, and the pig carries nothing, so the list is empty: SKIP TURN
  // (ai/late-drop.md § An empty list, 0x4447CE).
  expect(brain.decide(world({ ...LIST_RUN_OUT, previous: 'done' }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('target-rethink')
  expect(brain.explain?.()?.candidates).toEqual([])
  expect(brain.decide(world(LIST_RUN_OUT))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
})

test('#594 R2: no point chosen, the pig thinks again where it stands', { tag: '@nodata' }, () => {
  const walled = { ...LIST_RUN_OUT, tiles: LINE_WALLED }
  const brain = ranOut(walled)
  // exe: ai/walk/shot-walk.md, 0x447C8C..0x447CA5 — beyond 4096, an odd
  // re-think count takes the line again, walled off here, so no point is
  // chosen: −1 at once (0x447D07 → 0x447AB2), no facing, and the arm's
  // re-think with 0x2003 (ai/executor-arms.md, 0x444901..0x444913).
  expect(brain.decide(world({ ...walled, heading: Math.PI }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('target-rethink')
})

test('#594 R2: the re-think after it lists the shot again, and the shot walks again', { tag: '@nodata' }, () => {
  // The rifle's shot given up for a box on its line (R2 of the aim above), the
  // list run out: the target once more.
  const wall: Obstacle = {
    id: 1, x: 0, z: 2093, top: -200, bottom: 0, halfX: 100, halfZ: 50, turn: 0, sloped: false
  }
  const blocked = world({ holding: SKILL.RIFLE, foes: [foe({ z: 3000 })], solids: [wall] })
  const brain = createGruntBrain()
  afterWalk(brain, blocked)
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
  expect(brain.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.Target])
  // Its walk, ended where it began, then the re-think: exe: 0x444901..0x444913
  // — 0x2003 lists the rifle's shot (kind 1) on the target, and `[ai+0x47C]` =
  // 0 lets that shot walk again (0x445B60).
  expect(brain.decide(blocked).kind).toBe('walkPath')
  expect(brain.explain?.()?.rung).toBe('walk-to-target')
  brain.decide(blocked)
  expect(brain.explain?.()?.rung).toBe('target-rethink')
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.skill])).toEqual([[Kind.Shot, SKILL.RIFLE]])
  expect(brain.decide(blocked).kind).toBe('walkPath')
  expect(brain.explain?.()?.rung).toBe('walk-to-shoot')
})

test('#594 R2: on the PC the walk is refused, and the pig thinks again where it stands', { tag: '@nodata' }, () => {
  const core = createGruntBrain()
  const shipped = { ...LIST_RUN_OUT, patches: SHIPPED_PATCHES }
  core.decide(world(shipped))
  expect(core.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.Target])
  // exe: ai/executor-arms.md § 0x447A50 for kinds 0x100, 0x400 and 0x10000 —
  // on the PC every walk is refused (ai/walk/refusal.md), so kind 0x10000
  // re-thinks on the first call that reaches 0x447A50 (0x4448D9..0x444913).
  expect(core.decide(world(shipped))).toEqual({ kind: 'watch' })
  expect(core.explain?.()?.rung).toBe('target-rethink')
})

test('#594 R2: in a building the plan gives the target up', { tag: '@nodata' }, () => {
  const brain = ranOut()
  // A pig that has climbed in while it holds the plan (ai/kind-10000-inside.md
  // § The window: the climb into a building).
  // exe: ai/executor-arms.md § The arms, kind 0x10000, 0x4448A8..0x4448BF —
  // the record's pig in state 4: the give-up 0x449FC0(0). With one enemy the
  // list is spent (0x44A023), the pig holds no slot of 19..34 (0x44A990), the
  // head becomes the target and the re-think with 0x20000 finds nothing in an
  // empty magazine (ai/inside.md § A failed plan, and the give-up, step 3):
  // SKIP TURN.
  const inBuilding = { ...LIST_RUN_OUT, ...sitting(TENT_S) }
  expect(brain.decide(world(inBuilding))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('target-give-up')
  expect(brain.decide(world(inBuilding))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
})

/** The scene of the target once more with the line walled off (#594 R2
 * above), turn after turn on one brain. */
const WALLED_RUN_OUT = { ...LIST_RUN_OUT, tiles: LINE_WALLED }

/**
 * **One turn of it, up to the first step of the target's arm**: the rung that
 * step answers. The turn's re-think leaves the re-think count at 1, and beyond
 * 4096 at an odd count the first test of the shot's walk advances on the
 * target only when it is the pig this one last dealt with, `[pig+0x80]`
 * (exe: ai/walk/shot-walk.md, 0x447C2C..0x447C87; unit/shotWalk.spec.ts R1):
 * then the arm walks. Otherwise the line, walled off, chooses nothing and the
 * arm thinks again where it stands (0x447C8C..0x447CA5, 0x444901..0x444913).
 */
const targetArmStep = (brain: ReturnType<typeof createGruntBrain>, over: Parameters<typeof world>[0] = {}): Order => {
  brain.reset()
  expect(brain.decide(world({ ...WALLED_RUN_OUT, ...over })).kind).toBe('walkPath')
  brain.decide(world({ ...WALLED_RUN_OUT, ...over }))
  expect(brain.explain?.()?.rung).toBe('board-there')
  return brain.decide(world({ ...WALLED_RUN_OUT, ...over }))
}

/** Where the first test's advance ends on the foe 9000 up +z: a third of the
 * way, 9000 − 6000 (exe: ai/walk/choosers.md, 0x447EE8..0x447F35), with the
 * radius 1 of the walk of kind 0x10000 (ai/executor-arms.md, 0x447D39). */
const ADVANCED_ON_TARGET = { end: { x: 0, z: 3000 }, radius: 1 }

test('#613 R2: an arm whose re-think lists nothing answers 65 SKIP TURN, and the target becomes the pig last dealt with', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // The first turn: dealt with no one, the arm thinks again where it stands,
  // and with nothing carried and no building in 0x2003 its list is empty.
  expect(targetArmStep(brain)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('target-rethink')
  expect(brain.explain?.()?.candidates).toEqual([])
  expect(brain.decide(world(WALLED_RUN_OUT))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  // exe: ai/skip-turn-dealt.md — the re-think's give-up 0x449FC0(1) answers
  // 0x41020000 (0x4447CE..0x4447D9), the arm hands it back (0x444913), the
  // executor too (0x44435E), and the turn's tail, on 65, writes the target
  // `[ai+0x3C4]` into `[pig+0x80]` (0x441817..0x44183F). So the next turn the
  // first test advances on it.
  const order = targetArmStep(brain)
  expect(brain.explain?.()?.rung).toBe('walk-to-target')
  expect(walkEnd(order)).toEqual(ADVANCED_ON_TARGET)
})

test('#613 R2: a SCOUT’s give-up asks for 55 HIDE, and the pig last dealt with is not written', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const scout = { rank: 8 }
  expect(targetArmStep(brain, scout)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('target-rethink')
  expect(brain.decide(world({ ...WALLED_RUN_OUT, ...scout }))).toEqual({ kind: 'hold', skill: SKILL.HIDE })
  // exe: ai/skip-turn-dealt.md, 0x441817 — the tail compares the answer with
  // 0x41020000 alone; 0x37020000, 55 HIDE, passes it by, so `[pig+0x80]` is
  // not written and the next turn the arm thinks again where it stands.
  expect(targetArmStep(brain, scout)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('target-rethink')
})

test('#613 R1: a turn whose think lists nothing leaves the pig last dealt with as it was', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // The first turn writes the target (R2 above).
  targetArmStep(brain)
  expect(brain.explain?.()?.rung).toBe('target-rethink')
  brain.decide(world(WALLED_RUN_OUT))
  // The second: nothing carried and nothing to climb into, the think lists
  // nothing and the pig skips. exe: ai/skip-turn-dealt.md, 0x441914..0x441929
  // — the think asks for 65 SKIP TURN and its answer is the turn's (0x4415F3),
  // never through the tail 0x441817..0x44183F: `[pig+0x80]` is not written.
  brain.reset()
  expect(brain.decide(world({ ...WALLED_RUN_OUT, mounts: [] }))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  expect(brain.explain?.()?.rung).toBe('pass-nothing')
  expect(brain.explain?.()?.candidates).toEqual([])
  // The third: still the target, so the first test advances on it.
  const order = targetArmStep(brain)
  expect(brain.explain?.()?.rung).toBe('walk-to-target')
  expect(walkEnd(order)).toEqual(ADVANCED_ON_TARGET)
})

test('#438: the building destroyed since the think: the plan is dropped for the next', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ carrying: [], mounts: [bigGun()] })).kind).toBe('walkPath')
  // exe: ai/plan-mount-freed.md — the record keeps a pointer to the freed
  // building; its two tests cannot hold, the walk on the PC answers −2 whatever
  // it reads, and the turn drops the plan for the next (0x4416E4).
  brain.decide(world({ carrying: [], mounts: [] }))
  expect(brain.explain?.()?.rung).toBe('board-freed')
})

test('#438 R1: in its gun it faces the target, then thinks again', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const gun = bigGun({ aboard: 1, holder: 0 })
  expect(brain.decide(world({ carrying: [], mounts: [bigGun()], doors: { building: 50, vehicle: null } }))).toEqual({
    kind: 'door',
    skill: 61
  })
  const inside = { id: 50, mount: 'building' as const, kind: 1, magazine: [...gun.magazine] }
  // exe: ai/executor-arms.md § The arms, 0x445013 — 0x448860(record, 0) turns to
  // the target first.
  const turned = brain.decide(world({ carrying: [], mounts: [gun], inside, heading: Math.PI / 2 }))
  expect(turned).toEqual({ kind: 'face', at: { x: 0, z: NEAR }, mount: 'building' })
  // …and faced, the re-think with 0x2043 (0x44503C..0x445047).
  brain.decide(world({ carrying: [], mounts: [gun], inside, heading: 0 }))
  expect(brain.explain?.()?.rung).toBe('board-rethink')
})

test('#438 R1: in its tent it gives the target up', { tag: '@nodata' }, () => {
  const tent = bigGun({ kind: 6, magazine: [], health: 30 * 128 })
  const brain = createGruntBrain()
  // A tent is listed for a pig under a quarter of its health (0x443246).
  expect(brain.decide(world({ carrying: [], mounts: [tent], doors: { building: 50, vehicle: null }, maxHealth: LOW_HEALTH }))).toEqual({
    kind: 'door',
    skill: 61
  })
  const inside = { id: 50, mount: 'building' as const, kind: 6, magazine: [] }
  // exe: ai/executor-arms.md § The arms, 0x445005..0x445057 — 0x43F930 answers 3
  // for a TENT_S: the give-up 0x449FC0(0).
  brain.decide(world({ carrying: [], mounts: [{ ...tent, aboard: 1, holder: 0 }], inside }))
  expect(brain.explain?.()?.rung).toBe('board-give-up')
})

test('#438 R2: the door scan names the vehicle: 60, or a wait while something is in hand', { tag: '@nodata' }, () => {
  const scene = { carrying: [], mounts: [tank()], doors: { building: null, vehicle: 60 } }
  // exe: ai/executor-arms.md § The arms, 0x445200..0x445222.
  expect(createGruntBrain().decide(world(scene))).toEqual({ kind: 'door', skill: 60 })
  const holding = createGruntBrain()
  expect(holding.decide(world({ ...scene, holding: SKILL.SKIP_TURN }))).toEqual({ kind: 'watch' })
  expect(holding.explain?.()?.rung).toBe('board-wait')
})

test('#438 R2: otherwise it walks to the vehicle with radius 0, and "there" keeps the plan', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const scene = { carrying: [], mounts: [tank()] }
  const order = brain.decide(world(scene))
  // exe: ai/executor-arms.md § The arms, 0x445289..0x4452AB — radius 0, the walk's
  // answer handed back as it is.
  expect(order.kind).toBe('walkPath')
  if (order.kind !== 'walkPath') return
  expect(order.points[order.points.length - 1]).toEqual({ x: -3000, z: 0 })
  expect(order.radius).toBe(0)
  expect(order.door).toEqual({ mount: 'vehicle', id: 60 })
  // "There" from then on: the plan kept, nothing done, every step.
  for (let step = 0; step < 2; step++) {
    expect(brain.decide(world(scene))).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('board-there')
  }
})

test('#438 R2: in a vehicle it faces the target and thinks again about its shots', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ carrying: [], mounts: [tank()], doors: { building: null, vehicle: 60 } }))).toEqual({
    kind: 'door',
    skill: 60
  })
  const seated = tank({ aboard: 1, holder: 0 })
  const inside = { id: 60, mount: 'vehicle' as const, kind: 3, magazine: [...seated.magazine] }
  // exe: ai/executor-arms.md § The arms, 0x4451CF..0x4451F2 — state 3: 0x448860,
  // then a re-think with 1.
  expect(brain.decide(world({ carrying: [], mounts: [seated], inside, heading: -1 }))).toEqual({
    kind: 'face',
    at: { x: 0, z: NEAR },
    mount: 'vehicle'
  })
  brain.decide(world({ carrying: [], mounts: [seated], inside, heading: 0 }))
  expect(brain.explain?.()?.rung).toBe('board-rethink')
})

/** A pig seated in a TANK at the world's middle, its magazine as given. */
const seatedTank = (magazine: MountFact['magazine']): Pick<Parameters<typeof world>[0], 'carrying' | 'mounts' | 'inside'> => ({
  carrying: [],
  mounts: [tank({ aboard: 1, holder: 0, x: 0, z: 0, magazine })],
  inside: { id: 60, mount: 'vehicle', kind: 3, magazine: [...magazine] }
})

test('#688 R2: a TANK that will not turn sends its pig out through the door, or holds it while its hand is full', { tag: '@nodata' }, () => {
  // exe: ai/vehicle-driver.md § It turns the hull, 0x448BE8..0x448CA0 — the
  // fire gives the shot up for the get-out arm with the shot's record,
  // 0x4452C0 from a vehicle: with nothing in hand it asks for 60 VEHICLE
  // INOUT, with something in hand it answers 0 and the fire runs again
  // (ai/executor-arms.md § The arms, kinds 0x100 and 0x400).
  const scene = { ...seatedTank([{ skill: SKILL.TANK_AIRBURST, amount: 1 }]), foes: [foe({ z: 3000 })], patches: SHIPPED_PATCHES }
  const empty = createGruntBrain()
  expect(empty.decide(world(scene)).kind).toBe('shoot')
  expect(empty.decide(world({ ...scene, previous: 'getOut' }))).toEqual({ kind: 'door', skill: 60 })
  const full = createGruntBrain()
  expect(full.decide(world({ ...scene, holding: SKILL.TANK_AIRBURST })).kind).toBe('shoot')
  expect(full.decide(world({ ...scene, holding: SKILL.TANK_AIRBURST, previous: 'getOut' }))).toEqual({ kind: 'watch' })
  expect(full.explain?.()?.rung).toBe('fire-get-out-wait')
})

test('#688 R3: within 300 of its target a pig in a TANK turns the hull to face it, then takes 0x43 in hand', { tag: '@nodata' }, () => {
  // exe: ai/vehicle-blow.md § How 0x43 comes into the hand — in a vehicle kind
  // 2 is the one record of 0x43 (0x441D1E..0x441D46); nearer than 300 its arm
  // turns to face the target (0x448860 at 0x444EEB), the hull's yaw being the
  // seated pig's (ai/vehicle-driver.md, the seat 0x49A490), then asks for
  // 0x43 (0x444F82..0x444F96).
  const scene = { ...seatedTank([]), foes: [foe({ z: 200 })], patches: SHIPPED_PATCHES }
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...scene, heading: Math.PI }))).toEqual({ kind: 'face', at: { x: 0, z: 200 }, mount: 'vehicle' })
  expect(brain.explain?.()?.chose).toMatchObject({ kind: Kind.Blow, skill: 0x43 })
  // Facing (+z is the bearing 1024): 0x448860 answers 0, and the skill is asked for.
  expect(brain.decide(world({ ...scene, heading: 0 }))).toEqual({ kind: 'hold', skill: 0x43 })
})

test('#688 R4: a computer pig in a TANK is never given a walk: its blow at 300 or more is dropped, not driven to', { tag: '@nodata' }, () => {
  // exe: ai/vehicle-driver.md § It never drives forward — the drive is byte 1
  // of `[ai+0x11C]`, and the one writer of it is the walk 0x444920 past its
  // path search (0x444C22..0x444C53); the walk refuses on the PC before any
  // of its writes (0x4449F5..0x444A3A), so kind 2's walk at 300 or more
  // (0x444EB7..0x444EDD) answers −2 and the plan is dropped for the next.
  const forward = (order: Order): boolean =>
    order.kind === 'walkPath' || order.kind === 'walkTo' || (order.kind === 'keys' && order.walk === 1)
  for (const z of [200, 1000, 3000]) {
    for (const magazine of [[], [{ skill: SKILL.TANK_AIRBURST, amount: 1 }]]) {
      const scene = { ...seatedTank(magazine), foes: [foe({ z })], patches: SHIPPED_PATCHES }
      const brain = createGruntBrain()
      for (const heading of [Math.PI, 0, 0, 0]) {
        const order = brain.decide(world({ ...scene, heading, previous: 'done' }))
        expect(forward(order), `${z} ${magazine.length} ${brain.explain?.()?.rung}`).toBe(false)
      }
    }
  }
  const far = { ...seatedTank([]), foes: [foe({ z: 1000 })] }
  const shipped = createGruntBrain()
  shipped.decide(world({ ...far, patches: SHIPPED_PATCHES }))
  expect(shipped.explain?.()?.rung).toBe('blow-no-path')
  // The walk patch (docs/facts/exe-fixes.md) lets that walk run, and the hull
  // would be driven: the refusal is what keeps a tank where it stands.
  expect(createGruntBrain().decide(world(far)).kind).toBe('walkPath')
})

test('#438: a building is priced as kind 0x80 prices it, and kept over nothing', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  brain.decide(world({ carrying: [], mounts: [bigGun({ aboard: 1 })] }))
  // exe: ai/scorer-arms.md § Kind 0x80, 0x443013..0x443028 — a full building is
  // priced 0 and not kept; with nothing else listed the turn is SKIP TURN.
  expect(brain.explain?.()?.candidates).toEqual([])
})

// **#501: OUT OF A BUILDING OR A VEHICLE, kinds 0x100 and 0x400**
// (lib/game/leaveArm.ts, lib/game/leaveWalk.ts).

/** A SHELTER, kind 5 in the remake's count (`[B+0xD4]` 4), standing whole
 * where the pig left it: 1000 off along +x unless a test moves it. */
const SHELTER_KIND = 5
const shelter = (over: Partial<MountFact> = {}): MountFact => ({
  id: 51,
  mount: 'building',
  kind: SHELTER_KIND,
  x: 1000,
  y: 0,
  z: 0,
  radius: 300,
  health: 100 * 128,
  magazine: [],
  room: 2,
  aboard: 0,
  holder: null,
  ...over
})

/** The pig sitting in it. */
const inShelter = { id: 51, mount: 'building' as const, kind: SHELTER_KIND, magazine: [] }

test('#501 R1: healthy in its shelter it prices getting out and asks for 61 where it sits', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // A pig at its ceiling of 50 points in a whole shelter that holds no round.
  const order = brain.decide(world({ inside: inShelter, maxHealth: 50, mounts: [shelter({ x: 0, aboard: 1, holder: 0 })] }))
  // exe: ai/scorer-arms.md § Kind 0x100, 0x44340E..0x443430 — a SHELTER at
  // half its ceiling or more is 5 × its health in points, 250; the lister
  // offers a pig inside nothing else here (ai/inside.md § What the lister
  // offers a pig inside: no blow, no crate, the shelter's empty magazine).
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.OutOfBuilding, 250]])
  // exe: ai/executor-arms.md § The arms, 0x445175 — 61 BUILDING INOUT, with no
  // walk and no FIRE.
  expect(order).toEqual({ kind: 'door', skill: 61 })
})

test('#501 R1: with something in hand it answers 0 and the pig waits', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // exe: ai/executor-arms.md § The arms, 0x44517F..0x44518E.
  expect(brain.decide(world({ inside: inShelter, maxHealth: 50, holding: SKILL.RIFLE }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('leave-wait')
})

test('#501 R1: out of it, on the PC it thinks again at once as a pig on foot', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ inside: inShelter, maxHealth: 50, patches: SHIPPED_PATCHES }))).toEqual({ kind: 'door', skill: 61 })
  // Out: 0x447A50 for the shelter. The foe stands within 4096, the line's
  // search is refused and nothing else is chosen: −1 at once (`ai/inside.md`
  // § Getting out; ai/walk/refusal.md), and the re-think 0x2043 lists the
  // rifle on foot (0x44519D..0x4451AD).
  const out = world({ maxHealth: 50, mounts: [shelter()], patches: SHIPPED_PATCHES })
  expect(brain.decide(out)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('leave-rethink')
  expect(brain.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.Shot])
  // …and the same turn it fires its own weapon.
  expect(shot(brain.decide(out))).toBe(SKILL.RIFLE)
})

test('#501 R1, R3: with the walk patch it walks out, faces the shelter, then thinks again', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ inside: inShelter, maxHealth: 50 }))).toEqual({ kind: 'door', skill: 61 })
  // Out on the open field: the line of the last shot is the first chooser
  // (0x447B7D); its point, (−3134, 7568) for a foe up +z on the neutral roll
  // (unit/shotLine.spec.ts), has a path, and the walk takes it with radius 1
  // (0x447D39).
  const keeps: unknown[] = []
  const out = (heading: number): AiWorld => {
    const scene = world({ maxHealth: 50, mounts: [shelter()], cells: OPEN_CELLS, heading })
    const paths = scene.pathObject
    return {
      ...scene,
      pathObject: () => {
        const inner = paths()
        return {
          start: inner.start,
          find: (to, nodes, reach, keep) => {
            keeps.push(keep)
            return inner.find(to, nodes, reach, keep)
          }
        }
      }
    }
  }
  const order = brain.decide(out(0))
  expect(order.kind).toBe('walkPath')
  if (order.kind !== 'walkPath') return
  expect(order.points[order.points.length - 1]).toEqual({ x: -3134, z: 7568 })
  expect(order.radius).toBe(1)
  // R3 — exe: ai/executor-arms.md § The arms, 0x445138..0x445145: the arm
  // wrote `[ai+0x108]` = the shelter while the pig sat in it, and every search
  // of the walk out leaves it unringed (ai/path-search.md § The other pigs,
  // 0x4625FA).
  expect(keeps.length).toBeGreaterThan(0)
  for (const keep of keeps) expect(keep).toEqual({ mount: 51 })
  // There: 0x448860 handed the record's shelter (0x447D57..0x447D5F), at +x.
  expect(brain.decide(out(0))).toEqual({ kind: 'face', at: { x: 1000, z: 0 }, mount: null })
  // Faced: −1, and the re-think 0x2043 on foot (0x44519D..0x4451AD).
  brain.decide(out(Math.PI / 2))
  expect(brain.explain?.()?.rung).toBe('leave-rethink')
  expect(brain.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.Shot])
  // `[ai+0x47C]` set by the walk out (0x447D7A): the shot does not walk again.
  expect(shot(brain.decide(out(Math.PI / 2)))).toBe(SKILL.RIFLE)
})

test('#501 R1: a gunner that has run through every enemy re-thinks to get out, alone priced 10000', { tag: '@nodata' }, () => {
  // A loaded PILLBOX, its one foe's line blocked, a GRENADE in the pig's own
  // kit. exe: ai/walk.md § The turn, 0x44178F — the list run out, a pig in a
  // building gives up at once; the give-up 0x449FC0 finds no next target
  // (0x44A023) and, in a building with a slot of 19..34 that has an amount
  // (0x44A990), re-thinks with 0x100 (0x44A067). The re-think starts with the
  // target 0: the list built again and the picker's target first
  // (ai/rethink-no-target.md § A re-think that starts with 0).
  const pillbox = { id: 9, mount: 'building' as const, kind: PILLBOX, magazine: [{ skill: 45, amount: 3 }] }
  const scene = (holding: number | null): AiWorld =>
    world({
      holding,
      inside: pillbox,
      carrying: [{ skill: SKILL.GRENADE, amount: 3 }],
      foes: [foe({ z: 3000 })],
      solids: [ON_THE_LINE]
    })
  const brain = createGruntBrain()
  brain.decide(scene(45))
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
  // exe: ai/scorer-arms.md § Kind 0x100 — a loaded, whole PILLBOX is 0, and
  // asked alone (the mask exactly 0x100, 0x441B7E..0x441B92) 0 is 10000
  // (0x443434..0x44344F).
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.OutOfBuilding, 10000]])
  // Nothing in hand: 61 (0x445175).
  expect(brain.decide(scene(null))).toEqual({ kind: 'door', skill: 61 })
})

test('#501 R2: in a vehicle with no round left it gets out through 60', { tag: '@nodata' }, () => {
  const inTank = { id: 60, mount: 'vehicle' as const, kind: 3, magazine: [{ skill: 47, amount: 0 }] }
  const brain = createGruntBrain()
  const order = brain.decide(world({ inside: inTank, carrying: [] }))
  // exe: ai/scorer-arms.md § Kind 0x400, 0x44368F..0x4436B1 — no cell with an
  // amount, +1000; the foe stands 4000 off, so the crowd round it is the pig
  // alone and nobody of its side, 1, not 0 or less (0x443664..0x443687).
  const out = (brain.explain?.()?.candidates ?? []).find((one) => one.kind === Kind.OutOfVehicle)
  expect(out?.price).toBe(1000)
  expect(brain.explain?.()?.chose?.kind).toBe(Kind.OutOfVehicle)
  // exe: ai/executor-arms.md § The arms, 0x445305 — 60 VEHICLE INOUT.
  expect(order).toEqual({ kind: 'door', skill: 60 })
})

// **#456: A COMPUTER PIG INSIDE — what its turn comes to** (`ai/inside.md`
// § Each building). The prices are lib/game/shotPrice.ts and
// lib/game/leavePrice.ts, the carrying out the rungs above; these pin the turn
// the player sees.

/** A BIG_GUN's magazine as the constructor fills it: 39 three times, 40..44
 * once each (ai/inside.md, the head; weapons/artillery.md). */
const BIG_GUN_ROUNDS = [
  { skill: 39, amount: 3 },
  { skill: 40, amount: 1 },
  { skill: 41, amount: 1 },
  { skill: 42, amount: 1 },
  { skill: 43, amount: 1 },
  { skill: 44, amount: 1 }
]

/** The pig sitting in a loaded BIG_GUN, kind 1 in the remake's count. */
const inBigGun = { id: 50, mount: 'building' as const, kind: 1, magazine: BIG_GUN_ROUNDS }

test('#456 R1: a BIG_GUN never shells a target within 2560, and skips its turn', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // The nearest enemy 2560 off, and another far beyond it.
  const order = brain.decide(world({ inside: inBigGun, carrying: [], foes: [foe({ z: 0xa00 }), foe({ z: 9000 })] }))
  // exe: ai/inside.md § Kind 1, the building's rounds — 39..44 are lobbed
  // (0x4428E4..0x44292C), and at a target within 0xA00 the price is 0
  // (0x442952 `cmp ecx, 0xa00`, 0x442958 `jle`): nothing kept. Getting out of
  // a loaded, whole gun is 0 too (§ Kind 0x100, 0x4433B1..0x4433DD).
  expect(brain.explain?.()?.candidates).toEqual([])
  // exe: ai/inside.md § A failed plan, and the give-up — the think with an
  // enemy target and an empty list asks for SKIP TURN and calls the give-up
  // with 1 (0x441914..0x441929), which skips at once (0x449FEA): the far
  // enemy is never tried.
  expect(order).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  expect(brain.explain?.()?.rung).toBe('pass-nothing')
})

test('#456 R1: beyond 2560 the same gun shells its target', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const order = brain.decide(world({ inside: inBigGun, carrying: [], foes: [foe({ z: 0xa01 })] }))
  // exe: 0x442952..0x442958 — one past 0xA00 the shells are priced, each cell
  // with an amount (0x441FF1..0x442072), in magazine order before the sort.
  const listed = brain.explain?.()?.candidates ?? []
  expect(listed.map((one) => one.kind)).toEqual(listed.map(() => Kind.Shot))
  expect([...listed.map((one) => one.skill)].sort((a, b) => a - b)).toEqual([39, 40, 41, 42, 43, 44])
  expect(order).not.toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
})

/** A building kind in the remake's count (lib/game/buildings.ts): the exe's
 * `[bld+0xD4]` plus one. */
const M_TENT1 = 2
const TENT_S = 6

/** The pig sitting in a building of `kind` that holds no round, whose
 * health is `points` points (whole: 100). */
const sitting = (kind: number, points = 100): { inside: AiWorld['acting']['inside']; mounts: MountFact[] } => ({
  inside: { id: 51, mount: 'building', kind, magazine: [], hinge: null },
  mounts: [shelter({ kind, x: 0, aboard: 1, holder: 0, health: points * 128 })]
})

test('#456 R2: in a medic tent it gets out above a quarter of its health, and stays at a quarter', { tag: '@nodata' }, () => {
  // The acting pig has 50 points (the fixture's); its ceiling sets the quarter.
  // exe: ai/scorer-arms.md § Kind 0x100, 0x4433E2..0x443409 — more than
  // ceiling × 0.25 (0x4BC6D0): +1000; else −500, not kept.
  const healthy = createGruntBrain()
  expect(healthy.decide(world({ ...sitting(M_TENT1), carrying: [], maxHealth: 199 }))).toEqual({ kind: 'door', skill: 61 })
  expect(healthy.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.OutOfBuilding, 1000]])
  // At a quarter it stays in, and with nothing else listed the turn is SKIP
  // TURN (ai/inside.md § Each building, M_TENT1, M_TENT2: "stays, heals and
  // skips its turn"; 0x441914).
  const hurt = createGruntBrain()
  expect(hurt.decide(world({ ...sitting(M_TENT1), carrying: [], maxHealth: 200 }))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  expect(hurt.explain?.()?.candidates).toEqual([])
  // …unless the tent is under 25 points: +1000 first (0x443386..0x443397), so
  // 500 at a quarter, and out.
  const broken = createGruntBrain()
  expect(broken.decide(world({ ...sitting(M_TENT1, 24), carrying: [], maxHealth: 200 }))).toEqual({ kind: 'door', skill: 61 })
  expect(broken.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.OutOfBuilding, 500]])
})

test('#456 R2: in a shelter or a plain tent it gets out at half its health, and stays under half', { tag: '@nodata' }, () => {
  for (const kind of [SHELTER_KIND, TENT_S]) {
    // exe: ai/scorer-arms.md § Kind 0x100, 0x44340E..0x443430 — the pig's
    // points not under half its ceiling (`sar ecx, 1`, `jl`): 5 × its points.
    const half = createGruntBrain()
    expect(half.decide(world({ ...sitting(kind), carrying: [], maxHealth: 101 })), `kind ${kind}`).toEqual({ kind: 'door', skill: 61 })
    expect(half.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.OutOfBuilding, 250]])
    // Under half: nothing, not kept; it stays and skips its turn (ai/inside.md
    // § Each building, SHELTER, TENT_S).
    const under = createGruntBrain()
    expect(under.decide(world({ ...sitting(kind), carrying: [], maxHealth: 102 })), `kind ${kind}`).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
    expect(under.explain?.()?.candidates).toEqual([])
    // …unless the building is under 25 points: +1000 at any health
    // (0x443386..0x443397).
    const broken = createGruntBrain()
    expect(broken.decide(world({ ...sitting(kind, 24), carrying: [], maxHealth: 102 })), `kind ${kind}`).toEqual({ kind: 'door', skill: 61 })
    expect(broken.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.OutOfBuilding, 1000]])
  }
})

test('#456 R2: under half in a shelter, with no target left it gets out when it carries a grenade', { tag: '@nodata' }, () => {
  // Under half its ceiling in a shelter, a whole TANK 3000 off, one enemy, and
  // the shipped core: the walk to the tank is refused.
  const scene = (carrying: { skill: number; amount: number }[]): AiWorld => {
    const seat = sitting(SHELTER_KIND)
    return world({ ...seat, mounts: [...seat.mounts, tank()], carrying, maxHealth: 500, patches: SHIPPED_PATCHES })
  }
  const brain = createGruntBrain()
  brain.decide(scene([{ skill: SKILL.GRENADE, amount: 1 }]))
  // exe: ai/scorer-arms.md § Kind 0x200 — the tank, less 250 for a pig in a
  // building with no round (0x4435D0..0x443632), is the only deed kept and the
  // plan; its walk is refused (ai/walk/refusal.md), −2 (0x4452AB).
  expect(brain.explain?.()?.chose?.kind).toBe(Kind.IntoVehicle)
  expect(brain.explain?.()?.rung).toBe('board-no-path')
  // exe: ai/inside.md § A failed plan, and the give-up — the list run out, a
  // pig in a building gives up at once (0x44178F); no next target (0x44A01C),
  // a slot of 19..34 with an amount (0x44A990): the re-think with 0x100 alone
  // (0x44A067), where getting out's 0 is 10000 (0x443434..0x44344F)…
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.OutOfBuilding, 10000]])
  // …and the door, with nothing in hand (0x445175).
  expect(brain.decide(scene([{ skill: SKILL.GRENADE, amount: 1 }]))).toEqual({ kind: 'door', skill: 61 })
  // Without one: the head of the enemy list and the re-think with 0x20000
  // (0x44A092..0x44A0B5), which lists the shelter's empty magazine; nothing,
  // and SKIP TURN.
  const empty = createGruntBrain()
  empty.decide(scene([]))
  expect(empty.decide(scene([]))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
})

/** The long move's scene: the late drop's walk plan, on A, the foe 9000 up
 * the axis, with a second foe B off to the side, hidden at the turn's first
 * think so the opening pick cannot take it (a hidden pig is never an enemy
 * to the picker, lib/game/targetPick.ts). `now` rewrites the pig list as it
 * stands at a later decision. */
const LONG_A = { x: 0, y: 0, z: 9000, health: 50 }
const LONG_B = { x: 5200, y: 0, z: 9000, health: 50 }
const longMove = (over: { at?: { x: number; z: number }; timeLeft: number }, now: (pig: FieldPig) => FieldPig): AiWorld => {
  const scene = world({ ...FAR, foes: [LONG_A, LONG_B], ...over })
  return { ...scene, field: scene.field.map(now) }
}
const hiding = (id: number) => (pig: FieldPig): FieldPig => (pig.id === id ? { ...pig, hidden: true } : pig)
/** Where the long move carries the pig: 5200 across, past 5120. */
const CARRIED = { x: 5200, z: 0 }
/** Whom a decision's list is about. */
const listedAt = (brain: ReturnType<typeof createGruntBrain>): [number, number, number | undefined, number | undefined][] =>
  (brain.explain?.()?.candidates ?? []).map((one) => [one.kind, one.skill, one.at?.x, one.at?.z])

test('#530 R1: carried 5120 or more, the re-think keeps its target, now hidden', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(longMove({ timeLeft: 30 }, hiding(FOE_IDS + 1))).kind).toBe('walkPath')
  expect(listedAt(brain).map(([, , x, z]) => [x, z])).toEqual([[LONG_A.x, LONG_A.z]])
  // Carried 5200 across; A is now hidden, B in the open. The late drop's
  // re-think with 0x20000 (ai/late-drop.md § The gate, 0x4416B4..0x4416BF).
  expect(brain.decide(longMove({ at: CARRIED, timeLeft: 5 }, hiding(FOE_IDS)))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
  // exe: ai/rethink-long-move.md § The re-think's call, 0x444632 — the
  // picker answers nothing there (`[ai+0x110]` clear, 0x444716;
  // 0x448F79..0x448F8B), so the re-think lists on the target it had, A
  // (`[ai+0x3C4]` as 0x4444AC left it).
  expect(listedAt(brain)).toEqual([[Kind.Stand, SKILL.RIFLE, LONG_A.x, LONG_A.z]])
  // A fresh pick from there takes B: a turn's first think on the same pig
  // list (exe: ai/walk-choice.md § The opening target; a hidden pig is no
  // enemy there, 0x448FBE..0x448FF4).
  const fresh = createGruntBrain()
  fresh.decide(longMove({ at: CARRIED, timeLeft: 30 }, hiding(FOE_IDS)))
  expect(listedAt(fresh).map(([, , x, z]) => [x, z])).toEqual([[LONG_B.x, LONG_B.z]])
})

test('#530 R1: carried 5120 or more, a medic’s re-think keeps the friend it was healing', { tag: '@nodata' }, () => {
  // The medic's scene of #505 with a MEDIC DART as well: its plan is the
  // walk to lay its hands on the friend 1000 up the axis (exe:
  // ai/executor-arms.md § The arms, 0x444CF0).
  const scene = { ...MEDIC_HANDS, carrying: [...MEDIC_HANDS.carrying, { skill: SKILL.MEDIC_DART, amount: UNLIMITED }] }
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...scene, timeLeft: 30 })).kind).toBe('walkPath')
  expect(listedAt(brain)).toEqual([[Kind.Heal, SKILL.HEALING_HANDS, 0, 1000]])
  // Carried 5200 across, the late drop's re-think (0x4416B4..0x4416BF).
  expect(brain.decide(world({ ...scene, at: CARRIED, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
  // exe: ai/rethink-long-move.md § The re-think's call — the arm does not
  // look at its target, a friend included: the list is on the friend, not
  // on the enemy 5000 up.
  expect(listedAt(brain)).toEqual([
    [Kind.Stand, SKILL.HEALING_HANDS, 0, 1000],
    [Kind.Stand, SKILL.MEDIC_DART, 0, 1000]
  ])
})

// **#611: the late drop on a friend** — the medic's scene of #505, its plan
// the walk to lay its hands on the friend 1000 up the axis, dropped at 5 s.

/** The friend of a world, as the brain's field shows it. */
const friendIn = (at: AiWorld): FieldPig => {
  const friend = at.field.find((pig) => pig.id === FRIEND_IDS)
  if (friend === undefined) throw new Error('the scene has no friend')
  return friend
}

/** The grenade's throw from the acting pig onto the friend, as the aim step
 * flies it for 52 (exe: ai/late-drop.md § 52 HEALING HANDS through the aim,
 * 0x445724..0x445731 — the record's projectile id 412, the grenade's). */
const handsThrow = (at: AiWorld): ReturnType<typeof lobFrom> =>
  lobFrom(at, SKILL.GRENADE, bodyPoint(at.acting), friendIn(at), false)

test('#611 R1: WHEN the solver keeps 52 THEN the fire is handed 52 on the grenade throw’s aim', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...MEDIC_HANDS, timeLeft: 30 })).kind).toBe('walkPath')
  expect(brain.decide(world({ ...MEDIC_HANDS, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
  // exe: ai/late-drop.md § What it lists — on a friend, each heal with an
  // amount: 52 alone in this kit.
  expect(listedAt(brain)).toEqual([[Kind.Stand, SKILL.HEALING_HANDS, 0, 1000]])
  const late = world({ ...MEDIC_HANDS, timeLeft: 4 })
  const solved = handsThrow(late)
  if (solved === null) throw new Error('the grenade has no throw')
  // exe: 0x446D75..0x446D90 — the solver's 1: the aim step answers 0, and the
  // arm takes it as aimed (0x445766..0x445797).
  expect(solved.landed).toBe(true)
  // exe: 0x4457F3..0x44580F — aimed, the fire with the plan's skill on the
  // bearing and the pitch the aim step left; 52 is not an aimed weapon
  // (0x4454B6..0x4454E6), so no gauge is waited for. 1000 off, past 300: no
  // coin for a step back (ai/fire.md § 5).
  expect(brain.decide(late)).toEqual({
    kind: 'shoot',
    aim: {
      bearing: solved.aim.bearing & 0xfff,
      pitch: solved.aim.pitch,
      charge: Math.round(solved.aim.charge),
      skill: SKILL.HEALING_HANDS,
      aimed: false,
      mount: null
    },
    wait: true,
    target: { x: 0, y: 0, z: 1000 },
    coin: null
  })
  // exe: ai/late-drop.md § 52 HEALING HANDS through the aim — the press is
  // never counted for an unaimed weapon (0x448E54, 0x448E58 → 0x448E94) and
  // the executor never re-plans: the same plan hands the fire 52 again, its
  // second already waited; with 52 in hand the gate stays shut (0x44169B).
  const again = brain.decide(world({ ...MEDIC_HANDS, timeLeft: 3, previous: 'done', holding: SKILL.HEALING_HANDS }))
  expect(again).toMatchObject({ kind: 'shoot', wait: false, aim: { skill: SKILL.HEALING_HANDS } })
  expect(brain.explain?.()?.rung).toBe('shoot')
  expect(brain.lateDroppable()).toBe(false)
})

/** Past the grenade's reach from the friend 1000 up the axis. */
const CARRIED_FAR = { x: 20000, z: 0 }

test('#611 R1: WHEN the solver does not keep 52 THEN the next plan in the list', { tag: '@nodata' }, () => {
  // The scene of #530: 52 and a MEDIC DART, the pig carried 20000 across
  // before the drop, past any grenade's reach and short of where the price
  // runs out (exe: ai/late-drop.md, 0x443F39..0x443F59).
  const scene = { ...MEDIC_HANDS, carrying: [...MEDIC_HANDS.carrying, { skill: SKILL.MEDIC_DART, amount: UNLIMITED }] }
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...scene, timeLeft: 30 })).kind).toBe('walkPath')
  expect(brain.decide(world({ ...scene, at: CARRIED_FAR, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(listedAt(brain)).toEqual([
    [Kind.Stand, SKILL.HEALING_HANDS, 0, 1000],
    [Kind.Stand, SKILL.MEDIC_DART, 0, 1000]
  ])
  const late = world({ ...scene, at: CARRIED_FAR, timeLeft: 4 })
  const solved = handsThrow(late)
  if (solved === null) throw new Error('the grenade has no throw')
  expect(solved.landed, 'the grenade cannot land 20000 off').toBe(false)
  // exe: ai/late-drop.md § 52 HEALING HANDS through the aim — the solver's 0:
  // the aim step answers the miss, above 256 (0x446D9A..0x446DD8); 52 is not
  // lobbed, so the arm answers −2 (0x44576A..0x44577E) and the turn takes
  // the list's next entry (0x4416E4..0x441729).
  expect(brain.decide(late)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('hands-no-landing')
  // The next entry is the plan: 17 from where the pig stands, which at
  // 20000 its own aim's test flight gives up in its turn (ai/aim-solver.md).
  brain.decide(world({ ...scene, at: CARRIED_FAR, timeLeft: 4 }))
  expect(brain.explain?.()?.chose).toMatchObject({ kind: Kind.Stand, skill: SKILL.MEDIC_DART })
})

test('#611 R1: 17 MEDIC DART from where the pig stands is a shot at the friend', { tag: '@nodata' }, () => {
  // The medic of #565's dart: the friend is its target when 52 is not in
  // the kit (exe: ai/scorer-arms.md § Kind 0x10).
  const scene = {
    rank: 12,
    maxHealth: 80,
    carrying: [{ skill: SKILL.MEDIC_DART, amount: 3 }],
    friends: [{ x: 0, y: 0, z: 1000, health: 10 }],
    friendCeiling: 80,
    foes: [foe({ z: 12000 })],
    cells: OPEN_CELLS
  }
  const brain = createGruntBrain()
  brain.decide(world({ ...scene, timeLeft: 30 }))
  expect(brain.decide(world({ ...scene, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
  expect(listedAt(brain)).toEqual([[Kind.Stand, SKILL.MEDIC_DART, 0, 1000]])
  // exe: ai/late-drop.md § A list: the plan that runs — aimed from where the
  // pig stands and fired at the target, the friend (0x4457F3..0x44580F); 17
  // is not an aimed weapon (0x4454B6..0x4454E6).
  const dart = brain.decide(world({ ...scene, timeLeft: 4 }))
  expect(dart).toMatchObject({ kind: 'shoot', aim: { skill: SKILL.MEDIC_DART, aimed: false }, target: { x: 0, y: 0, z: 1000 } })
})

test('#611 R1: 33 MEDICINE BALL heads a friend’s list and is thrown at the friend', { tag: '@nodata' }, () => {
  const scene = {
    ...MEDIC_HANDS,
    carrying: [...MEDIC_HANDS.carrying, { skill: SKILL.MEDICINE_BALL, amount: 3 }, { skill: SKILL.MEDIC_DART, amount: 3 }]
  }
  const brain = createGruntBrain()
  brain.decide(world({ ...scene, timeLeft: 30 }))
  expect(brain.decide(world({ ...scene, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
  // exe: ai/late-drop.md § What it lists, and the price — 33 lobbed, +1000
  // (0x443F13); the list highest first (0x4419BA..0x4419C9).
  expect(listedAt(brain).map(([kind, skill]) => [kind, skill])).toEqual([
    [Kind.Stand, SKILL.MEDICINE_BALL],
    [Kind.Stand, SKILL.HEALING_HANDS],
    [Kind.Stand, SKILL.MEDIC_DART]
  ])
  // exe: ai/late-drop.md § A list: the plan that runs — a lobbed skill is
  // aimed whatever the solver answers (0x445766..0x445797) and thrown at the
  // friend, an aimed weapon on its gauge (ai/fire.md § 6).
  const ball = brain.decide(world({ ...scene, timeLeft: 4 }))
  expect(ball).toMatchObject({ kind: 'shoot', aim: { skill: SKILL.MEDICINE_BALL, aimed: true }, target: { x: 0, y: 0, z: 1000 } })
})

test('#611 R1: WHEN the friend’s list is empty THEN the nearest enemy, and the latch stays set', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...MEDIC_HANDS, timeLeft: 30 })).kind).toBe('walkPath')
  // Carried 40000 across before the drop, the foe beside it: every heal is
  // priced out, (50 − 78) × 100 (exe: ai/late-drop.md, 0x443F39..0x443F85).
  const far = { ...MEDIC_HANDS, at: { x: 40000, z: 0 }, foes: [foe({ x: 40000, z: 3000 })] }
  expect(brain.decide(world({ ...far, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('late')
  // exe: ai/late-drop.md § An empty list — a friend: the picker's head, the
  // enemy list's first at the turn's first think (0x4447B0..0x4447CB), and a
  // think with the full mask on it with no reset of its own
  // (0x441874..0x4418A1): the rifle's shot at that foe.
  expect(listedAt(brain)).toEqual([[Kind.Shot, SKILL.RIFLE, 40000, 3000]])
  // exe: ai/late-drop.md § The latch — that think does not clear
  // `[ai+0x494]`, so the late drop does not come again for its plan.
  expect(brain.lateDroppable()).toBe(false)
  brain.decide(world({ ...far, timeLeft: 4 }))
  expect(brain.explain?.()?.rung).not.toBe('late')
})

// **#439: A MINE OR A CHARGE, kind 0x2000's arm 0x446010** (lib/game/chargeArm.ts).

/**
 * A GRUNT at the origin with one TNT and nothing else, a foe 3000 up +z: the
 * picker's head, within 4144 (lib/game/targetPick.ts). The walk's patch is on
 * unless a test plays the shipped core; the map's cells open, so the step
 * back finds the tile behind it open.
 */
const LAYER = {
  carrying: [{ skill: SKILL.TNT, amount: 1 }],
  foes: [foe({ z: 3000 })],
  cells: OPEN_CELLS
}

/** Where the walk to lay left the pig: 340 short of the foe. */
const LAID_AT = { x: 0, z: 3000 - 340 }

/** A brain that has walked up to the foe, taken the TNT and pressed FIRE. */
const layingBy = (over: Parameters<typeof world>[0] = {}): ReturnType<typeof createGruntBrain> => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...LAYER, ...over })).kind).toBe('walkPath')
  const there = { ...LAYER, ...over, at: LAID_AT }
  expect(brain.decide(world(there))).toEqual({ kind: 'hold', skill: SKILL.TNT })
  expect(brain.decide(world({ ...there, holding: SKILL.TNT }))).toEqual({ kind: 'fire' })
  expect(brain.explain?.()?.rung).toBe('lay')
  return brain
}

test('#439: the think prices a charge as the scorer does, and it is the plan', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  brain.decide(world(LAYER))
  // exe: ai/scorer-kind-2000.md § Case 1, 0x443710..0x4437DE — 37 TNT's row
  // 6400 / 4, − 15 × (3000 / 512), + 50 × (class 0 + 20), + 1500 as 6400
  // raw kills a foe of 50 points.
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.skill, one.price])).toEqual([
    [Kind.Special, SKILL.TNT, 1600 - 15 * 5 + 1000 + 1500]
  ])
})

test('#439 R1: WHEN nothing is laid THEN the pig walks to the target with radius 340', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446010 — no point (bit 3) on a
  // charge's record, so the goal is the target (0x4460EF..0x446165); the walk
  // 0x444920 with radius 0x154 (0x446242).
  const order = createGruntBrain().decide(world(LAYER))
  expect(walkEnd(order)).toEqual({ end: { x: 0, z: 3000 }, radius: 340 })
})

test('#439 R1: the shipped core refuses the walk, and the plan is dropped for the next', { tag: '@nodata' }, () => {
  // exe: ai/aim-flight-awake.md § A charge: never, on the PC — the walk
  // answers −2 (ai/walk/refusal.md), the arm hands it back (0x4463D5) and
  // the turn drops the plan (0x4416E4): the computer never lays one.
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...LAYER, patches: SHIPPED_PATCHES }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('lay-no-path')
})

test('#439 R2: WHEN it is there THEN it takes the charge in hand and presses FIRE', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446010 — the skill asked for
  // while another is in hand (0x446342..0x446361), then `Pig::MayAct` and
  // FIRE (0x446364..0x446392).
  layingBy()
})

test('#439 R2: while it may not act it presses nothing', { tag: '@nodata' }, () => {
  // exe: 0x446367..0x44636E — no `Pig::MayAct`, −1: no input, the plan kept.
  const brain = createGruntBrain()
  brain.decide(world(LAYER))
  const there = { ...LAYER, at: LAID_AT, holding: SKILL.TNT }
  expect(brain.decide(world({ ...there, mayAct: false }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('lay-stand')
  expect(brain.decide(world(there))).toEqual({ kind: 'fire' })
})

test('#1002 R1: WHEN its walk ends with it swimming THEN it makes for the shore, stands while it swims and faces the target out of it', { tag: '@nodata' }, () => {
  // A pig whose class swims: the brain's own shore rung, which stands before
  // every arm, takes a pig that drowns (lib/game/grunt.ts).
  const wet = { ...LAYER, swims: true }
  const brain = createGruntBrain()
  expect(brain.decide(world(wet)).kind).toBe('walkPath')
  const swimming = { ...wet, at: LAID_AT, swimming: true, swimClip: true }
  // exe: ai/executor-arms.md § The arms, 0x4462E6..0x44630C — a swimming clip
  // (0x470160) with `[ai+0x500]` down: `Pig::MakeForShore` on the pig, the
  // latch up, 0.
  expect(brain.decide(world(swimming))).toEqual({ kind: 'shore' })
  expect(brain.explain?.()?.rung).toBe('lay-shore')
  // exe: 0x4462F5 → 0x4463B9 — still swimming with the latch up: 0, no input.
  expect(brain.decide(world(swimming))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('lay-stand')
  // exe: 0x446317..0x446333 — out of the water with the latch up: 0x448860
  // turns it to face the target, here 3000 up +z from x 1000.
  const out = { ...wet, at: { x: 1000, z: LAID_AT.z } }
  const face = brain.decide(world({ ...out, heading: 0 }))
  expect(face).toEqual({ kind: 'face', at: { x: 0, z: 3000 }, mount: null })
  expect(brain.explain?.()?.rung).toBe('lay-face')
  // exe: 0x44632D..0x44633F — faced, the latch cleared and 0; then the skill
  // asked for (0x446342..0x446361) and FIRE where it stands (0x446364..0x446392).
  const facing = { ...out, heading: Math.atan2(-1000, 3000 - LAID_AT.z) }
  expect(brain.decide(world(facing))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('lay-faced')
  expect(brain.decide(world(facing))).toEqual({ kind: 'hold', skill: SKILL.TNT })
  expect(brain.decide(world({ ...facing, holding: SKILL.TNT }))).toEqual({ kind: 'fire' })
})

test('#1002 R2: WHEN the walk patch is off THEN the walk is refused before any water, and no shore is made for', { tag: '@nodata' }, () => {
  // exe: ai/aim-flight-awake.md § A charge: never, on the PC — the walk
  // answers −2 and the plan is dropped (0x4463D5, 0x4416E4) before the arm
  // ever reaches its swimming test (0x4462E6).
  const brain = createGruntBrain()
  const order = brain.decide(world({ ...LAYER, swims: true, swimming: true, swimClip: true, patches: SHIPPED_PATCHES }))
  expect(order).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('lay-no-path')
})

test('#439 R3: WHEN it is within 3072 of the goal THEN it steps back', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446010 — bit 2 set with the press
  // (0x446392); under 0xC00 of the goal (0x446260) the step back with 1
  // (0x44626C): BACK with the tile 768 behind open (0x44AADB..0x44AC04).
  const brain = layingBy()
  const after = { ...LAYER, at: LAID_AT, holding: SKILL.TNT }
  expect(brain.decide(world(after))).toEqual({ kind: 'stepBack', turn: 0 })
  expect(brain.explain?.()?.rung).toBe('lay-step-back')
  // One unit inside 3072 still steps back.
  expect(brain.decide(world({ ...after, at: { x: 0, z: 3000 - 0xc00 + 1 } }))).toEqual({ kind: 'stepBack', turn: 0 })
})

test('#439 R3: with the tile behind shut the step back turns too, the way the coin chose', { tag: '@nodata' }, () => {
  // exe: the step back, 0x44ABFE..0x44AC04 — BACK with `[ai+0x504]`, 4 LEFT
  // on an even `rand`, 8 RIGHT on an odd one (0x444481..0x4444A0). Facing +z
  // at z 2660 (row 37), the tile 768 behind is row 35.
  const shut: MapCells = { flags: (_tx, tz) => (tz === 35 ? 0x80 : 0), height: () => 0 }
  for (const [roll, turn] of [[0, -1], [0.75, 1]] as const) {
    const brain = layingBy({ cells: shut })
    expect(brain.decide(world({ ...LAYER, cells: shut, at: LAID_AT, holding: SKILL.TNT, roll: () => roll }))).toEqual({
      kind: 'stepBack',
      turn
    })
  }
})

test('#439 R3: farther, with the charge’s wait running, it stands', { tag: '@nodata' }, () => {
  // exe: 0x446275..0x446287 — `[game+0x519]` up (turns/kept-turn.md §
  // `[game+0x519]`): 0, no input, the plan kept.
  const brain = layingBy()
  const off = { ...LAYER, at: { x: 0, z: 3000 - 0xc00 }, holding: SKILL.TNT, chargeWait: true }
  expect(brain.decide(world(off))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('lay-stand')
})

test('#439 R3: farther with no wait, it sets the target aside, takes the head and thinks again with 0x2043', { tag: '@nodata' }, () => {
  // exe: 0x446289..0x4462AD — `[ai+0x3C8]` = the target, the picker's head
  // 0x448F70(pig, 1), a re-think with 0x2043: the shots, blows, crates and
  // the special kit on it. A second foe 6000 down +x.
  const two = { ...LAYER, foes: [foe({ z: 3000 }), foe({ x: 6000, z: 0 })] }
  const brain = layingBy(two)
  expect(brain.decide(world({ ...two, at: { x: 0, z: 3000 - 0xc00 }, holding: SKILL.TNT }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('lay-rethink')
  // The head is the foe it laid at: the list the turn's think built.
  expect(listedAt(brain)).toEqual([[Kind.Special, SKILL.TNT, 0, 3000]])
  // exe: ai/walk-choice.md § The opening target — the side's next fresh
  // think builds its enemy list with `[ai+0x3C8]` still set (0x4444BA) and
  // only then clears it (0x444582): the foe set aside is not in it, and the
  // head is the other.
  brain.reset()
  brain.decide(world(two))
  expect(listedAt(brain)).toEqual([[Kind.Special, SKILL.TNT, 6000, 0]])
})

test('#662 R1: through the charge’s four seconds, 3072 or more from its goal, it stands every step and takes no new target', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446010 — past 0xC00 (0x446265)
  // with `[game+0x519]` up (0x44627B) the arm answers 0 (0x446285) instead
  // of setting the target aside and re-thinking (0x446289..0x4462AD);
  // turns/kept-turn.md § `[game+0x519]` — up from the plant to the turn's
  // end, the wait's 400 hundredths (0x4945C9..0x4945F7): 100 steps of 40 ms.
  // A second foe 6000 down +x, which the re-think would have taken.
  const two = { ...LAYER, foes: [foe({ z: 3000 }), foe({ x: 6000, z: 0 })] }
  const brain = layingBy(two)
  for (const z of [3000 - 0xc00, 3000 - 9000]) {
    const off = world({ ...two, at: { x: 0, z }, holding: SKILL.TNT, chargeWait: true })
    for (let step = 0; step < 100; step++) {
      expect(brain.decide(off), `at ${z}, step ${step}`).toEqual({ kind: 'watch' })
      expect(brain.explain?.()?.rung).toBe('lay-stand')
    }
  }
  // The plan kept: no think ran on the last step, where the wait down
  // re-thinks and lists (#439 R3 above).
  expect(listedAt(brain)).toEqual([])
})

test('#662 R2: through the charge’s four seconds, nearer than 3072 it steps back as the arm gives', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446010 — the distance is compared
  // before `[game+0x519]` is read (0x446260 before 0x44627B): under 0xC00 the
  // step back 0x44A9E0(record, 1) (0x446267..0x44626C), the byte up or down.
  const brain = layingBy()
  for (const at of [LAID_AT, { x: 0, z: 3000 - 0xc00 + 1 }]) {
    expect(brain.decide(world({ ...LAYER, at, holding: SKILL.TNT, chargeWait: true }))).toEqual({ kind: 'stepBack', turn: 0 })
    expect(brain.explain?.()?.rung).toBe('lay-step-back')
  }
})

// **#440: THE JETPACK, kind 0x2000's arm 0x446860** (lib/game/jetpackArm.ts).

/** An empty BIG_GUN of 100 points 8192 up +z: the jetpack's spot. */
const JET_GUN: AiWorld['mounts'][number] = {
  id: 9,
  mount: 'building',
  kind: 1,
  x: 0,
  y: 0,
  z: 8192,
  radius: 300,
  health: 100 * 128,
  magazine: [],
  room: 1,
  aboard: 0,
  holder: 0
}

/** A GRUNT at the origin with one JETPACK and nothing else, a foe 3000 up
 * +z, the gun beyond it. */
const FLIER = {
  carrying: [{ skill: SKILL.JETPACK, amount: 1 }],
  foes: [foe({ z: 3000 })],
  mounts: [JET_GUN],
  cells: OPEN_CELLS
}

/** Soles that put the pig's body at an exe height (lib/game/aiGround.ts). */
const jetSoles = (height: number): number => 160 - height

test('#440: the think prices the jetpack with its spot, and it is the plan', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md § Case 2, 0x443CC1..0x443DA3 — an empty
  // BIG_GUN of 100 points within 0x4000: (0x4000 − 8192) / 4 + 4000.
  const brain = createGruntBrain()
  brain.decide(world(FLIER))
  const head = brain.explain?.()?.candidates[0]
  expect([head?.kind, head?.skill, head?.price]).toEqual([Kind.Special, SKILL.JETPACK, 2048 + 4000])
  // Flown this think, the scorer prices it 0 (0x443949), so it is not listed.
})

test('#440 R1: with the walk patch the pig walks to the spot with radius 20', { tag: '@nodata' }, () => {
  // exe: ai/jetpack-arm.md — the walk 0x444920 to the record's packed point,
  // radius 0x14 (0x446888..0x4468D5).
  expect(walkEnd(createGruntBrain().decide(world(FLIER)))).toEqual({ end: { x: 0, z: 8192 }, radius: 20 })
})

test('#440 R1: there, the walk drops the plan', { tag: '@nodata' }, () => {
  // exe: 0x4468E8..0x4468F2 — "there": `[ai+0x4EC]` = 1 and −2.
  const brain = createGruntBrain()
  expect(brain.decide(world(FLIER)).kind).toBe('walkPath')
  expect(brain.decide(world({ ...FLIER, at: { x: 0, z: 8192 - 20 }, previous: 'done' }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('jet-there')
})

test('#440 R1, R2: the shipped core takes off from where it stands, turned to the spot at 45° with no charge', { tag: '@nodata' }, () => {
  // exe: ai/walk/refusal.md — the walk answers −2, straight on to the take-off
  // (0x4468DA); 0x446B8E..0x446BC1 — the bearing to Q, the pitch 0x200, the
  // charge 0, the fire.
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...FLIER, patches: SHIPPED_PATCHES }))).toEqual({
    kind: 'shoot',
    aim: { bearing: 0x400, pitch: 0x200, charge: 0, skill: SKILL.JETPACK, aimed: false, mount: null },
    wait: true,
    // The fire's room test measures to `[ai+0x3C4]` (ai/fire.md § 5,
    // 0x448DEC), out past 300 here: no coin tossed.
    target: { x: 0, y: 0, z: 3000 },
    coin: null
  })
  expect(brain.explain?.()?.rung).toBe('take-off')
})

/** A brain whose pig has taken off: the shipped core's take-off carried out. */
const flownBy = (): ReturnType<typeof createGruntBrain> => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...FLIER, patches: SHIPPED_PATCHES })).kind).toBe('shoot')
  return brain
}

test('#440 R3: in flight it holds on, then FIRE lets go once the spot is within 512', { tag: '@nodata' }, () => {
  // exe: 0x4469F5..0x446AA6 — the stamp the first frame the jetpack has the
  // pig, nothing for 100 hundredths, then FIRE within 0x40000 squared.
  const brain = flownBy()
  const flying = { ...FLIER, patches: SHIPPED_PATCHES, holding: SKILL.JETPACK, jet: PilotPhase.Riding, previous: 'done' as const }
  const high = jetSoles(3000)
  expect(brain.decide(world({ ...flying, at: { x: 0, z: 100 }, hundredths: 1000 }))).toEqual({ kind: 'keys', walk: 0, turn: 0 })
  expect(brain.explain?.()?.rung).toBe('jet-fly')
  // Near the spot inside the 100 hundredths: still on.
  const near = { x: 0, z: 8192 - 400 }
  const at = (hundredths: number): AiWorld => {
    const one = world({ ...flying, at: near, hundredths })
    return { ...one, acting: { ...one.acting, y: high } }
  }
  expect(brain.decide(at(1100))).toEqual({ kind: 'keys', walk: 0, turn: 0 })
  expect(brain.decide(at(1101))).toEqual({ kind: 'fire' })
  expect(brain.explain?.()?.rung).toBe('jet-let-go')
})

test('#440 R4: under the canopy it steers to the spot; down with 50 in hand the plan is dropped', { tag: '@nodata' }, () => {
  // exe: 0x446AB2 — aloft, the steering 0x44A1E0; on foot with 50 in hand
  // `[ai+0x45C]` = 0 (0x446AD4), and the next frame −2 for `[ai+0x51C]`
  // (0x446BAD).
  const brain = flownBy()
  const flying = { ...FLIER, patches: SHIPPED_PATCHES, holding: SKILL.JETPACK, previous: 'done' as const }
  const near = { x: 0, z: 8192 - 400 }
  // The first frame the jetpack has the pig stamps the clock; FIRE past 100.
  expect(brain.decide(world({ ...flying, jet: PilotPhase.Riding, at: { x: 0, z: 100 }, hundredths: 4800 })).kind).toBe('keys')
  expect(brain.decide(world({ ...flying, jet: PilotPhase.Riding, at: near, hundredths: 5000 }))).toEqual({ kind: 'fire' })
  // The canopy open, the spot behind and to the pig's left (facing +z).
  expect(brain.decide(world({ ...flying, jet: PilotPhase.Canopy, at: { x: 2000, z: 8192 + 100 }, hundredths: 5004 }))).toEqual({
    kind: 'keys',
    walk: 0,
    turn: -1
  })
  expect(brain.explain?.()?.rung).toBe('jet-steer')
  // Down, 50 still in hand.
  expect(brain.decide(world({ ...flying, at: { x: 0, z: 8192 }, hundredths: 5100 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('jet-down')
  brain.decide(world({ ...flying, at: { x: 0, z: 8192 }, hundredths: 5104 }))
  expect(brain.explain?.()?.rung).toBe('jet-flown')
})

test('#440 R4: down with the hand changed, it thinks again with 0xC3', { tag: '@nodata' }, () => {
  // exe: 0x446AEA..0x446B27 — `[game+0x458]` not 0x32: the re-think 0x444740
  // with 0xC3, the shots, blows, crates and buildings.
  const brain = flownBy()
  const flying = { ...FLIER, patches: SHIPPED_PATCHES, previous: 'done' as const }
  expect(brain.decide(world({ ...flying, holding: SKILL.JETPACK, jet: PilotPhase.Riding, at: { x: 0, z: 100 }, hundredths: 4800 })).kind).toBe('keys')
  expect(brain.decide(world({ ...flying, holding: SKILL.JETPACK, jet: PilotPhase.Riding, at: { x: 0, z: 8000 }, hundredths: 5000 }))).toEqual({
    kind: 'fire'
  })
  expect(brain.decide(world({ ...flying, holding: null, at: { x: 0, z: 8192 }, hundredths: 5100 }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('jet-rethink')
})

// #681: the map script's point taken by a walk, `[ai+0x4F8]`, and the
// re-thinks after it (exe: ai/scorer-arms.md § The byte `[ai+0x4F8]`). The
// pig below has 50 points of a 180-point ceiling: under 30%, so the map
// script's chooser takes the point the line of the last shot left and finds a
// path there (0x4484BD..0x4484D8, 0x448547..0x448557); over a quarter, so a
// SHELTER is worth −1000 by its health and +1000 with the byte
// (0x443219..0x443244).
const UNDER_30 = 180

/** The rifle in hand, a foe within 4096, and a whole shelter 1000 off the
 * pig: the shot, 1640, outprices the shelter, 995, at the turn's think. */
const SHOT_BY_SHELTER = { holding: SKILL.RIFLE, maxHealth: UNDER_30, mounts: [shelter()] }

/** The shelter's price with the byte clear: 10 × (100 − 50 + 180), −1000 for
 * a pig over a quarter, + 5 × (40 − 1000 / 512), −500 for no round in it
 * (exe: ai/scorer-arms.md § Kind 0x80, 0x443051, 0x443246, 0x443277,
 * 0x4432D3); with the byte set the −1000 is +1000 (0x44322C). */
const SHELTER_CLEAR = 2300 - 1000 + 195 - 500
const SHELTER_SET = SHELTER_CLEAR + 2000

test('#681 R1: kind 0x80 is priced with the byte as the brain keeps it', { tag: '@nodata' }, () => {
  const at = world(SHOT_BY_SHELTER)
  const me = at.field[0]
  const price = (scriptPoint: boolean): number[] =>
    thinkList({
      world: at,
      me,
      target: at.field[1],
      mask: Kind.IntoBuilding,
      picked: null,
      cratesCounted: 0,
      aside: null,
      flown: false,
      scriptPoint
    }).list.map((entry) => entry.price)
  // exe: ai/scorer-arms.md § Kind 0x80, 0x443219..0x443244 — `[ai+0x4F8]`
  // read by the SHELTER's term (0x44322C).
  expect(price(false)).toEqual([SHELTER_CLEAR])
  expect(price(true)).toEqual([SHELTER_SET])
})

test('#681 R1, R2: the shot walks for the map script’s point, and at its end thinks again on the buildings near', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // The turn's think: the byte clear (the fresh reset, 0x44456A), the shot
  // first.
  expect(brain.decide(world(SHOT_BY_SHELTER)).kind).toBe('walkPath')
  expect(brain.explain?.()?.rung).toBe('walk-to-shoot')
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([
    [Kind.Shot, 1640],
    [Kind.IntoBuilding, SHELTER_CLEAR]
  ])
  // The walk ends: exe: ai/shot-arm.md, 0x445B7F..0x445BD6 — the walk's −1 or
  // −2 with `[ai+0x4F8]` set (written on the call that chose, 0x447BDB, and
  // kept to here): the byte cleared (0x445BA1), a building within 1536
  // (0x44A2C0), and the re-think with 0x80 alone instead of the aim. The byte
  // is clear in it: the shelter is priced −1000 by its health.
  expect(brain.decide(world({ ...SHOT_BY_SHELTER, previous: 'done' }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('shot-script-rethink')
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([[Kind.IntoBuilding, SHELTER_CLEAR]])
  // …and the plan is the shelter's: the walk to it.
  expect(brain.decide(world({ ...SHOT_BY_SHELTER, previous: 'done' })).kind).toBe('walkPath')
  expect(brain.explain?.()?.rung).toBe('walk-to-board')
})

test('#681 R2: no building within 1536, the shot thinks again with 0x2043', { tag: '@nodata' }, () => {
  // exe: 0x44A2C0..0x44A2E3 — 0x4A8800 to each building at 0x600 or less;
  // 1537 is not.
  const far = { ...SHOT_BY_SHELTER, mounts: [shelter({ x: BUILDING_NEAR + 1 })] }
  const brain = createGruntBrain()
  expect(brain.decide(world(far)).kind).toBe('walkPath')
  // exe: 0x445BAF..0x445BBC — the re-think with 0x2043: the shots, blows,
  // crates and charges, no building.
  expect(brain.decide(world({ ...far, previous: 'done' }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('shot-script-rethink')
  expect(brain.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.Shot])
  // The shot after it does not walk: `[ai+0x47C]` is set (0x445B93), so it
  // aims and fires from where the walk left it.
  expect(brain.decide(world({ ...far, previous: 'done' })).kind).toBe('shoot')
  // At 1536 the building is near (`jle`, 0x44A2E3): 0x80.
  const edge = { ...SHOT_BY_SHELTER, mounts: [shelter({ x: BUILDING_NEAR })] }
  const near = createGruntBrain()
  near.decide(world(edge))
  near.decide(world({ ...edge, previous: 'done' }))
  expect(near.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.IntoBuilding])
})

test('#681 R1: a walk that did not take the point leaves the shot to aim at its end', { tag: '@nodata' }, () => {
  // exe: 0x445B9A..0x445B9C — `[ai+0x4F8]` clear: on to the aim (0x445BE5).
  // At half its health the chooser does not take the point (0x4484BD..0x4484D8)
  // and answers false, which 0x447BDB writes.
  const half = { ...SHOT_BY_SHELTER, maxHealth: HALF_HEALTH }
  const brain = createGruntBrain()
  expect(brain.decide(world(half)).kind).toBe('walkPath')
  expect(brain.decide(world({ ...half, previous: 'done' })).kind).toBe('shoot')
})

test('#681 R3: kind 0x10000’s walk for the map script’s point thinks again on the buildings alone', { tag: '@nodata' }, () => {
  // The list run out on foot (#594 above), a pig under 30%.
  const low = { ...LIST_RUN_OUT, maxHealth: LOW_HEALTH, previous: 'done' as const }
  const brain = ranOut(low)
  expect(brain.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.Target])
  // exe: ai/executor-arms.md § The arms, kind 0x10000, 0x4448C2..0x4448D1 —
  // the walk of 0x447A50, whose chooser takes the point (0x447BDB).
  expect(brain.decide(world(low)).kind).toBe('walkPath')
  expect(brain.explain?.()?.rung).toBe('walk-to-target')
  // exe: 0x4448DB..0x4448F7 — its −1 with `[ai+0x4F8]` set: the byte cleared
  // and the re-think with 0x80, the buildings alone, whatever stands near.
  expect(brain.decide(world(low))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('target-script-rethink')
  expect(brain.explain?.()?.candidates.map((one) => one.kind)).toEqual([Kind.IntoBuilding])
  // With the byte clear it is 0x2003 (0x444901..0x444913): #594 R2 above.
})

test('#681 UNCHANGED: the shipped core never sets the byte, and the shot aims where it stands', { tag: '@nodata' }, () => {
  // exe: ai/walk/refusal.md — every search refused: the chooser finds no path
  // (0x448547..0x448557), the byte stays clear (0x447BDB), the walk walks
  // nowhere, and the arm goes on to the aim (0x445BE5).
  const core = { ...SHOT_BY_SHELTER, patches: SHIPPED_PATCHES }
  const brain = createGruntBrain()
  const order = brain.decide(world(core))
  expect(order.kind).toBe('shoot')
  expect(brain.explain?.()?.rung).toBe('shoot')
  // The shelter priced with the byte clear.
  expect(brain.explain?.()?.candidates.map((one) => [one.kind, one.price])).toEqual([
    [Kind.Shot, 1640],
    [Kind.IntoBuilding, SHELTER_CLEAR]
  ])
})

// ——— #574: the fire's own steps, handed back to the arm ———

test('#574 R2: an unaimed shot under 300 from the target carries it and the step back’s coin', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 5 — the room test measures to `[ai+0x3C4]` with
  // 0x4A8800 (0x448DE2..0x448DFB), and the step back it leads to reads the
  // coin `[ai+0x504]`, 8 on an odd roll (0x444481..0x4444A0;
  // lib/game/stepBack.ts, `turnCoin`). A roll of 0.5 is odd.
  const close = foe({ z: 200 })
  const order = afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, foes: [close], cells: OPEN_CELLS }))
  expect(order).toMatchObject({ kind: 'shoot', target: { x: 0, y: 0, z: 200 }, coin: TurnBit.Right })
  // Out past 300 nothing is tossed: nothing will read it.
  const far = afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, foes: [foe({ z: 3000 })] }))
  expect(far).toMatchObject({ kind: 'shoot', target: { x: 0, y: 0, z: 3000 }, coin: null })
})

test('#574 R2: out past 300 after the step back the gun’s line is tested again; on a shut tile it re-thinks', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 5 — the aimed flag `[ai+0x111]` cleared (0x448E29),
  // the shot's arm aims again (0x445BE5, 0x445CFA): the aim's test flights fly
  // from where the pig now stands, and a box now on the line gives the shot
  // up (ai/aim-solver.md § For an unaimed weapon; the arm's −2, 0x445C93).
  const brain = createGruntBrain()
  expect(shot(afterWalk(brain, world({ holding: SKILL.RIFLE, foes: [foe({ z: 3000 })] })))).toBe(SKILL.RIFLE)
  const walled = { holding: SKILL.RIFLE, foes: [foe({ z: 3000 })], solids: [ON_THE_LINE] }
  // A fire cut short asks nothing again: the line was tested once a plan.
  expect(shot(brain.decide(world({ ...walled, previous: null })))).toBe(SKILL.RIFLE)
  expect(brain.decide(world({ ...walled, previous: 'reaim' }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
  // exe: ai/executor-arms.md § The arms, the step back — the pig's own tile
  // water, a wall or a mine, the re-think with 2, the blows
  // (0x44A9F5..0x44AACC), handed back by the fire and the arm (0x448E15).
  const shut = createGruntBrain()
  expect(shot(afterWalk(shut, world({ holding: SKILL.RIFLE, foes: [foe({ z: 3000 })] })))).toBe(SKILL.RIFLE)
  expect(shut.decide(world({ holding: SKILL.RIFLE, foes: [foe({ z: 3000 })], previous: 'rethink' }))).toEqual({ kind: 'watch' })
  expect(shut.explain?.()?.rung).toBe('fire-step-back-rethink')
  expect(shut.explain?.()?.candidates.every((one) => one.kind === Kind.Blow)).toBe(true)
})

test('#574: a swimmer in the water aims its shot from there and hands it to the fire, which swims; out of it, it aims again', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md § The walk, and the aim — kind 1's arm tests no clip
  // before the aim (0x445B53..0x445CCD): from the water it aims and calls
  // the fire, whose first step is the swim to the shore (ai/fire.md § 1,
  // 0x448AB2..0x448AE1). The first frame out clears [ai+0x111]
  // (0x448AE4..0x448AFF), and the arm aims again (0x445BE5): the gun's test
  // flights fly once more from the shore.
  const wet = { holding: SKILL.RIFLE, swims: true, swimming: true, swimClip: true, foes: [foe({ z: 3000 })] }
  const brain = createGruntBrain()
  expect(shot(afterWalk(brain, world(wet)))).toBe(SKILL.RIFLE)
  const ashore = { holding: SKILL.RIFLE, swims: true, foes: [foe({ z: 3000 })], solids: [ON_THE_LINE] }
  expect(brain.decide(world({ ...ashore, previous: 'reaim' }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
})

test('#574 R1: a gun that will not turn sends the pig out through the door, or holds it while its hand is full', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 2 — the get-out arm with the shot's record, 0x445130
  // from a building (0x448C72..0x448C8A): with nothing in hand it asks for
  // 61 BUILDING INOUT (0x445175), with something in hand it answers 0
  // (0x44517F..0x44518E; ai/executor-arms.md § The arms, kinds 0x100 and 0x400).
  const pillbox = { id: 9, mount: 'building' as const, kind: PILLBOX, magazine: [{ skill: 45, amount: 3 }] }
  const scene = { inside: pillbox, foes: [foe({ z: 9000 })] }
  const empty = createGruntBrain()
  expect(empty.decide(world({ ...scene, holding: 45 })).kind).toBe('shoot')
  expect(empty.decide(world({ ...scene, holding: null, previous: 'getOut' }))).toEqual({ kind: 'door', skill: 61 })
  const full = createGruntBrain()
  expect(full.decide(world({ ...scene, holding: 45 })).kind).toBe('shoot')
  expect(full.decide(world({ ...scene, holding: 45, previous: 'getOut' }))).toEqual({ kind: 'watch' })
  expect(full.explain?.()?.rung).toBe('fire-get-out-wait')
  // …and the fire again on the next step.
  expect(full.decide(world({ ...scene, holding: 45, previous: 'done' })).kind).toBe('shoot')
})

// **#961: A TARGET THAT DIES IN THE COMPUTER'S TURN IS KEPT** (exe:
// ai/dying-target.md). The battle shows the brain only the living
// (lib/game/battle/machineFacts.ts), so the brain keeps the dead target's
// last body itself.

/**
 * The world with pig `id` dead: off the field, the foes and the friends, as
 * the battle shows it, and off the map as well when `gone` — the exe's state
 * 8, against a corpse still lying, 6 or 7 (ai/dying-target.md, its head).
 */
const dying = (scene: AiWorld, id: number, gone: boolean): AiWorld => ({
  ...scene,
  field: scene.field.filter((pig) => pig.id !== id),
  foes: scene.foes.filter((pig) => pig.id !== id),
  friends: scene.friends.filter((pig) => pig.id !== id),
  gone: gone ? [id] : []
})

test('#961 R1: the target its TNT killed is kept: the pig still steps back near the charge', { tag: '@nodata' }, () => {
  // exe: ai/dying-target.md § What happens, by when the target dies (During a
  // kept turn) — the arm 0x446010 has counted `[ai+0x45C]` with the press,
  // so nothing re-plans; with bit 2 of the record set it steps back within
  // 3072 of the spot (0x446260..0x44626C), whatever the blast did to its
  // target, dying (6, 7) or gone (8). § What the player sees: it never turns
  // to a new target because the old one died.
  for (const gone of [false, true]) {
    const brain = layingBy()
    const after = world({ ...LAYER, at: LAID_AT, holding: SKILL.TNT })
    expect(brain.decide(dying(after, FOE_IDS, gone))).toEqual({ kind: 'stepBack', turn: 0 })
    expect(brain.explain?.()?.rung).toBe('lay-step-back')
  }
})

test('#961 R1: the target its TNT killed is kept: farther out the pig stands while the charge’s wait runs', { tag: '@nodata' }, () => {
  // exe: ai/dying-target.md § What happens, by when the target dies — farther
  // than 3072 it stands until the turn runs out (0x44627B → 0x4463D5), with
  // `[game+0x519]` up for the four seconds (turns/kept-turn.md).
  for (const gone of [false, true]) {
    const brain = layingBy()
    const off = world({ ...LAYER, at: { x: 0, z: 3000 - 0xc00 }, holding: SKILL.TNT, chargeWait: true })
    for (let step = 0; step < 3; step++) {
      expect(brain.decide(dying(off, FOE_IDS, gone))).toEqual({ kind: 'watch' })
      expect(brain.explain?.()?.rung).toBe('lay-stand')
    }
  }
})

test('#961 R2: carried 5120 or more, the re-think keeps its dead target and aims at its body', { tag: '@nodata' }, () => {
  // Also #530 R1's dead scenario: the long move's re-think keeps the same
  // pig as its target when that pig is now dead (the hidden and friend
  // scenarios are the two #530 R1 specs above).
  for (const gone of [false, true]) {
    const brain = createGruntBrain()
    // The turn's first think: B hidden, so the target is A (the long move's
    // scene of #530).
    expect(brain.decide(longMove({ timeLeft: 30 }, hiding(FOE_IDS + 1))).kind).toBe('walkPath')
    // Carried 5200 up the axis, in the rifle's line of A, A dead and B in
    // the open: the late drop's re-think with 0x20000 (ai/late-drop.md
    // § The gate, 0x4416B4..0x4416BF).
    const carried = dying(longMove({ at: { x: 0, z: 5200 }, timeLeft: 5 }, (pig) => pig), FOE_IDS, gone)
    expect(brain.decide(carried)).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('late')
    // exe: ai/rethink-long-move.md, 0x444632 — the picker answers nothing
    // there, so the re-think goes on with the target it had, "dead or
    // waiting (state 8, 1)" included; ai/dying-target.md, 0x468232 — the
    // dead pig keeps its body, which the list and the aim read: A's.
    expect(listedAt(brain)).toEqual([[Kind.Stand, SKILL.RIFLE, LONG_A.x, LONG_A.z]])
    const order = brain.decide(carried)
    expect(brain.explain?.()?.rung).toBe('shoot')
    expect(order.kind === 'shoot' ? order.target : order.kind).toEqual({ x: LONG_A.x, y: LONG_A.y, z: LONG_A.z })
  }
})

test('#961 R3: an empty list on a friend gone off the map gives the turn up; a friend’s corpse still lying is traded', { tag: '@nodata' }, () => {
  // The medic's step back on a wall of its own re-thinks with the blows on
  // the friend, which lists nothing (the scene of #505 above), and the friend
  // has died.
  const own: MapCells = { flags: (_tx, tz) => (tz === 33 ? 0x80 : 0), height: () => 0 }
  const after = world({ ...MEDIC_HANDS, cells: own, at: STRUCK_AT, holding: SKILL.HEALING_HANDS })
  // exe: ai/dying-target.md § Empty list on a dead target; 0x444782 — a target
  // in state 8 fails the friend test, and the re-think gives up with 1
  // (0x4447D2): 65 SKIP TURN for a MEDIC (ai/late-drop.md § An empty list).
  const gone = healedBy({ cells: own })
  expect(gone.decide(dying(after, FRIEND_IDS, true))).toEqual({ kind: 'watch' })
  expect(gone.explain?.()?.rung).toBe('heal-step-back-rethink')
  expect(gone.explain?.()?.candidates).toEqual([])
  expect(gone.decide(dying(after, FRIEND_IDS, true))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  // exe: ai/dying-target.md § Empty list on a dead target — a dying friend (6
  // or 7) passes the test and is traded for the head of the enemy list
  // (0x4447B0..0x4447CB), whose shot is listed.
  const lying = healedBy({ cells: own })
  expect(lying.decide(dying(after, FRIEND_IDS, false))).toEqual({ kind: 'watch' })
  expect(lying.explain?.()?.rung).toBe('heal-step-back-rethink')
  expect(lying.explain?.()?.candidates.map((one) => [one.kind, one.at?.z])).toEqual([[Kind.Shot, 5000]])
})

/**
 * **#656: a pig that takes a crate, and the turn after it.** A RIFLE in hand,
 * two crates behind the pig (1024 and 2048 off) and two foes: the nearer up
 * +z behind the box on its line (`ON_THE_LINE`), the other down +x. The near
 * crate holds a SNIPER RIFLE, a skill new to the pig, and is gone on the step
 * after the walk to it: collected, so the side has been handed a crate
 * (`[ai+0x4E0]`; lib/game/grunt.ts, `handed`).
 */
const NEAR_CRATE = { x: 0, y: 0, z: -1024, skill: SKILL.SNIPER_RIFLE, amount: 5 }
const FAR_CRATE = { x: 0, y: 0, z: -2048, skill: SKILL.RIFLE, amount: 5 }
const CRATE_FOES = [foe({ z: 3000 }), foe({ x: 3500, z: 0 })]
const BEFORE_CRATE = world({
  carrying: [{ skill: SKILL.RIFLE, amount: UNLIMITED }],
  foes: CRATE_FOES,
  crates: [NEAR_CRATE, FAR_CRATE],
  solids: [ON_THE_LINE]
})
const AFTER_CRATE = world({
  carrying: [{ skill: SKILL.RIFLE, amount: UNLIMITED }, { skill: SKILL.SNIPER_RIFLE, amount: 5 }],
  foes: CRATE_FOES,
  crates: [FAR_CRATE],
  solids: [ON_THE_LINE],
  previous: 'done'
})

/** The kind and price of each entry of the brain's last list. */
const pricedKinds = (brain: ReturnType<typeof createGruntBrain>): [number, number, number][] =>
  (brain.explain?.()?.candidates ?? []).map((one) => [one.kind, one.skill, one.price])

/** The turn of `NEAR_CRATE` from its think to the give-up on the near foe,
 * each step's rung. */
const crateTurn = (brain: ReturnType<typeof createGruntBrain>): string[] => {
  const rungs: string[] = []
  brain.decide(BEFORE_CRATE)
  rungs.push(brain.explain?.()?.rung ?? '?')
  for (let step = 0; step < 9; step++) {
    brain.decide(AFTER_CRATE)
    rungs.push(brain.explain?.()?.rung ?? '?')
  }
  return rungs
}

test('#656 R1: arriving at a crate re-thinks with no crate; a give-up after it lists the crates again', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(crateTurn(brain)).toEqual([
    // exe: ai/scorer-arms.md § Kind 0x40, 0x442F73 — 4600 and 4200 head the
    // think's list; the walk to the near one (ai/executor-arms.md, 0x445434).
    'walk-to-crate',
    // exe: ai/executor-arms.md § The arms, 0x445350 — there: the re-think
    // with 0xFFBF (0x445481..0x445489).
    'crate-there',
    // The sniper rifle and then the rifle at the near foe, neither with a
    // line (ai/aim-solver.md, 0x41588F..0x4158C6): the list run out, the
    // target once more (ai/walk.md § The turn, 0x441798), its walk and its
    // re-think with 0x2003 (0x444901..0x444913), the two shots again.
    'walk-to-shoot',
    'gun-no-line',
    'gun-no-line',
    'walk-to-target',
    'target-rethink',
    'walk-to-shoot',
    'gun-no-line',
    // The list run out the second time: the give-up 0x449FC0, the next foe
    // and its re-think with 0x2043 (ai/walk.md § The turn, 0x44174F..0x4417B1,
    // 0x44A02E).
    'gun-no-line'
  ])
  // exe: ai/executor-arms.md, 0x44519D..0x4451AD — the give-up's mask 0x2043
  // holds the crates: the far crate is listed again, 200 × (25 − 2048 / 512)
  // = 4200 (ai/scorer-arms.md § Kind 0x40, 0x442F73), and heads the list.
  expect(pricedKinds(brain)[0]).toEqual([Kind.Crate, -1, 4200])
})

test('#754 R4: a crate or a drum gone up in its turn counts as one handed over', { tag: '@nodata' }, () => {
  for (const [bursts, rung] of [
    [0, 'walk-to-crate'],
    [1, 'crate-there']
  ] as const) {
    const brain = createGruntBrain()
    brain.decide(BEFORE_CRATE)
    expect(brain.explain?.()?.rung).toBe('walk-to-crate')
    // The walk to the near one refused, the far one is next. Both still lie there: what
    // went up was a drum, which the list never holds.
    brain.decide({ ...BEFORE_CRATE, previous: 'blocked', bursts })
    // exe: 0x4653E1..0x465409 — the blast's own tail, for every kind: `[ai+0x4E0]` = 1;
    // there without walking (0x4453DD, 0x44543B).
    expect(brain.explain?.()?.rung).toBe(rung)
  }
})

test('#656 R1: the re-think on arriving lists no crate, though one still lies within reach', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  brain.decide(BEFORE_CRATE)
  expect(brain.explain?.()?.rung).toBe('walk-to-crate')
  expect(brain.decide(AFTER_CRATE)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('crate-there')
  // exe: ai/executor-arms.md § The arms, 0x445481 — the mask 0xFFBF, every
  // kind but 0x40: the far crate, 2048 off, is not listed.
  expect(pricedKinds(brain).map(([kind]) => kind)).toEqual([Kind.Shot, Kind.Shot])
})

test('#656 R2: arriving clears the shot’s walk flag, so the next shot walks again', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  crateTurn(brain)
  // The give-up's plan is the far crate. exe: ai/executor-arms.md § The arms,
  // 0x4453DD — the side has been handed a crate since the turn's think, so it
  // is there without walking, and re-thinks.
  brain.decide(AFTER_CRATE)
  expect(brain.explain?.()?.rung).toBe('crate-there')
  // exe: 0x44546C — `[ai+0x47C]` = 0: the shot walks first again
  // (ai/walk.md § The shot's walk, 0x445B53..0x445B70), though it walked
  // already this turn.
  expect(brain.decide(AFTER_CRATE).kind).toBe('walkPath')
  expect(brain.explain?.()?.rung).toBe('walk-to-shoot')
})

test('#656 R2: the skill a crate gave is the one the re-think on arriving prices as just picked up', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  brain.decide(BEFORE_CRATE)
  brain.decide(AFTER_CRATE)
  /** The same re-think's list priced with no skill just picked up. */
  const unpicked = thinkList({
    world: AFTER_CRATE,
    me: AFTER_CRATE.field[0],
    target: AFTER_CRATE.field[1],
    mask: 0xffbf,
    picked: null,
    cratesCounted: 0,
    aside: null,
    flown: false,
    scriptPoint: false
  }).list.map((entry) => [entry.deed.kind, entry.deed.skill, entry.price])
  // exe: weapons/suicide.md § `[ai+0x4E4]` — 0x449DE0 answers the skill of
  // the first slot that differs from the copy the arm took on its first call
  // (0x4453D8), the SNIPER RIFLE's new slot, written to `[ai+0x4E4]` before
  // the re-think (0x445478); ai/scorer.md, 0x442C1A..0x442C28 — a shot of the
  // skill just picked up is worth 500 more.
  expect(unpicked).toEqual([
    [Kind.Shot, SKILL.SNIPER_RIFLE, 2280],
    [Kind.Shot, SKILL.RIFLE, 1640]
  ])
  expect(pricedKinds(brain)).toEqual([
    [Kind.Shot, SKILL.SNIPER_RIFLE, 2780],
    [Kind.Shot, SKILL.RIFLE, 1640]
  ])
  // The far crate, there at once on the give-up's plan: the copy taken on
  // that same call, nothing differs, and `[ai+0x4E4]` is 0 (0x449E19).
  const again = createGruntBrain()
  crateTurn(again)
  again.decide(AFTER_CRATE)
  expect(again.explain?.()?.rung).toBe('crate-there')
  expect(pricedKinds(again)).toEqual([
    [Kind.Shot, SKILL.SNIPER_RIFLE, 2280],
    [Kind.Shot, SKILL.RIFLE, 1640]
  ])
})

// **#687: THE TARGETING VIEW, kind 0x2000's arm 0x4463E0** for 34 and 57..59
// (lib/game/targetingArm.ts).

/** One slot of `skill` and nothing else, foes where the test puts them. */
const caller = (skill: number, foes: Seen[], over: Parameters<typeof world>[0] = {}): Parameters<typeof world>[0] => ({
  carrying: [{ skill, amount: 1 }],
  foes,
  ...over
})

test('#687: 58 at a lone target waits for the round or for a strike called, and is then one order onto the target', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md § Cases 5 and 6 — 0x443885: `[game+0x536]`
  // clear in an early round prices a lone target at nothing.
  const alone = caller(SKILL.AIR_STRIKE, [foe({ x: -700, y: 0, z: 3000.9 })])
  const early = createGruntBrain()
  early.decide(world(alone))
  expect(early.explain?.()?.rung).not.toBe('target-view')
  const brain = createGruntBrain()
  // exe: ai/targeting-arm.md, 0x44646C..0x44652F — no packed point: the
  // target's own position, whole words.
  expect(brain.decide(world({ ...alone, airCalled: true }))).toEqual({
    kind: 'target',
    skill: SKILL.AIR_STRIKE,
    point: { x: -700, z: 3000, height: 160 },
    fresh: true
  })
  // Cut short it is taken up again, the arm's stamp and press kept: only a
  // re-think's reset clears them (0x4443F0, 0x4443FD).
  expect(brain.decide(world({ ...alone, airCalled: true }))).toMatchObject({ kind: 'target', fresh: false })
  // Carried out, it answers nothing more (0x44654D → 0x446824).
  expect(brain.decide(world({ ...alone, airCalled: true, previous: 'done' }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('view-called')
  expect(brain.decide(world({ ...alone, airCalled: true, previous: 'done' }))).toEqual({ kind: 'watch' })
  // A new turn starts it afresh.
  brain.reset()
  expect(brain.decide(world({ ...alone, airCalled: true }))).toMatchObject({ kind: 'target', fresh: true })
})

test('#687 R1: 34 goes for the middle of the target’s group, on the ground there', { tag: '@nodata' }, () => {
  // exe: ai/targeting-arm.md, 0x44646C..0x44652F — the packed point, its y
  // `Map::SampleHeight` there, which doubles the stored cell (0x4A5140).
  const brain = createGruntBrain()
  const hill: MapCells = { flags: () => 0, height: () => 640 }
  const order = brain.decide(world(caller(34, [foe({ x: 0, z: 6000 }), foe({ x: 1200, z: 6000 })], { cells: hill })))
  expect(order).toEqual({ kind: 'target', skill: 34, point: { x: 600, z: 6000, height: 1280 }, fresh: true })
})

test('#706 R3: on the campaign\'s second lap 58 at a lone target is called in the first round', { tag: '@nodata' }, () => {
  // exe: ai/aim-error.md § The second lap, ai/scorer-kind-2000.md — the early
  // hold asks `[ai+0x509]` (0x443864, 0x4438D0): set, the lone target is
  // priced in round one with no strike called, and the arm goes onto it.
  const alone = caller(SKILL.AIR_STRIKE, [foe({ x: -700, y: 0, z: 3000.9 })])
  expect(createGruntBrain().decide(world({ ...alone, secondLap: true }))).toMatchObject({
    kind: 'target',
    skill: SKILL.AIR_STRIKE,
    fresh: true
  })
})

test('#687 R5: a pig inside a building is offered the strike there, with no getting out first', { tag: '@nodata' }, () => {
  // exe: ai/targeting-arm.md § A pig inside a building — the lister offers
  // 57..59 inside (0x4422B8..0x4422D4) and the arm reads nothing of the seat.
  const inside = { id: 9, mount: 'building' as const, kind: 4, magazine: [] }
  const brain = createGruntBrain()
  const order = brain.decide(world(caller(SKILL.CLUSTER_AIR_STRIKE, [foe({ x: 0, z: 6000 }), foe({ x: 500, z: 6000 })], { inside })))
  expect(order).toMatchObject({ kind: 'target', skill: SKILL.CLUSTER_AIR_STRIKE })
})

// **#1336: NOBODY TO TARGET.** Every enemy dead, hiding or off the field
// (none in the world's foes), and on the map a building and a vehicle, which
// every target is offered (lib/game/lister.ts). Both are full, so the price
// of getting into either is nothing and the list on a friend is the heal
// alone.

/** What lies on the map in every #1336 scene: a full building and vehicle. */
const NOBODY_MAP = {
  foes: [],
  mounts: [
    bigGun({ aboard: 1 }),
    bigGun({ id: 51, mount: 'vehicle', kind: 0, x: -3000, aboard: 1, magazine: [{ skill: 47, amount: 5 }] })
  ],
  cells: OPEN_CELLS
}

test('#1336 R1: with nobody to target and no friend to heal the turn is skipped', { tag: '@nodata' }, () => {
  // exe: ai/rethink-no-target.md § A re-think that starts with 0 — the
  // lister's picker finds nobody (0x441A62..0x441A70) and it lists nothing
  // (0x441A83..0x441A97); the think on an empty list with no target asks for
  // 65 SKIP TURN (0x4418C9 → 0x441914..0x441929).
  for (const rank of [0, 12]) {
    const brain = createGruntBrain()
    expect(brain.decide(world({ ...NOBODY_MAP, rank, friends: [{ x: 0, y: 0, z: 1000, health: 80 }] })), `class ${rank}`).toEqual({
      kind: 'hold',
      skill: SKILL.SKIP_TURN
    })
  }
})

test('#1336 R1: a SURGEON whose hurt friend it cannot heal thinks again every step', { tag: '@nodata' }, () => {
  // GUNS seed 1, turn 198: BASIL, a SURGEON with nothing to heal with, and
  // a friend at 60% of its health or less. exe: ai/walk-choice.md § The
  // picker, in order — the medic's stage takes that friend when no enemy is
  // left (0x4497A0, 0x44984C..0x4498BF); the list on it comes out empty, so
  // the think takes the enemy list's head, 0 when the list is empty
  // (0x44190B; 0x44948E..0x449496), and answers nothing (`ai/plan-list.md`
  // 4). The next step's think lists on 0, and its lister's picker takes the
  // same friend again (0x441A62..0x441A70): nothing, every step, until the
  // turn's clock runs out.
  const scene = { ...NOBODY_MAP, rank: 13, carrying: [], friends: [{ x: 0, y: 0, z: 1000, health: 10 }], friendCeiling: 80 }
  const brain = createGruntBrain()
  for (let step = 0; step < 3; step++) {
    expect(brain.decide(world(scene)), `step ${step}`).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('think-again')
  }
  // The friend healed past 60% (by anything): the picker finds nobody, and
  // the think on no target asks for SKIP TURN (0x4418C9 → 0x441914).
  expect(brain.decide(world({ ...scene, friends: [{ x: 0, y: 0, z: 1000, health: 80 }] }))).toEqual({
    kind: 'hold',
    skill: SKILL.SKIP_TURN
  })
})

/** The exe's fault as the brain answers it (lib/game/exeFault.ts). */
const FAULTS: Order = { kind: 'exeFault', fault: RETHINK_NO_TARGET }

/** The null test the exe leaves out, put in (`Patches['rethinkTarget']`). */
const TARGET_PATCH: Patches = { ...WALK_PATCH, rethinkTarget: true }

test('#822 R1: a heal’s re-think with nobody left to target ends the program', { tag: '@nodata' }, () => {
  // exe: ai/rethink-no-target.md § The ways in — the heal by hand with no
  // enemy on the field: 1536 off the friend the arm takes the enemy list's
  // head, 0 (0x446C44), and re-thinks on it (0x446C54), which takes the
  // reset's fresh arm (0x4444AA → 0x4444B8) and the lister's picker
  // (0x441A70). The friend healed, the picker finds nobody: the exe reads
  // the state of the target 0 (0x44477C) and the program ends
  // (library/exception-filter.md § What the player sees).
  const scene = { ...MEDIC_HANDS, ...NOBODY_MAP }
  const brain = healedBy(NOBODY_MAP)
  const healed = { ...scene, friends: [{ x: 0, y: 0, z: 1000, health: 80 }], holding: SKILL.HEALING_HANDS }
  const far = { x: 0, z: 1000 - 0x600 }
  expect(brain.decide(world({ ...healed, at: far }))).toEqual(FAULTS)
  expect(brain.explain?.()?.rung).toBe('heal-rethink')
  expect(RETHINK_NO_TARGET.address).toBe(0x44477c)
  // The program has ended there: an answer that the seat never read is said
  // again, and only the next turn starts clean.
  expect(brain.decide(world({ ...healed, holding: null, at: far }))).toEqual(FAULTS)
  brain.reset()
  expect(brain.decide(world({ ...healed, holding: null, at: far }))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })

  // exe-fix: the think's own test (0x4418C9 → 0x441914..0x441929) put into the
  // re-think — with the patch on, nothing that step and then 65 SKIP TURN.
  const patched = healedBy({ ...NOBODY_MAP, patches: TARGET_PATCH })
  expect(patched.decide(world({ ...healed, at: far, patches: TARGET_PATCH }))).toEqual({ kind: 'watch' })
  expect(patched.explain?.()?.rung).toBe('heal-rethink')
  expect(patched.decide(world({ ...healed, holding: null, at: far, patches: TARGET_PATCH }))).toEqual({
    kind: 'hold',
    skill: SKILL.SKIP_TURN
  })
  // A friend still at 60% or less is the fresh picker's answer, and the
  // re-think with 0x2053 heals it (`ai/rethink-no-target.md` § What the
  // player sees).
  const again = healedBy(NOBODY_MAP)
  expect(again.decide(world({ ...scene, at: far, holding: SKILL.HEALING_HANDS }))).toEqual({ kind: 'watch' })
  expect(again.explain?.()?.rung).toBe('heal-rethink')
  expect(again.explain?.()?.candidates.map((one) => one.kind)).toContain(Kind.Heal)
})

test('#822 R1: the heal’s re-think does not end the program while the picker finds anybody', { tag: '@nodata' }, () => {
  // exe: ai/rethink-no-target.md § The picker finds nobody — the enemy test
  // passes over states 8 and 1 and the hidden alone (0x44A7FB..0x44A82C), so
  // one come out of hiding is found, and so is a corpse still lying (state 6
  // or 7; ai/dying-target.md).
  const scene = { ...MEDIC_HANDS, ...NOBODY_MAP, friends: [{ x: 0, y: 0, z: 1000, health: 80 }], holding: SKILL.HEALING_HANDS }
  for (const [who, health] of [['one come out of hiding', 50], ['a corpse still lying', 0]] as const) {
    const brain = healedBy(NOBODY_MAP)
    const order = brain.decide(world({ ...scene, at: { x: 0, z: 1000 - 0x600 }, foes: [foe({ z: 5000, health })] }))
    expect(brain.explain?.()?.rung, who).toBe('heal-rethink')
    expect(order, who).toEqual({ kind: 'watch' })
  }
})

test('#822 R1: a medic that gets into a PILLBOX with nobody to target ends the program there, in a BIG_GUN not', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x445029..0x445047 — in a PILLBOX the
  // arm takes the enemy list's head before its re-think, 0 when the list is
  // empty (0x445037, 0x449490), and the fresh picker takes the head too for a
  // pig in a PILLBOX, its hurt friend passed over (0x448F95..0x448FAD). In a
  // BIG_GUN the re-think keeps the friend it had.
  const hurt = { rank: 12, carrying: [], foes: [], friends: [{ x: 0, y: 0, z: 1000, health: 10 }], friendCeiling: 80 }
  for (const [kind, ends] of [[PILLBOX, true], [1, false]] as const) {
    const gun = bigGun({ kind })
    const brain = createGruntBrain()
    expect(brain.decide(world({ ...hurt, mounts: [gun], doors: { building: 50, vehicle: null } })), `kind ${kind}`).toEqual({
      kind: 'door',
      skill: 61
    })
    const inside = { id: 50, mount: 'building' as const, kind, magazine: [...gun.magazine] }
    const seated = world({ ...hurt, mounts: [{ ...gun, aboard: 1, holder: 0 }], inside })
    expect(brain.decide(seated), `kind ${kind}`).toEqual(ends ? FAULTS : { kind: 'watch' })
    expect(brain.explain?.()?.rung, `kind ${kind}`).toBe('board-rethink')
  }
})

test('#822 R1: at a crate with every enemy gone from sight the re-think ends the program', { tag: '@nodata' }, () => {
  // exe: ai/rethink-no-target.md § The ways in — the crate's arm runs the
  // picker itself (0x44544B) and re-thinks with no test between
  // (0x445481..0x445489). Whether it finds nobody is the rank's: a SNIPER walks
  // the pigs as they now are (0x4496FC..0x449724), a GRUNT takes the head of
  // the list the turn began with (0x44958F), whoever has hidden since.
  for (const [rank, ends] of [[9, true], [0, false]] as const) {
    const ranked = (scene: AiWorld): AiWorld => ({
      ...scene,
      acting: { ...scene.acting, rank },
      field: scene.field.map((pig) => (pig.id === scene.acting.id ? { ...pig, rank } : { ...pig, hidden: scene === AFTER_CRATE }))
    })
    const brain = createGruntBrain()
    brain.decide(ranked(BEFORE_CRATE))
    expect(brain.explain?.()?.rung, `class ${rank}`).toBe('walk-to-crate')
    expect(brain.decide(ranked(AFTER_CRATE)), `class ${rank}`).toEqual(ends ? FAULTS : { kind: 'watch' })
    expect(brain.explain?.()?.rung, `class ${rank}`).toBe('crate-there')
  }
})

test('#822 R1: a give-up with its list spent ends the program only when nobody is left in sight', { tag: '@nodata' }, () => {
  // Two foes down one blocked line, a loaded PILLBOX, a GRENADE in the pig's own
  // kit. exe: ai/rethink-no-target.md § The ways in, the give-up — the list
  // spent it stores 0 (0x44A023) and re-thinks on it with 0x100 to get out
  // (0x44A067..0x44A06F). The list built again still holds the pig it gave up,
  // if that one still passes the test, and then there is no fault.
  const seat = {
    inside: { id: 9, mount: 'building' as const, kind: PILLBOX, magazine: [{ skill: 45, amount: 3 }] },
    carrying: [{ skill: SKILL.GRENADE, amount: 3 }],
    solids: [ON_THE_GUNS_LINE]
  }
  const foes = [foe({ z: 3000 }), foe({ z: 3500 })]
  for (const [later, ends] of [[[], true], [foes, false]] as const) {
    const brain = createGruntBrain()
    expect(brain.decide(world({ ...seat, foes }))).toEqual({ kind: 'watch' })
    expect(brain.decide(world({ ...seat, foes: [...later] })), `${later.length} in sight`).toEqual(ends ? FAULTS : { kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('gun-no-line')
  }
})

test('#1295 R1: a scout, sniper or spy with no gun shot to take hides, and the enemy left with nobody to see skips', { tag: '@nodata' }, () => {
  // No shot by the reach here; the ground in the way drops it by the same arm.
  // The shipped core, open ground, a RIFLE, the one enemy 12000 off: past the
  // rifle's 9867 (exe: ai/aim-solver.md § The straight branch, 33 frames of
  // 299), so the shot, the target once more and the late drop's shot are each
  // dropped (−2: 0x445C9A, 0x444A24 refused at 0x461B08, 0x445772), and the
  // give-up asks for 55 HIDE for classes 8..10 on foot (0x44A0CE..0x44A0F2).
  const far = { foes: [foe({ z: 12000 })], cells: OPEN_CELLS, patches: SHIPPED_PATCHES }
  for (const rank of [8, 9, 10]) {
    const brain = createGruntBrain()
    const orders: Order[] = []
    while (orders.at(-1)?.kind !== 'hold' && orders.length < 20) orders.push(brain.decide(world({ ...far, rank })))
    expect(orders.at(-1), `class ${rank}`).toEqual({ kind: 'hold', skill: SKILL.HIDE })
    expect(new Set(orders.slice(0, -1).map((order) => order.kind)), `class ${rank}`).toEqual(new Set(['watch']))
  }
  // exe: 0x44A81A..0x44A822, 0x448FDD..0x448FE5 — a hidden pig is on neither
  // the enemy list nor the picker's, so the lister lists nothing
  // (0x441A83..0x441A97) and the think asks for 65 (0x4418C9 → 0x441914).
  const scene = world(far)
  const brain = createGruntBrain()
  expect(brain.decide({ ...scene, field: scene.field.map(hiding(FOE_IDS)) })).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  expect(brain.explain?.()?.candidates).toEqual([])
})

// **#1012: A TARGET WHOSE BODY HAS MOVED** (exe: ai/kind-10000-inside.md § The
// re-plan 0x444237): the executor re-thinks before any arm runs.

/** The kinds of the last decision's list, each once. */
const kindsOf = (brain: ReturnType<typeof createGruntBrain>): Kind[] => [
  ...new Set((brain.explain?.()?.candidates ?? []).map((one) => one.kind))
]

const REPLANNED: { name: string; kind: Kind; scene: Parameters<typeof world>[0] }[] = [
  { name: 'a shot', kind: Kind.Shot, scene: { ...FAR, foes: [foe({ z: 9000 })] } },
  { name: 'a blow', kind: Kind.Blow, scene: { carrying: [{ skill: SKILL.BAYONET, amount: UNLIMITED }], foes: [foe({ z: 1000 })] } },
  { name: 'a charge', kind: Kind.Special, scene: { ...LAYER, foes: [foe({ z: 3000 })] } },
  { name: 'a crate', kind: Kind.Crate, scene: { crates: [{ ...REFUSED_CRATE }], foes: [foe({ z: 3000 })] } }
]

for (const { name, kind, scene } of REPLANNED) {
  test(`#1012 R1: carrying out ${name}, the target moved is thought about again on that kind alone, and no arm runs`, { tag: '@nodata' }, () => {
    const brain = createGruntBrain()
    brain.decide(world(scene))
    expect(brain.explain?.()?.chose?.kind).toBe(kind)
    const [target] = world(scene).foes
    const moved = world({ ...scene, foes: [{ ...target, x: target.x + 700 }] })
    // exe: ai/kind-10000-inside.md § The re-plan, 0x4441B6..0x44423C — the new
    // place is stored, the re-think 0x444740 is asked with the plan's kind and
    // its answer returned: the step answers nothing.
    expect(brain.decide(moved)).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung).toBe('replan')
    expect(kindsOf(brain)).toEqual([kind])
    // The words are the new place now: the next call is the arm's.
    brain.decide(moved)
    expect(brain.explain?.()?.rung).not.toBe('replan')
  })
}

test('#1012 R1, R3: the place is compared whole, each axis cut toward zero', { tag: '@nodata' }, () => {
  // exe: 0x444154..0x4441B0 — x, y and z, each made whole by 0x4AE390, which
  // cuts toward zero on both sides of it.
  const blade = { carrying: [{ skill: SKILL.BAYONET, amount: UNLIMITED }] }
  const at = { x: -10.2, y: -20.5, z: 1000.3 }
  const rungAt = (to: Partial<typeof at>): string | undefined => {
    const brain = createGruntBrain()
    brain.decide(world({ ...blade, foes: [foe(at)] }))
    brain.decide(world({ ...blade, foes: [foe({ ...at, ...to })] }))
    return brain.explain?.()?.rung
  }
  // The body is 160 over the soles, up-positive: 180.5.
  for (const same of [{}, { x: -10.9 }, { x: -10 }, { y: -20 }, { y: -20.9 }, { z: 1000.9 }]) {
    expect(rungAt(same), JSON.stringify(same)).not.toBe('replan')
  }
  for (const off of [{ x: -11 }, { x: -9.9 }, { y: -21 }, { y: -19.9 }, { z: 1001 }, { z: 999.9 }]) {
    expect(rungAt(off), JSON.stringify(off)).toBe('replan')
  }
})

test('#1012 R1: the reset clears the aimed flag, so the arm draws its aim error again', { tag: '@nodata' }, () => {
  // exe: 0x4443EA clears `[ai+0x111]`; the aim step then calls the aim error
  // 0x446DF0 again (0x446D8B).
  let high = false
  const scene = { carrying: [{ skill: SKILL.GRENADE, amount: UNLIMITED }], roll: () => (high ? 1 : 0) }
  const brain = createGruntBrain()
  const first = aimOf(handsTo(brain, { ...scene, foes: [foe({ z: 3000 })] }))
  high = true
  const moved = world({ ...scene, foes: [foe({ z: 3001 })] })
  brain.decide(moved)
  expect(brain.explain?.()?.rung).toBe('replan')
  expect(aimOf(afterWalk(brain, moved)).bearing).not.toBe(first.bearing)
})

test('#1012 R1: a walk to shoot cut by the re-plan is still to be walked', { tag: '@nodata' }, () => {
  // exe: 0x447D7A — `[ai+0x47C]`, the shot's walk made, is set at its end, so
  // the plan made while it was still out walks.
  const brain = createGruntBrain()
  const open = { cells: OPEN_CELLS }
  expect(brain.decide(world({ ...open, foes: [foe({ z: 9000 })] })).kind).toBe('walkPath')
  const moved = world({ ...open, foes: [foe({ x: 700, z: 9000 })] })
  brain.decide(moved)
  expect(brain.explain?.()?.rung).toBe('replan')
  expect(brain.decide(moved).kind).toBe('walkPath')
})

test('#1012 R1: an enemy that no longer gives the plan’s kind has the turn given up', { tag: '@nodata' }, () => {
  // exe: 0x444774..0x4447D9 — an empty list on an enemy gives up with 1:
  // SKIP TURN. A blow is listed only within its reach of the scorer, so the
  // foe is carried off across the map.
  const blade = { carrying: [{ skill: SKILL.BAYONET, amount: UNLIMITED }] }
  const brain = createGruntBrain()
  brain.decide(world({ ...blade, foes: [foe({ z: 1000 })] }))
  const off = world({ ...blade, foes: [foe({ x: 15000, z: 15000 })] })
  brain.decide(off)
  expect(brain.explain?.()).toMatchObject({ rung: 'replan', candidates: [] })
  expect(brain.replan()).toBeNull()
  expect(brain.decide(off)).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
})

test('#1012 R2: with FIRE pressed for the plan nothing re-plans', { tag: '@nodata' }, () => {
  // exe: 0x444110..0x44412E — byte `[ai+0x458]` or `[ai+0x45C]` set. A grenade
  // let go counts `[ai+0x45C]` (0x448E69); a charge laid its own (0x44638C).
  const lob = { carrying: [{ skill: SKILL.GRENADE, amount: 3 }], foes: [foe({ z: 3000 })] }
  const thrower = createGruntBrain()
  expect(shot(handsTo(thrower, lob))).toBe(SKILL.GRENADE)
  expect(thrower.replan(), 'not pressed yet').toEqual({ id: FOE_IDS, at: { x: 0, y: 160, z: 3000 } })
  thrower.decide(world({ ...lob, foes: [foe({ x: 700, z: 3000 })], previous: 'done' }))
  expect(thrower.explain?.()?.rung).toBe('second-press')
  expect(thrower.replan()).toBeNull()
  // An unaimed weapon's press leaves the byte `[ai+0x458]` set (0x448EA0).
  const gun = { foes: [foe({ z: 3000 })] }
  const shooter = createGruntBrain()
  expect(shot(handsTo(shooter, gun))).toBe(SKILL.RIFLE)
  shooter.decide(world({ foes: [foe({ x: 700, z: 3000 })], previous: 'done' }))
  expect(shooter.explain?.()?.rung).not.toBe('replan')
  expect(shooter.replan()).toBeNull()
  const layer = layingBy()
  layer.decide(world({ ...LAYER, at: LAID_AT, holding: SKILL.TNT, foes: [foe({ x: 700, z: 3000 })] }))
  expect(layer.explain?.()?.rung).toBe('lay-step-back')
})

test('#1012 R2: with no target nothing re-plans', { tag: '@nodata' }, () => {
  // exe: 0x444110 — `[ai+0x3C4]` null; the picker's words are then −1 each
  // (0x449454..0x449467).
  const scene = world({ crates: [{ ...REFUSED_CRATE }], foes: [foe()] })
  const brain = createGruntBrain()
  const unseen = { ...scene, field: scene.field.map(hiding(FOE_IDS)) }
  for (let step = 0; step < 3; step++) {
    brain.decide(unseen)
    expect(brain.explain?.()?.rung).not.toBe('replan')
    expect(brain.replan()).toBeNull()
  }
})

test('#1012 R3: with the target where it was the arm runs', { tag: '@nodata' }, () => {
  // exe: 0x4441B0 — the three equal, on to the kind's arm.
  const brain = createGruntBrain()
  brain.decide(world(FAR))
  expect(brain.explain?.()?.rung).toBe('walk-to-shoot')
  expect(brain.decide(world({ ...FAR, previous: 'done' })).kind).toBe('shoot')
})

test('#1012: a swim to the shore is not watched, and the late drop leaves the words as they were', { tag: '@nodata' }, () => {
  // exe: 0x44153D..0x441554 — in state 2 the step answers nothing, so no
  // executor is called.
  const swimmer = createGruntBrain()
  swimmer.decide(world(FAR))
  expect(swimmer.replan()).not.toBeNull()
  swimmer.decide(world({ ...FAR, swimming: true }))
  expect(swimmer.explain?.()?.rung).toBe('shore')
  expect(swimmer.replan()).toBeNull()
  // exe: 0x4416B4..0x4416CB — the late drop re-thinks on 0x20000 and returns
  // before the executor; the call after it finds the target off the words.
  const late = createGruntBrain()
  late.decide(world({ ...FAR, timeLeft: 30 }))
  const moved = world({ ...FAR, foes: [foe({ x: 700, z: 9000 })], timeLeft: 5 })
  late.decide(moved)
  expect(late.explain?.()?.rung).toBe('late')
  late.decide(moved)
  expect(late.explain?.()?.rung).toBe('replan')
  expect(kindsOf(late)).toEqual([Kind.Stand])
})

test('#1012 R1: a target that moves while the charge’s pig swims for the shore is one re-plan, once it is out', { tag: '@nodata' }, () => {
  // exe: 0x4462FD..0x44630C puts the pig in state 2, and 0x44153D..0x441554
  // leaves the step before the executor until it is out.
  let draws = 0
  const wet = { ...LAYER, swims: true, roll: () => (draws++, 0.5) }
  const brain = createGruntBrain()
  brain.decide(world(wet))
  const swimming = { ...wet, at: LAID_AT, swimming: true, swimClip: true }
  expect(brain.decide(world(swimming))).toEqual({ kind: 'shore' })
  const before = draws
  const [target] = world(wet).foes
  const moved = (x: number): { foes: Seen[] } => ({ foes: [{ ...target, x }] })
  for (const x of [100, 200, 300]) {
    expect(brain.decide(world({ ...swimming, ...moved(x), goingHome: true }))).toEqual({ kind: 'watch' })
    expect(brain.explain?.()?.rung, `the target at ${x}`).toBe('lay-stand')
  }
  expect(draws, 'nothing drawn while it swims').toBe(before)
  const out = world({ ...wet, ...moved(300), at: { x: 1000, z: LAID_AT.z } })
  brain.decide(out)
  expect(brain.explain?.()?.rung).toBe('replan')
  brain.decide(out)
  expect(brain.explain?.()?.rung).not.toBe('replan')
})

test('#1012: the give-up’s last step takes its list’s head back without its place, so that plan is thought twice', { tag: '@nodata' }, () => {
  // exe: 0x44A0AF — the head put in as the target with no write of the words,
  // which are those of the last listed pig that is not the target the give-up
  // began with (0x44A8C7..0x44A8E8, 0x44A91E..0x44A972). The nearer the target:
  // the farther's words, off on the next call, which re-thinks on 0x20000. The
  // farther, in a building, the target (the picker's stage 2,
  // 0x4490BF..0x449145): the nearer's own words, and nothing to think over.
  // Two foes past the rifle's reach.
  const scene = world({ foes: [foe({ z: 12000 }), foe({ x: 900, z: 12500 })], cells: OPEN_CELLS, patches: SHIPPED_PATCHES })
  const housed = scene.field.map((pig) =>
    pig.id === FOE_IDS + 1 ? { ...pig, inside: { mount: 'building' as const, kind: PILLBOX } } : pig
  )
  for (const { far, target, replans } of [
    { far: scene, target: 12000, replans: [{ rung: 'replan', kinds: [Kind.Stand] }] },
    { far: { ...scene, field: housed }, target: 12500, replans: [] }
  ]) {
    const brain = createGruntBrain()
    const lists: { rung: string | undefined; kinds: Kind[] }[] = []
    const targets: (number | undefined)[] = []
    for (let step = 0; step < 20; step++) {
      const order = brain.decide(far)
      lists.push({ rung: brain.explain?.()?.rung, kinds: kindsOf(brain) })
      targets.push(brain.replan()?.at.z)
      if (order.kind === 'hold') break
    }
    expect(targets[0], 'the target it began with').toBe(target)
    expect(lists.some((one) => one.kinds.includes(Kind.Stand)), 'the give-up’s last step').toBe(true)
    expect(lists.filter((one) => one.rung === 'replan'), `the target at ${target}`).toEqual(replans)
  }
})

test('#1012 R1: the late drop’s throw with no solution draws its error again too', { tag: '@nodata' }, () => {
  // exe: 0x446DB9..0x446DD3 — for a kind-0x20000 plan the aim error is called
  // though the solver failed. A grenade at 12000, past its longest throw.
  let high = false
  const scene = { ...FAR, carrying: [{ skill: SKILL.GRENADE, amount: 3 }], roll: () => (high ? 1 : 0) }
  const brain = createGruntBrain()
  brain.decide(world({ ...scene, foes: [foe({ z: 12000 })], timeLeft: 30 }))
  const late = { ...scene, foes: [foe({ z: 12000 })], timeLeft: 5 }
  brain.decide(world(late))
  expect(kindsOf(brain)).toEqual([Kind.Stand])
  const first = aimOf(brain.decide(world(late)))
  high = true
  const moved = world({ ...late, foes: [foe({ z: 12001 })] })
  brain.decide(moved)
  expect(brain.explain?.()?.rung).toBe('replan')
  // The reset clears the late drop's latch as well (0x44444D): it drops the plan
  // once more before the arm runs.
  brain.decide(moved)
  expect(brain.explain?.()?.rung).toBe('late')
  expect(aimOf(brain.decide(moved)).bearing).not.toBe(first.bearing)
})
