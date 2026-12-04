// PHASE 002 (domain) — the GRUNT brain. Pure, no Electron.
//
// A brain is a function: world in, one order out (lib/game/grunt.ts). So the
// spec is a set of small worlds and the order each one deserves — no engine,
// no clock, no pig. The guns the worlds carry are the engine's own, and
// every range and damage below is computed from its tables
// (lib/game/projectile.ts) rather than written down, so a rebalance cannot
// rot this file.

import { test, expect } from '@playwright/test'

import {
  createGruntBrain,
  SIDE_STEP,
  FRIEND_CLEARANCE,
  PITCH_WITHIN
} from '../src/lib/game/grunt'
import { CLOSE_TO, SHELTER_FROM, SHELTER_NEAR, STAND_RINGS, priceKit } from '../src/lib/game/evaluate'
import { fromExeY } from '../src/lib/game/terrain'
import { BLAST_CORE } from '../src/lib/game/grenade'
import type { AiWorld, FieldPig, Seen } from '../src/lib/game/ai'
import type { Order } from '../src/lib/game/orders'
import { SKILL } from '../src/lib/game/skills'
import { walkSpeed } from '../src/lib/game/movement'
import { GRUNT_WALK_GRANT } from '../src/lib/game/walkGrant'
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
import { AIM_LOB, AIM_UNITS } from '../src/lib/game/aim'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { mapId } from '../src/lib/game/missions'
import { NO_FALLBACK } from '../src/lib/game/fallbackSpot'
import type { Fallback } from '../src/lib/game/fallbackSpot'

/** The computer's path object on an OPEN FIELD round the acting pig: no
 * tile flags, no objects, nobody ringed — the exe's own grid build and
 * search (lib/game/searchGrid.ts, lib/game/pathSearch.ts) with nothing to go
 * round. */
const openField = (
  rank: number,
  players: number,
  at: { x: number; z: number },
  tiles: (tx: number, tz: number) => number = () => 0,
  clock: SearchClock = stillClock
): PathObject => {
  const start = { x: at.x + GRID_OFFSET, z: at.z + GRID_OFFSET }
  const grid = buildGrid(tiles, [], { ...start, y: 0, size: PIG_CORNER, rank, inVehicle: false }, players)
  return createPathObject(grid, start, () => [], clock)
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

/** The spec's stand-in for the battle's FLOOD (lib/game/pathfind.ts): the
 * walk's own length measured along whatever route the world hands out, from
 * the acting pig at the origin. So a world with a bending route costs the
 * bend, exactly as the real one does. */
const legsFrom = (
  at: { x: number; z: number },
  route: (to: { x: number; z: number }) => { x: number; z: number }[] | null
): AiWorld['reach'] =>
  () => ({
    walk: (to) => {
      const corners = route(to)
      // `route`'s own contract: EMPTY is "as close as the ground allows",
      // so a goal still far off is one the legs do not reach at all.
      if (corners === null) return Infinity
      if (corners.length === 0 && Math.hypot(to.x - at.x, to.z - at.z) > 128) return Infinity
      let length = 0
      let from = at
      for (const corner of corners) {
        length += Math.hypot(corner.x - from.x, corner.z - from.z)
        from = corner
      }
      return length + Math.hypot(to.x - from.x, to.z - from.z)
    },
    cells: 0
  })

const world = (over: {
  holding?: number | null
  carrying?: { skill: number; amount: number }[]
  heading?: number
  aim?: number
  foes?: Seen[]
  friends?: Seen[]
  previous?: 'done' | 'blocked' | null
  route?: AiWorld['route']
  thrown?: AiWorld['thrown']
  planted?: AiWorld['planted']
  crates?: AiWorld['crates']
  wet?: AiWorld['wet']
  swimming?: boolean
  swims?: boolean
  wits?: number
  roll?: AiWorld['roll']
  timeLeft?: number
  maxHealth?: number
  rank?: number
  players?: number
  mapId?: number
  inside?: AiWorld['acting']['inside']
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
}): AiWorld => {
  const at = over.at ?? { x: 0, z: 0 }
  // An open field unless a test says otherwise: the route is the goal.
  const legs = over.route ?? ((to: { x: number; z: number }) => [to])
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
    rank: 0,
    health: one.health,
    maxHealth: one.health,
    inside: null,
    hidden: false,
    poisoned: false,
    kills: 0,
    dealt: 0
  })
  return ({
  timeLeft: over.timeLeft ?? 45,
  turnSeconds: 45,
  wits: over.wits ?? 0,
  mapId: over.mapId ?? 0,
  // 0.5 is the NEUTRAL roll: a misjudgment factor of exactly 1, so every
  // spec below reads the price list's own arithmetic unless it rigs one.
  roll: over.roll ?? (() => 0.5),
  previous: over.previous ?? null,
  acting: {
    id: 0,
    x: at.x,
    y: 0,
    z: at.z,
    heading: over.heading ?? 0,
    aim: over.aim ?? 0,
    health: 50,
    // Room to heal: what a health crate is worth is what it PUTS BACK.
    maxHealth: over.maxHealth ?? 500,
    // A grunt's legs: its record grants 13 (lib/game/walkGrant.ts).
    walkSpeed: walkSpeed(GRUNT_WALK_GRANT),
    // A healthy grunt's stride, 64 × 13 / 16 (lib/game/computerWalk.ts).
    walkStep: 52,
    rank: over.rank ?? 0,
    inside: over.inside ?? null,
    holding: over.holding ?? null,
    carrying: over.carrying ?? [{ skill: SKILL.RIFLE, amount: UNLIMITED }],
    fallback: over.fallback ?? NO_FALLBACK
  },
  handovers: over.handovers ?? 0,
  foes,
  friends,
  field: [
    { ...listed({ id: 0, x: at.x, y: 0, z: at.z, health: 50 }, 0), rank: over.rank ?? 0, maxHealth: over.maxHealth ?? 500 },
    ...friends.map((one) => listed(one, 0)),
    ...foes.map((one) => listed(one, 1))
  ],
  route: legs,
  reach: legsFrom(at, legs),
  groundAt: () => 0,
  wet: over.wet ?? (() => false),
  swimming: over.swimming ?? false,
  swims: over.swims ?? false,
  players: over.players ?? 1,
  // One per decision, the way the exe builds one per think.
  pathObject: (() => {
    let paths: PathObject | null = null
    return () => {
      if (paths === null) paths = openField(over.rank ?? 0, over.players ?? 1, at, over.tiles, over.clock)
      return paths
    }
  })(),
  cells: () => over.cells ?? WALLED,
  // No box stands on the field: a gun line meets only the pigs (lib/game/gunLine.ts).
  solids: () => over.solids ?? [],
  thrown: over.thrown ?? null,
  planted: over.planted ?? null,
  crates: over.crates ?? [],
  pathField: { pigs: [], decoys: [], mines: [], loose: [] }
})
}

/**
 * The hands carrying out what the brain asks, until it asks for anything
 * else: a turn lands on its heading and a pitch on its angle, the way the
 * actuator would leave them. An aimed throw is turned and pitched by the
 * exe's aim error before it is fired (lib/game/aimError.ts).
 */
const handsTo = (brain: ReturnType<typeof createGruntBrain>, over: Parameters<typeof world>[0]): Order => {
  let heading = over.heading ?? 0
  let aim = over.aim ?? 0
  for (let step = 0; step < 5; step++) {
    const order = brain.decide(world({ ...over, heading, aim }))
    if (order.kind === 'turnTo') heading = order.heading
    else if (order.kind === 'aimTo') aim = order.angle
    // The walk to shoot, ended where it began (`afterWalk` below).
    else if (!walkedToShoot(brain)) return order
  }
  throw new Error('the hands never got past walking, turning and pitching')
}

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

/** 50 points of a 100-point ceiling: not under 30%, so a pig with no spot of
 * its own does not take the map script's chooser (0x4484BD..0x4484D8). */
const HALF_HEALTH = 100

/** Where a computer's walk ends and with what radius — or, for any other
 * order, its kind. */
const walkEnd = (order: Order): { end: { x: number; z: number }; radius: number } | Order['kind'] =>
  order.kind === 'walkPath' ? { end: order.points[order.points.length - 1], radius: order.radius } : order.kind

test('no gun is the stub game: SKIP TURN in hand, then the pass', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ carrying: [] }))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  expect(brain.decide(world({ carrying: [], holding: SKILL.SKIP_TURN }))).toEqual({ kind: 'fire' })
})

test('no foes left is a pass too', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(brain.decide(world({ foes: [] }))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
})

test('the gun comes out before anything but the walk', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(afterWalk(brain, world({}))).toEqual({ kind: 'hold', skill: SKILL.RIFLE })
})

test('of two guns the THINKING brain takes the harder-hitting one', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // Whichever the TABLE says hits harder — computed, not assumed. At the TOP
  // of the scale, because reading the two damages apart is thinking: the
  // bottom end tosses between them instead (WHIM_POINTS, the test below).
  const stronger =
    damageOf(SKILL.SNIPER_RIFLE) > damageOf(SKILL.RIFLE) ? SKILL.SNIPER_RIFLE : SKILL.RIFLE
  const order = afterWalk(
    brain,
    world({
      wits: 1,
      carrying: [
        { skill: SKILL.RIFLE, amount: UNLIMITED },
        { skill: SKILL.SNIPER_RIFLE, amount: 3 }
      ]
    })
  )
  expect(order).toEqual({ kind: 'hold', skill: stronger })
})

test('THE WHIM: at the bottom of the scale which weapon answers is a toss', { tag: '@nodata' }, () => {
  // Play, mission 2 (2026-08-26), watching a gunner knife point-blank every
  // turn: "тупой должен рандомно решать какое использовать оружие." Each
  // judgment spends two rolls — its misjudgment factor, then its whim — and
  // at wits 0 the whim IS the believed worth, so a generous roll on the
  // WEAKER gun brings it out over the harder-hitting one. Same stream, same
  // answer twice: a toss off the battle's seed, not a die.
  const kit = [
    { skill: SKILL.RIFLE, amount: UNLIMITED },
    { skill: SKILL.SNIPER_RIFLE, amount: 3 }
  ]
  const weaker =
    damageOf(SKILL.SNIPER_RIFLE) > damageOf(SKILL.RIFLE) ? SKILL.RIFLE : SKILL.SNIPER_RIFLE
  const rolls = (...values: number[]): (() => number) => {
    let i = 0
    return () => values[Math.min(i++, values.length - 1)]
  }
  // Rifle judged first (kit order): factor, whim; then the sniper's pair.
  const order = afterWalk(
    createGruntBrain(),
    world({ wits: 0, carrying: kit, roll: rolls(0.5, 0.99, 0.5, 0.01) })
  )
  expect(order).toEqual({ kind: 'hold', skill: weaker })
})

test('a dumb brain MISJUDGES the kit — once a turn, and held', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const kit = [
    { skill: SKILL.RIFLE, amount: UNLIMITED },
    { skill: SKILL.GRENADE, amount: 3 }
  ]
  // MID-SCALE, where the estimate still argues with the whim: the rifle's
  // factor is rolled HIGH (first roll) and the grenade's LOW (third), whims
  // neutral, so the grenade's exact 30 reads under the rifle's exact 20 and
  // the "wrong" gun comes out — an honest mistake (lib/game/grunt.ts,
  // MISJUDGE; play: "они всегда выбирали бить свиней гранатами"). At the
  // very bottom the whim owns the judgment instead (the toss test above).
  const rolls = [0.99, 0.5, 0.01, 0.5]
  let handed = 0
  const rigged = (): ReturnType<typeof world> =>
    world({ wits: 0.5, carrying: kit, roll: () => rolls[Math.min(handed++, rolls.length - 1)] })
  expect(afterWalk(brain, rigged())).toEqual({ kind: 'hold', skill: SKILL.RIFLE })
  // The judgment is rolled ONCE and held for the turn: the same decision
  // asked again spends no new rolls and picks no new gun — a re-rolled
  // judgment is the rifle-skip-rifle flip-flop by another door.
  const asked = handed
  expect(brain.decide(rigged())).toEqual({ kind: 'hold', skill: SKILL.RIFLE })
  expect(handed).toBe(asked)
  // At full wits the judgment IS the truth, whatever the roll says.
  expect(
    afterWalk(createGruntBrain(), world({ carrying: kit, wits: 1, roll: () => 0.99 }))
  ).toEqual({ kind: 'hold', skill: SKILL.GRENADE })
})

test('the crate comes FIRST when the clock affords both — the errand', { tag: '@nodata' }, () => {
  // Play's rule at the top of the wits scale: "если хватает времени взять
  // ящик и ударить после — ящик конечно же важнее всего для самого умного."
  const crates = [{ x: 300, z: 0, skill: null, amount: 25 }]
  const brain = createGruntBrain()
  // Rifle in hand, foe in reach, a health crate a stride away and the whole
  // clock: the walk goes THROUGH the crate before any shot, the crate's own
  // walk — exe: ai/executor-arms.md § The arms, 0x445434: radius 0x14 to the
  // crate's x, z (0x4453F8..0x445410), the open field's straight line.
  expect(brain.decide(world({ holding: SKILL.RIFLE, wits: 1, crates }))).toEqual({
    kind: 'walkPath',
    points: [
      { x: 0, z: 0 },
      { x: 300, z: 0 }
    ],
    radius: 0x14,
    step: 52
  })
  // Collected (gone from the world), the arm is there and thinks again
  // (0x44544B..0x445489): the fight.
  expect(afterWalk(brain, world({ holding: SKILL.RIFLE, wits: 1 })).kind).toBe('fire')
  // …and with ten seconds left there is no time for both: the shot comes
  // first and the crate is let go (ERRAND_SPARE). Ten, not five: at five the
  // turn is late and the plan is given up (`LATE_SECONDS`, below).
  expect(
    afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, wits: 1, crates, timeLeft: 10 })).kind
  ).toBe('fire')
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
    step: 52
  })
  // Walked, the shot is fired from wherever the walk ended — out of the
  // rifle's reach or not (0x447D48..0x447D81): no second walk this plan.
  expect(brain.decide(world({ ...scene, previous: 'done' })).kind).toBe('fire')
})

test('within 4096, the line walled off, the shot is fired from where the pig stands', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The shot's walk, the range test 0x447C02..0x447C0B —
  // once the line and the map's point have answered false, any shot that is
  // not lobbed at a target within 0x1000 chooses no point.
  const walled = { holding: SKILL.RIFLE, cells: OPEN_CELLS, tiles: LINE_WALLED, maxHealth: HALF_HEALTH }
  expect(createGruntBrain().decide(world({ ...walled, foes: [foe({ z: SHOT_RANGE - 1 })] })).kind).toBe('fire')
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
    expect(createGruntBrain().decide(world({ holding: SKILL.RIFLE, rank, foes: distant })).kind).toBe('fire')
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

test('from inside a building a shot never walks', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The shot's walk — `[pig+0x2EC]` not 4 (0x445B53).
  const order = createGruntBrain().decide(
    world({ holding: SKILL.RIFLE, inside: { id: 9, mount: 'building' }, foes: [foe({ z: 9000 })] })
  )
  expect(order.kind).toBe('fire')
})

test('LATE in the turn the plan is given up for nothing', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The turn, 0x44165C..0x441689 — 500 hundredths or less
  // left, 800 inside a vehicle or a building, and the plan is dropped for a
  // re-think on heals of its own side, which this brain does not price.
  expect(createGruntBrain().decide(world({ holding: SKILL.RIFLE, timeLeft: 5 }))).toEqual({ kind: 'watch' })
  expect(afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, timeLeft: 5.1 })).kind).toBe('fire')
  expect(
    createGruntBrain().decide(
      world({ holding: SKILL.RIFLE, timeLeft: 8, inside: { id: 9, mount: 'vehicle' } })
    )
  ).toEqual({ kind: 'watch' })
  // Once given up, the turn stays given up; a new turn forgets it.
  const brain = createGruntBrain()
  brain.decide(world({ holding: SKILL.RIFLE, timeLeft: 5 }))
  expect(brain.decide(world({ holding: SKILL.RIFLE, timeLeft: 30 }))).toEqual({ kind: 'watch' })
  brain.reset()
  expect(afterWalk(brain, world({ holding: SKILL.RIFLE })).kind).toBe('fire')
})

test('in range but facing away: turn onto the bearing first', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // The foe stands square to the RIGHT (+x): bearing π/2 off heading 0.
  const order = afterWalk(brain, world({ holding: SKILL.RIFLE, foes: [foe({ x: NEAR, z: 0 })] }))
  expect(order.kind).toBe('turnTo')
  if (order.kind !== 'turnTo') return
  expect(order.heading).toBeCloseTo(Math.PI / 2, 5)
})

test('in range, facing, flat ground: fire', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  expect(afterWalk(brain, world({ holding: SKILL.RIFLE }))).toEqual({ kind: 'fire' })
})

test('R2: a gun shot the aim’s test flight cannot make is given up for the next plan', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § For an unaimed weapon — a box standing on the
  // line at its 7th frame end (z 7 × 299 = 2093), in the shooter's 3 × 3
  // cells, stops the second flight short of √(d² − 256²) (0x41588F..
  // 0x4158C6); the kind-1 arm answers −2 (0x445C93..0x445C9A) and the turn
  // drops the plan for the next (ai/walk.md § The turn, 0x4416E4).
  const wall: Obstacle = {
    id: 1, x: 0, z: 2093, top: -200, bottom: 0, halfX: 100, halfZ: 50, turn: 0, sloped: false, surface: null
  }
  const blocked = world({ holding: SKILL.RIFLE, foes: [foe({ z: 3000 })], solids: [wall] })
  const brain = createGruntBrain()
  expect(afterWalk(brain, blocked)).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('gun-no-line')
  // With the rifle the only weapon and the foe the only target, nothing is
  // left to plan: the pig passes.
  expect(brain.decide(blocked)).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  // The same shot with nothing on the line is fired.
  const clear = world({ holding: SKILL.RIFLE, foes: [foe({ z: 3000 })] })
  expect(afterWalk(createGruntBrain(), clear)).toEqual({ kind: 'fire' })
})

test('of two foes the NEARER one is the target when the pay is even', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // 3500 out: the aim's test flight's frame ends 11 and 12 (3289, 3588)
  // fall 211 short of him and 88 past, both outside his box's 80 along the
  // line (unit/gunLine.spec.ts), so the shot is taken. At 0.4 of the range
  // one lands on the box's near side and the shot is declined.
  const near = foe({ x: 3500, z: 0 })
  const far = foe()
  // Same health, same worth — the grunt turns to the near one.
  const order = afterWalk(brain, world({ holding: SKILL.RIFLE, foes: [far, near] }))
  expect(order.kind).toBe('turnTo')
  if (order.kind !== 'turnTo') return
  expect(order.heading).toBeCloseTo(Math.PI / 2, 5)
})

test('WHOM IT GOES FOR is the exe pick, at every wits: a grunt takes the nearest, not the one a shot would finish', { tag: '@nodata' }, () => {
  // The price list no longer chooses the target (lib/game/targetPick.ts). A
  // GRUNT with an enemy inside 4144 takes the list's head, the nearest
  // measured flat (exe: ai/walk-choice.md, 0x449007 → 0x449480; the order
  // 0x44A500) — even with a dying foe straight ahead that one rifle shot
  // would finish. So it turns to the side to face the healthy one, sharp or
  // dull.
  const nearHealthy = foe({ x: RANGE * 0.3, z: 0, health: 120 })
  const aheadDying = foe({ health: Math.min(1, damageOf(SKILL.RIFLE)) })
  for (const wits of [0, 1]) {
    const order = afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, wits, foes: [nearHealthy, aheadDying] }))
    expect(order.kind).toBe('turnTo')
    if (order.kind !== 'turnTo') return
    expect(order.heading).toBeCloseTo(Math.PI / 2, 5)
  }
})

test('a foe two tiles off is shot from where the walk left the pig, smart or dumb', { tag: '@nodata' }, () => {
  // The price list's SHELTER mark (lib/game/evaluate.ts) still prices the
  // option, but a SHOT walks the exe's way now (lib/game/shotWalk.ts) and is
  // fired from wherever that walk ended (exe: ai/walk.md § The shot's walk,
  // 0x447D48..0x447D81): no walk to the mark.
  const near = foe({ z: 2 * 512 })
  expect(afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, foes: [near] })).kind).toBe('fire')
  expect(afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, wits: 1, foes: [near] })).kind).toBe('fire')
})

test('SHELTER is BOUNDED: a far foe is shot from the weapon\'s own mark', { tag: '@nodata' }, () => {
  // Unbounded, the rule would march a smart pig across the map — which is
  // what the approach tax exists to stop, so the two would be pulling
  // against each other (SHELTER_FROM).
  // Past the shelter bound but well inside the rifle's own reach: the
  // sharpest brain there is shoots from where it stands rather than walking
  // three tiles to hug him.
  // 3148 out: the aim's test flight's frame end 10 (2990) falls 158 short
  // of him, outside his box's 80 along the line (unit/gunLine.spec.ts). At
  // SHELTER_FROM + 1000 it falls 58 short, inside it, and the shot is
  // declined.
  const far = foe({ z: SHELTER_FROM + 1100 })
  expect(far.z).toBeLessThan(RANGE * CLOSE_TO)
  expect(afterWalk(createGruntBrain(), world({ holding: SKILL.RIFLE, wits: 1, foes: [far] })).kind).toBe('fire')
})

test('THE RIVER: the walk is costed by the ROUTE, not the crow line', { tag: '@nodata' }, () => {
  // Play, 2026-08-24: "нельзя подойти к берегу реки и кинуть гранату — он
  // это не принимает." A foe across water is a stone's throw by the crow
  // line and a long way round by the legs, and the price list was costing
  // the crow line — so a walk that wants three turns looked free.
  //
  // Two identical worlds, one with an open field between and one with a
  // river: the same foe, the same weapon, and the route is the only
  // difference. The far one has to be worth LESS.
  // Across the map and on it: the gun's test flight stops at the ±16384
  // cube (lib/game/gunLine.ts).
  const far = foe({ z: 12000 })
  const kit = [{ skill: SKILL.RIFLE, amount: UNLIMITED }]
  const open = createGruntBrain()
  open.decide(world({ holding: SKILL.RIFLE, foes: [far], carrying: kit, timeLeft: 20 }))
  const straight = open.explain!()!.candidates[0].score

  // …and the same field with the legs sent the long way round: the route
  // doubles back before it heads out, so the walk is far longer than the
  // line even though the target has not moved.
  const round = createGruntBrain()
  round.decide(
    world({
      holding: SKILL.RIFLE,
      foes: [far],
      carrying: kit,
      timeLeft: 20,
      route: (to) => [
        { x: -RANGE * 3, z: 0 },
        { x: -RANGE * 3, z: to.z },
        to
      ]
    })
  )
  const detour = round.explain!()!.candidates[0].score
  expect(detour).toBeLessThan(straight)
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
  expect(order).toEqual({ kind: 'fire' })
})

test('higher ground raises the barrel — once, then the shot goes', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // The foe's soles are 500 ABOVE (Y-DOWN: smaller y), 2400 out — where no
  // frame end of the aim's test flight lands on the near side of his box,
  // 80 along the line (unit/gunLine.spec.ts); at a quarter of the range one
  // does and the shot is declined.
  const uphill = world({ holding: SKILL.RIFLE, foes: [foe({ y: -500, z: 2400 })] })
  const order = afterWalk(brain, uphill)
  expect(order.kind).toBe('aimTo')
  if (order.kind !== 'aimTo') return
  expect(order.angle).toBeGreaterThan(PITCH_WITHIN)
  // Asked ONCE: whatever the clamp made of it, the next decision fires.
  expect(brain.decide(uphill)).toEqual({ kind: 'fire' })
})

test('a pitch already close enough is not chased', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const level = world({ holding: SKILL.RIFLE, aim: PITCH_WITHIN / 2 })
  expect(afterWalk(brain, level)).toEqual({ kind: 'fire' })
})

test('R1: a lob at close range walks a third of the way to the lob’s spot first', { tag: '@nodata' }, () => {
  // Issue #419, R1. A GRENADE (19) at a foe 2000 off, open ground all round
  // but the line of the last shot's goal, which the path search cannot reach
  // (`LINE_WALLED`): the line and the map's point answer false first
  // (#437; exe: ai/walk.md § The shot's walk, 0x447B7D, 0x447BD4).
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  const near = { carrying: kit, foes: [foe({ z: 2000 })], cells: OPEN_CELLS, tiles: LINE_WALLED, maxHealth: HALF_HEALTH }
  // exe: ai/walk-choice.md § The lobbed shot's spot — within 4096 a lobbed
  // skill takes 0x447FD0 (0x447C0D..0x447C22). A roll of 0 takes the first
  // open direction, (0, 1) (0x4C2F00, 0x449D6C..0x449D78): the spot is
  // (0, 2000 + 4096), and a path of one leg ends a third of the way,
  // 6096 − trunc(12192 × 0.33333334) = 2032 (0x448159..0x4481A6).
  const order = createGruntBrain().decide(world({ ...near, roll: () => 0 }))
  expect(order.kind).toBe('walkPath')
  if (order.kind !== 'walkPath') return
  expect(order.points[order.points.length - 1]).toEqual({ x: 0, z: 2032 })
  // exe: 0x447C17..0x447CFF — not lobbed, the same range chooses nothing: a
  // RIFLE (7) is held and fired from where the pig stands.
  const rifle = [{ skill: SKILL.RIFLE, amount: UNLIMITED }]
  expect(createGruntBrain().decide(world({ ...near, carrying: rifle }))).toEqual({ kind: 'hold', skill: SKILL.RIFLE })
  // exe: 0x448056 — no direction open (every tile a wall): nothing chosen, and
  // the grenade is taken up where the pig stands. The map's cells walled, the
  // line steps on past its first point to the clamp, (−6268, 11775), tile
  // (19, 54) (0x4486A3..0x4487B6), which the search grid walls here too.
  const clamped = (tx: number, tz: number): number => (tx >= 18 && tx <= 20 && tz >= 53 ? 0x80 : LINE_WALLED(tx, tz))
  expect(createGruntBrain().decide(world({ ...near, cells: WALLED, tiles: clamped, roll: () => 0.5 }))).toEqual({
    kind: 'hold',
    skill: SKILL.GRENADE
  })
})

test('a lob is fired WITH its solved charge, facing the target', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  const throwing = world({ carrying: kit, foes: [foe({ z: 800 })] })
  expect(afterWalk(brain, throwing)).toEqual({ kind: 'hold', skill: SKILL.GRENADE })
  const order = handsTo(brain, { carrying: kit, holding: SKILL.GRENADE, foes: [foe({ z: 800 })] })
  expect(order.kind).toBe('fire')
  if (order.kind !== 'fire') return
  // The charge is the lob's AIM: solved, not defaulted.
  expect(order.charge).toBeGreaterThan(0)
  expect(order.charge!).toBeLessThanOrEqual(1)
})

test('a grenade in flight is WATCHED; landed or on a foe, DETONATED', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  // Mid-flight, far from anybody: nothing to do this beat.
  expect(
    brain.decide(
      world({
        carrying: kit,
        holding: SKILL.GRENADE,
        thrown: { x: 0, z: 300, resting: false, rim: 600, speed: 2000, age: 0.5 }
      })
    )
  ).toEqual({ kind: 'watch' })
  // Rolled to a stop: the second press, wherever it lies.
  expect(
    brain.decide(
      world({
        carrying: kit,
        holding: SKILL.GRENADE,
        thrown: { x: 0, z: 700, resting: true, rim: 600, speed: 0, age: 2 }
      })
    )
  ).toEqual({ kind: 'fire' })
  // Still moving but INSIDE a foe's core: full damage, no reason to let it
  // roll away again.
  expect(
    brain.decide(
      world({
        carrying: kit,
        holding: SKILL.GRENADE,
        foes: [foe({ z: 800 })],
        thrown: { x: 0, z: 750, resting: false, rim: 600, speed: 2000, age: 1 }
      })
    )
  ).toEqual({ kind: 'fire' })
  // CREEPING far from anybody — under the brain's own SETTLED bar though
  // the draw flag never set: press, don't let the fuse beat you to it
  // (telemetry, GINGER 2026-08-24 — a missed throw rolled six seconds).
  expect(
    brain.decide(
      world({
        carrying: kit,
        holding: SKILL.GRENADE,
        thrown: { x: 0, z: 5000, resting: false, rim: 600, speed: 30, age: 3 }
      })
    )
  ).toEqual({ kind: 'fire' })
})

test('a PRICED throw is pressed on the PLAN, not the sensors', { tag: '@nodata' }, () => {
  // Play: "разбор до нажатия броска идёт — траектория уже должна быть у
  // мозга и он точно должен знать когда нажать." The same brain that fires
  // the throw carries its dry-run flight; the press is a clock.
  const brain = createGruntBrain()
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  // Held, then turned and pitched onto the aim and its error: the throw.
  const armed = handsTo(brain, { carrying: kit, holding: SKILL.GRENADE, foes: [foe({ z: 1500 })] })
  expect(armed.kind).toBe('fire')
  // Young and fast and far from the foe: the plan says not yet.
  const flying = (age: number): ReturnType<typeof world> =>
    world({
      carrying: kit,
      holding: SKILL.GRENADE,
      foes: [foe({ z: 1500 })],
      thrown: { x: 0, z: 4000, resting: false, rim: 600, speed: 2000, age }
    })
  expect(brain.decide(flying(0.5))).toEqual({ kind: 'watch' })
  // Past the planned landing (a ~1500-unit lob flies about 1.2 s): press,
  // still rolling or not.
  expect(brain.decide(flying(3))).toEqual({ kind: 'fire' })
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
      thrown: { x: 0, z: 800 - (BLAST_CORE + 300), resting: false, rim: BLAST_CORE + 400, speed: 2000, age: 1 }
    })
  expect(createGruntBrain().decide(rolling(0))).toEqual({ kind: 'fire' })
  expect(createGruntBrain().decide(rolling(1))).toEqual({ kind: 'watch' })
})

test('a SWIMMING pig has one thought — the nearest shore', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  // Dry land starts at z=400; everything the price list could want is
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

test('TNT at the feet of a foe: hold it, press, then RUN', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const kit = [{ skill: SKILL.TNT, amount: 1 }]
  // A foe inside the blast of where we stand: the price list says plant.
  expect(brain.decide(world({ carrying: kit, foes: [foe({ z: 300 })] }))).toEqual({
    kind: 'hold',
    skill: SKILL.TNT
  })
  expect(
    brain.decide(world({ carrying: kit, holding: SKILL.TNT, foes: [foe({ z: 300 })] }))
  ).toEqual({ kind: 'fire' })
  // Planted at our own feet, facing the foe (heading 0): the flee runs
  // BACKWARDS, out of the rim.
  const fleeing = brain.decide(
    world({ carrying: [], holding: SKILL.TNT, foes: [foe({ z: 300 })], planted: { x: 0, z: 0 } })
  )
  expect(fleeing.kind).toBe('walkTo')
  if (fleeing.kind !== 'walkTo') return
  expect(fleeing.z).toBeLessThan(-1000)
  // …and far enough out, it just watches the show.
  expect(
    brain.decide(world({ carrying: [], holding: SKILL.TNT, planted: { x: 0, z: 2000 } }))
  ).toEqual({ kind: 'watch' })
})

test('an unarmed pig with no foes walks onto the crate that arms it', { tag: '@nodata' }, () => {
  const brain = createGruntBrain()
  const crated = world({
    carrying: [],
    foes: [],
    crates: [{ x: 0, z: 2000, skill: SKILL.BAZOOKA, amount: 2 }]
  })
  // exe: ai/executor-arms.md, 0x445434 — the crate's walk, radius 0x14.
  expect(walkEnd(brain.decide(crated))).toEqual({ end: { x: 0, z: 2000 }, radius: 0x14 })
})

test('blocked in range: shoot from where it stands', { tag: '@nodata' }, () => {
  // ONE refusal drops the plan and tries again — a body steps aside where a
  // wall does not, and the second plan is made from where the pig now
  // stands. TWO is the world saying no: stop closing in and fire.
  const brain = createGruntBrain()
  const near = [foe()]
  brain.decide(world({ holding: SKILL.RIFLE, previous: 'blocked', foes: near }))
  // The second plan is a plan of its own, and a shot's plan walks once
  // (`[ai+0x47C]`, exe: ai/walk.md § The shot's walk): the walk to shoot,
  // then the shot from wherever it ended.
  brain.decide(world({ holding: SKILL.RIFLE, previous: 'blocked', foes: near }))
  expect(walkedToShoot(brain)).toBe(true)
  const order = brain.decide(world({ holding: SKILL.RIFLE, foes: near }))
  expect(order).toEqual({ kind: 'fire' })
})
test('THE GIVE-UP: a target the brain can make nothing of is given up for the next nearest', { tag: '@nodata' }, () => {
  // A grunt with only a blade, two foes: the nearer stands across water the
  // legs cannot cross, so no blow on it can be planned and the march finds no
  // stand. The give-up takes the next entry of the same list, nearest first
  // (exe: ai/inside.md § A failed plan, and the give-up, 0x449FC0 → 0x44A890),
  // and the plan is made on the second foe.
  const across = foe({ z: 2000 })
  const next = foe({ z: -3000 })
  const brain = createGruntBrain()
  brain.decide(
    world({
      carrying: [{ skill: SKILL.BAYONET, amount: UNLIMITED }],
      foes: [across, next],
      // At wits 0 the march is never rolled (lib/game/evaluate.ts,
      // `marchOption`), so nothing but a blow is planned on a foe.
      wits: 0,
      route: (to) => (to.z > 0 ? null : [to])
    })
  )
  expect(brain.explain?.()?.chose?.target.id).toBe(FOE_IDS + 1)
})

test('NOTHING IN REACH: the dumb pig goes for the crate, and the sharp one weighs it', { tag: '@nodata' }, () => {
  // Play's rule, 2026-08-25: "тупой должен — вижу стреляю; не вижу — вижу
  // ящик — беру ящик." The foe is 6000 off, so nothing can be struck from
  // where the pig stands: the dumb eye then pulls the wits-0 pig onto the
  // thing at its trotters and the walk goes THROUGH it. The wits-1 pig reads
  // five points of health at face, finds them under the errand's own bar,
  // and sets off at the foe instead.
  const scene = {
    foes: [foe({ z: 6000 })],
    crates: [{ x: 0, z: 200, skill: null, amount: 5 }]
  }
  const dumb = createGruntBrain()
  expect(walkEnd(dumb.decide(world({ ...scene, wits: 0 })))).toEqual({ end: { x: 0, z: 200 }, radius: 0x14 })
  expect(dumb.explain?.()?.plan?.errand).toBe(true)
  const sharp = createGruntBrain()
  const order = sharp.decide(world({ ...scene, wits: 1 }))
  expect(sharp.explain?.()?.plan?.errand).toBe(false)
  // …and the walk at the foe is the walk to shoot (lib/game/shotWalk.ts).
  expect(order.kind).toBe('walkPath')
  if (order.kind !== 'walkPath') return
  expect(order.points[order.points.length - 1].z).toBeGreaterThan(200)
})
test('A THREE-YEAR-OLD MIGHT TAKE THE CRATE OR MIGHT JUST SHOOT — the roll decides', { tag: '@nodata' }, () => {
  // Play's ruling, 2026-08-25, after two readings of "вижу стреляю" that
  // were both too literal, and then a third correction on top of those: "я б
  // сделал своего рода рандом — тупой может и ящик взять, может и тупо
  // стрельнуть", and "50 очков, но тупой это не различает."
  //
  // So at the bottom of the scale the worth is not read at all — a fifty
  // point health crate and a twenty point shot are the same thing to a
  // three-year-old — and what is left is how NEAR each is, which sets the
  // odds, and the turn's own misjudgment factor, which turns them into an
  // answer. The crate and the foe below are about equally near, so the same
  // world gives two different answers on two different rolls.
  //
  // It is chance off the BATTLE's one seeded stream, never a die: the same
  // rolls give the same battle on both machines, which is what lockstep
  // needs (docs/ai.md).
  const scene = {
    holding: SKILL.RIFLE,
    foes: [foe({ z: 1000 })],
    crates: [{ x: 0, z: 800, skill: null, amount: 50 }]
  }
  /** The battle's stream, handed out in order: the gun is judged first, the
   * crate second, and each judgment spends TWO rolls — its misjudgment
   * factor and then its whim (lib/game/grunt.ts, WHIM_POINTS). At wits 0 the
   * whim is the whole of the believed worth, so the second and fourth rolls
   * are the ones that decide. */
  const rolls = (...values: number[]): (() => number) => {
    let i = 0
    return () => values[Math.min(i++, values.length - 1)]
  }
  // The gun's whim high and the crate's low: it shoots the foe it already
  // faces — no detour, and the plan carries no errand.
  const shoots = createGruntBrain()
  expect(afterWalk(shoots, world({ ...scene, wits: 0, roll: rolls(0.5, 1, 0.5, 0) })).kind).toBe('fire')
  expect(shoots.explain?.()?.plan?.errand).toBe(false)
  // The other way about, and the SAME world sends it to the crate.
  const fetches = createGruntBrain()
  expect(walkEnd(fetches.decide(world({ ...scene, wits: 0, roll: rolls(0.5, 0, 0.5, 1) })))).toEqual({
    end: { x: 0, z: 800 },
    radius: 0x14
  })
  expect(fetches.explain?.()?.plan?.errand).toBe(true)
  // …and at the TOP of the scale there is no toss at all: the whim's share
  // closes to nothing and the spread with it, so both rolls answer the same.
  // "Умные всегда оценивают бенефиты."
  const sharpA = createGruntBrain()
  const sharpB = createGruntBrain()
  expect(afterWalk(sharpA, world({ ...scene, wits: 1, roll: rolls(0.5, 1, 0.5, 0) }))).toEqual(
    afterWalk(sharpB, world({ ...scene, wits: 1, roll: rolls(0.5, 0, 0.5, 1) }))
  )
})
test('A HEALTH CRATE IS WORTH WHAT IT PUTS BACK: a topped-up pig walks past one', { tag: '@nodata' }, () => {
  // Play watched DEN take a crate at hp50, then cross the whole island for a
  // second at hp100 and a third after that. The engine has no ceiling and
  // that stands (lib/game/health.ts); what was wrong is the BRAIN pricing a
  // crate at its face value to a pig with nothing to heal.
  const scene = {
    foes: [foe({ z: 6000 })],
    crates: [{ x: 0, z: 200, skill: null, amount: 50 }]
  }
  const hurt = createGruntBrain()
  hurt.decide(world({ ...scene, wits: 0, maxHealth: 500 }))
  expect(hurt.explain?.()?.plan?.errand).toBe(true)
  const topped = createGruntBrain()
  topped.decide(world({ ...scene, wits: 0, maxHealth: 50 }))
  expect(topped.explain?.()?.plan?.errand).toBe(false)
})

/** A BAYONET (3), the blade every grunt carries. */
const BLADE = [{ skill: SKILL.BAYONET, amount: UNLIMITED }]

/** The pig at the origin is in tile row 32 (0x4000 >> 9); walls across the
 * whole grid on rows 30 and 34 (bit 7 of the flag byte) shut it in a band
 * three tiles deep that nothing 2000 off reaches. */
const BANDED = (_tx: number, tz: number): number => (tz === 30 || tz === 34 ? 0x80 : 0)

test('R1: a blow at a target 300 or more off walks to it, radius 200', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x444EB7 — the flat squared distance
  // against 0x15F90, `jl` to the turn: at 300 exactly it walks, with radius
  // 0xC8 (0x444ED5) to the target's own x, z (0x444EBF..0x444EDD).
  const far = createGruntBrain().decide(
    world({ holding: SKILL.BAYONET, carrying: BLADE, foes: [foe({ z: 300 })] })
  )
  expect(walkEnd(far)).toEqual({ end: { x: 0, z: 300 }, radius: 0xc8 })
  // …a unit nearer it walks nothing: facing the target already, it is there
  // (0x448860 answers 0, 0x444EEB) and strikes (0x444FA5..0x444FB8).
  expect(
    createGruntBrain().decide(world({ holding: SKILL.BAYONET, carrying: BLADE, foes: [foe({ z: 299 })] }))
  ).toEqual({ kind: 'fire' })
})

test('R1: nearer than 300 the pig only turns to face the target, and facing is there', { tag: '@nodata' }, () => {
  // exe: 0x444EE6..0x444EF6 — 0x448860 turns the pig onto the target; its
  // answer 0, facing, becomes −1, there.
  const right = { holding: SKILL.BAYONET, carrying: BLADE, foes: [foe({ x: 200, z: 0 })] }
  const brain = createGruntBrain()
  const order = brain.decide(world(right))
  expect(order.kind).toBe('turnTo')
  if (order.kind !== 'turnTo') return
  expect(order.heading).toBeCloseTo(Math.PI / 2, 5)
  // Facing: the skill in hand, FIRE (0x444FA5..0x444FB8).
  expect(brain.decide(world({ ...right, heading: Math.PI / 2 }))).toEqual({ kind: 'fire' })
  // Not in hand: the skill is asked for first (0x444F82..0x444F96).
  expect(
    createGruntBrain().decide(world({ ...right, holding: null, heading: Math.PI / 2 }))
  ).toEqual({ kind: 'hold', skill: SKILL.BAYONET })
})

test('R1: past its walk the blow is struck without facing first', { tag: '@nodata' }, () => {
  const scene = { holding: SKILL.BAYONET, carrying: BLADE, foes: [foe({ z: 2000 })] }
  // Still 300 or more off once the walk has ended (five steps with no headway
  // end it where the pig stands, 0x444C51..0x444C8A): the walk answers "there"
  // at once (`[ai+0x43C]` below 0, ai/walk.md § The walk, step 1), so the arm
  // is there (0x444EF9) — no second walk, and no turn, though the pig faces
  // away.
  const short = createGruntBrain()
  expect(short.decide(world(scene)).kind).toBe('walkPath')
  const away = { ...scene, heading: Math.PI, previous: 'done' as const }
  expect(short.decide(world(away))).toEqual({ kind: 'fire' })
  expect(short.decide(world(away))).toEqual({ kind: 'fire' })
  // Arrived nearer: on the call the walk answered "there" the arm strikes as
  // it stands (0x444EF9 → 0x444FA5); on the next it is nearer than 300 and
  // faces first (0x444EE6).
  const arrived = createGruntBrain()
  arrived.decide(world(scene))
  const close = { ...away, at: { x: 0, z: 1900 } }
  expect(arrived.decide(world(close))).toEqual({ kind: 'fire' })
  expect(arrived.decide(world(close)).kind).toBe('turnTo')
})

test('R1: there, a target more than 300 apart in height is given up for the next plan', { tag: '@nodata' }, () => {
  // exe: 0x444F10..0x444F73 — |y − y| > 0x12C answers −2, and the turn drops
  // the plan for the next (ai/walk.md § The turn, 0x4416E4). The exe's heights
  // are twice ours (lib/game/terrain.ts, `fromExeY`): 301 of its units over.
  const high = { holding: SKILL.BAYONET, carrying: BLADE, foes: [foe({ z: 200, y: -fromExeY(301) })] }
  const brain = createGruntBrain()
  expect(brain.decide(world(high))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('blow-too-high')
  // The blow is never chosen again this turn: with nothing else to plan on,
  // the pig passes.
  expect(brain.decide(world(high))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
  // 300 exactly is not more than 300 (`jle`, 0x444F71): the blow is struck.
  expect(
    createGruntBrain().decide(world({ ...high, foes: [foe({ z: 200, y: -fromExeY(300) })] }))
  ).toEqual({ kind: 'fire' })
})

test('R1: a blow whose walk finds no path is given up for the next plan', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The walk, step 3 — no path, −2 (0x444A24..0x444A3A).
  // The target stands past a wall the search cannot get round.
  const off = { holding: SKILL.BAYONET, carrying: BLADE, tiles: BANDED, foes: [foe({ z: 2000 })] }
  const brain = createGruntBrain()
  expect(brain.decide(world(off))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('blow-no-path')
  expect(brain.decide(world(off)).kind).not.toBe('walkPath')
})

/** The pig at the origin is in tile row 32; a wall on row 34 from column 29
 * to 35 stands between it and a target 2000 off, which a search goes round. */
const WALLED_SHORT = (tx: number, tz: number): number => (tz === 34 && tx >= 29 && tx <= 35 ? 0x80 : 0)

/** A clock already at the budget when each search begins: every cell is
 * refused (`ai/path-search.md` § The budget, 0x4638C6..0x4638D3). */
const RUN_OUT: SearchClock = { begin: () => 0, tick: () => 8 }

test('R1: a walk whose search runs out of time does what it does with no path', { tag: '@nodata' }, () => {
  // The whole search goes round the wall: the blow walks.
  const scene = { holding: SKILL.BAYONET, carrying: BLADE, tiles: WALLED_SHORT, foes: [foe({ z: 2000 })] }
  expect(createGruntBrain().decide(world(scene)).kind).toBe('walkPath')
  // exe: ai/path-search.md § The budget — run out, every depth answers 0 at
  // its first cell and the search answers none; the walk then answers −2
  // (ai/walk.md § The walk, step 3, 0x444A24..0x444A3A) and the plan is
  // dropped for the next (0x4416E4), as with no path at all.
  const brain = createGruntBrain()
  expect(brain.decide(world({ ...scene, clock: RUN_OUT }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('blow-no-path')
  expect(brain.decide(world({ ...scene, clock: RUN_OUT })).kind).not.toBe('walkPath')
})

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
  expect(brain.decide(world({ ...scene, clock: RUN_OUT, previous: 'done' }))).toEqual({ kind: 'fire' })
})

test('R3: a crate walk that finds no path gives the crate up for the next plan', { tag: '@nodata' }, () => {
  // exe: 0x445434 — the crate's walk answers −2 with no path, and the turn
  // drops the plan for the next (0x4416E4): the crate is not tried again.
  const crated = {
    carrying: [],
    foes: [],
    tiles: BANDED,
    crates: [{ x: 0, z: 2000, skill: SKILL.BAZOOKA, amount: 2 }]
  }
  const brain = createGruntBrain()
  expect(brain.decide(world(crated))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('crate-no-path')
  expect(brain.decide(world(crated))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN })
})

test('R3: at the crate the pig takes a new target off the picker and thinks again with no crate', { tag: '@nodata' }, () => {
  // A GUNNER (1) in a game of one player with no enemy within 4144 takes the
  // healthiest (lib/game/targetPick.ts, stage 4: 0x4495A0): the one 6000 off.
  // Unarmed, it goes for the BAZOOKA crate first.
  const foes = [foe({ z: 6000, health: 120 }), foe({ z: -5000, health: 50 })]
  const bazooka = { x: 0, z: -4500, skill: SKILL.BAZOOKA, amount: 2 }
  const brain = createGruntBrain()
  expect(walkEnd(brain.decide(world({ rank: 1, carrying: [], foes, crates: [bazooka] })))).toEqual({
    end: { x: 0, z: -4500 },
    radius: 0x14
  })
  // There, the crate collected and a health crate at its trotters: exe:
  // ai/executor-arms.md, 0x44544B — the picker 0x448F70(pig, 0) from where it
  // now stands, an enemy within 4144, so the list's head: the one 5000 off,
  // nearest where the turn began. Then the think with the mask 0xFFBF
  // (0x445481): every kind but a crate, so no errand.
  const there = world({
    rank: 1,
    at: { x: 0, z: -4500 },
    carrying: [{ skill: SKILL.BAZOOKA, amount: 2 }],
    foes,
    crates: [{ x: 0, z: -4600, skill: null, amount: 50 }],
    previous: 'done'
  })
  brain.decide(there)
  expect(brain.explain?.()?.chose?.target.id).toBe(FOE_IDS + 1)
  expect(brain.explain?.()?.plan?.errand).toBe(false)
})

test('R3: with its side handed a crate this turn, a crate plan is there without walking', { tag: '@nodata' }, () => {
  // exe: 0x4453DD — `[ai+0x4E0]`, set when the computer's side is handed a
  // crate (0x4653F8, 0x4659F7), sends the arm straight to "there" (0x44543B).
  // A topped-up pig plans the shot at a far foe and walks past a health crate
  // it has no use for — and collects it on the way (gone from the field).
  const scene = { wits: 0, foes: [foe({ z: 6000 })] }
  const brain = createGruntBrain()
  brain.decide(world({ ...scene, maxHealth: 50, crates: [{ x: 0, z: 200, skill: null, amount: 5 }] }))
  expect(brain.explain?.()?.plan?.errand).toBe(false)
  // Its walk refused, a new plan: hurt now, the crate behind it is worth the
  // errand — and is there at once: no walk, a new target and a think with no
  // crate (0x44543B → 0x44544B..0x445489).
  const behind = { ...scene, crates: [{ x: 0, z: -200, skill: null, amount: 5 }] }
  expect(brain.decide(world({ ...behind, previous: 'blocked' }))).toEqual({ kind: 'watch' })
  expect(brain.explain?.()?.rung).toBe('crate-there')
  expect(brain.decide(world(behind)).kind).toBe('walkPath')
  expect(brain.explain?.()?.plan?.errand).toBe(false)
  // Without the crate handed, the same plan walks to it.
  const fresh = createGruntBrain()
  expect(walkEnd(fresh.decide(world({ ...behind, previous: 'blocked' })))).toEqual({
    end: { x: 0, z: -200 },
    radius: 0x14
  })
})

/** A grenade at a foe 1200 down +z, so the true bearing is zero and whatever
 * heading the grunt turns to IS the error it carries. A roll of 1 is every
 * `rand % e` at its top and every coin on the minus side
 * (lib/game/aimError.ts, `aimPushes`). */
const throwAt = (over: Parameters<typeof world>[0] = {}): AiWorld =>
  world({
    holding: SKILL.GRENADE,
    carrying: [{ skill: SKILL.GRENADE, amount: UNLIMITED }],
    foes: [foe({ z: 1200 })],
    roll: () => 1,
    ...over
  })

/** Aim units, 4096 a turn, as the engine's radians. */
const turned = (units: number): number => (units / AIM_UNITS) * 2 * Math.PI

/** The charge the price list solved the throw at, gauge units. */
const solvedCharge = (at: AiWorld): number => {
  const option = priceKit(at)
  if (option === null || option.charge === undefined) throw new Error('no throw was priced')
  return option.charge * GAUGE_FULL
}

/** The gauge a fire order holds to, gauge units. */
const firedCharge = (order: ReturnType<ReturnType<typeof createGruntBrain>['decide']>): number => {
  if (order.kind !== 'fire' || order.charge === undefined) throw new Error(`no charged fire: ${order.kind}`)
  return order.charge * GAUGE_FULL
}

test('R1: a GRUNT on ROAD throws with the exe’s error at divisor 8', { tag: '@nodata' }, () => {
  // exe: ai/aim-error.md § 0x446DF0 — a GRUNT (tier 0) at 1200 on ROAD
  // (map 0) has a divisor of 8; at the top of every draw the bearing is
  // pushed by −(8 + 3·7) = −29, the pitch by −(8 + 2·7) = −22, the charge by
  // −(7·64 + 8) = −456 (§ What that makes the error, last paragraph).
  const brain = createGruntBrain()
  expect(afterWalk(brain, throwAt())).toEqual({ kind: 'turnTo', heading: turned(-29) })
  // The 45° come-up the throw was solved at (AIM_LOB), pushed.
  const facing = { heading: turned(-29) }
  expect(brain.decide(throwAt(facing))).toEqual({ kind: 'aimTo', angle: AIM_LOB - 22 })
  const ready = throwAt({ ...facing, aim: AIM_LOB - 22 })
  const solved = solvedCharge(ready)
  expect(firedCharge(brain.decide(ready))).toBeCloseTo(Math.round(solved) - 456, 6)
})

test('R2: in a skirmish the same throw is at the floor, divisor 2', { tag: '@nodata' }, () => {
  // exe: 0x446E3C..0x446E47 — more than one side is tier 2 whatever the rank,
  // and PLAY1 is map 44, so 6 − 44/4 floors at 2: bearing −(2 + 3) = −5,
  // pitch −(2 + 2) = −4, charge −(64 + 2) = −66 (the note's table).
  const skirmish = { players: 2, mapId: mapId('PLAY1'), rank: 16 }
  const brain = createGruntBrain()
  // Turned away first: a push of 5 is inside the hands' own FACING, so a pig
  // already facing the foe would not turn for it.
  expect(afterWalk(brain, throwAt({ ...skirmish, heading: 1 }))).toEqual({
    kind: 'turnTo',
    heading: turned(-5)
  })
  const facing = { ...skirmish, heading: turned(-5) }
  expect(brain.decide(throwAt(facing))).toEqual({ kind: 'aimTo', angle: AIM_LOB - 4 })
  const ready = throwAt({ ...facing, aim: AIM_LOB - 4 })
  const solved = solvedCharge(ready)
  expect(firedCharge(brain.decide(ready))).toBeCloseTo(Math.round(solved) - 66, 6)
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
  expect(order).toEqual({ kind: 'fire' })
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
  expect(handsTo(brain, north).kind).toBe('fire')
  // …and next turn, a foe down +x: the walk follows the line up +z, turned
  // 256, (−3134, 7568) — not the bearing to the new foe.
  brain.reset()
  const order = brain.decide(world({ ...north, foes: [foe({ x: 9000, z: 0 })] }))
  expect(walkEnd(order)).toEqual({ end: { x: -3134, z: 7568 }, radius: 1 })
})

test('R1: at the crate, the target its picker took is the one the walk advances on', { tag: '@nodata' }, () => {
  // exe: ai/walk-state.md § `[pig+0x7C]` and `[pig+0x80]` — the crate's arm,
  // its walk ended, writes the new target into `[pig+0x80]` (0x445464) and
  // thinks again (0x445489): a re-think, so the count is 1. Beyond 4096 with
  // the line walled off, the first test then advances on that target
  // (0x447C3C → 0x447DC0) where an odd count would take the line again.
  const scene = {
    holding: SKILL.RIFLE,
    wits: 1,
    cells: OPEN_CELLS,
    tiles: LINE_WALLED,
    maxHealth: HALF_HEALTH,
    foes: [foe({ z: 9000 })]
  }
  const brain = createGruntBrain()
  const crates = [{ x: 300, z: 0, skill: null, amount: 25 }]
  expect(walkEnd(brain.decide(world({ ...scene, crates })))).toEqual({ end: { x: 300, z: 0 }, radius: 0x14 })
  // Collected: there, and the walk to shoot advances a third of the way.
  expect(walkEnd(brain.decide(world(scene)))).toEqual({ end: { x: 0, z: 3000 }, radius: 1 })
})
