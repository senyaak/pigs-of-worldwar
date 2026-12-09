// PHASE 002 (domain) — 50 JETPACK DOUSED: its pilot wades ashore and keeps the turn.
//
// Read whole in `weapons/jetpack-doused.md` (the disasm repo). What the douse
// does to the pack and the pilot's lift is unit/jetpack.spec.ts; this is the
// battle's half, the beat the pilot is in from the splash to the shore
// (lib/game/battle/wade.ts), driven in the battle's own order: the water, the
// landing's charge, then the beat. The rest of the battle is stubbed quiet.

import { expect, test } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Attack, AttackParts } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleCore } from '../src/lib/game/battle/core'
import { fling } from '../src/lib/game/battle/flight'
import { listen } from '../src/lib/game/battle/listeners'
import { createState } from '../src/lib/game/battle/state'
import { WADE_QUIET, wadeBeat, walkingAway } from '../src/lib/game/battle/wade'
import { NO_BODY } from '../src/lib/game/body'
import { createDrowning } from '../src/lib/game/drowning'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { chargeLanding } from '../src/lib/game/falling'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createScoreboard } from '../src/lib/game/scoreboard'
import { isDead } from '../src/lib/game/health'
import { THROW_LIFT, createJetpack } from '../src/lib/game/jetpack'
import type { Jetpack } from '../src/lib/game/jetpack'
import { SINK_FRAMES } from '../src/lib/game/waterSink'
import type { Bullets } from '../src/lib/game/bullets'
import type { Heals } from '../src/lib/game/healing'
import type { Lobs } from '../src/lib/game/lobs'
import type { Sights } from '../src/lib/game/sights'
import { SKILL } from '../src/lib/game/skills'
import type { Strikes } from '../src/lib/game/strikes'
import { inWater } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { SOAK_BEFORE_SHORE, WALK_AWAY_QUIET } from '../src/lib/game/walkAway'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'

/** Steps of the engine in one of the exe's frames: 2.4, a frame of 1/25 s cut into
 * the engine's 1/60 (lib/game/engine.ts). Not a whole number, so never rounded per frame. */
const STEPS_PER_FRAME = FRAME_SECONDS / STEP_SECONDS

/** The engine steps that make up this many of the exe's frames, to the nearest step. */
const stepsIn = (frames: number): number => Math.round(frames * STEPS_PER_FRAME)
/** The COMMANDO, whose kit carries the jetpack (lib/game/kits.ts). */
const COMMANDO = 4
/** Open water: type 4 under the water bit. */
const WATER = { type: TILE_WATER | 4 }

/** Flat ground at 0, water west of x = 0 and dry land east of it. */
const shore = (): TerrainQuery => terrain(() => 0, (x) => (x < 0 ? WATER : {}))
/** …and water as far as any ray looks. */
const sea = (): TerrainQuery => terrain(() => 0, () => WATER)

interface Scene {
  core: BattleCore
  pig: Pig
  heard: BattleEvent[]
  /** How often the beat swallowed the fire button. */
  swallowed: () => number
  /** One engine step in the battle's order; true while the beat had it. */
  step: () => boolean
}

/** A commando 90 over the water at (-600, 0) — the pack's last seat and the
 * douse's lift — and the douse heard. */
const doused = (query: TerrainQuery): Scene => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['pilot'] }],
    spawns: [{ x: -600, z: 0, y: 0, body: NO_BODY, pigClass: COMMANDO }]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  const pig = pigs[0]
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const state = createState(game, query, () => false)
  // Open water, never a swamp: nothing here poisons (lib/game/poison.ts).
  const drowning = createDrowning({ pigs: () => pigs, query, training: false, poison: { afflict: () => {} } }, bus.emit)
  let swallowed = 0
  const core = {
    game,
    query,
    bus,
    emit: bus.emit,
    everyone: () => pigs,
    state,
    drowning,
    scenery: { obstacles: NO_OBSTACLES },
    anim: { setClip: () => {}, overlay: () => {}, animating: () => false, playOnce: () => {} },
    attack: {
      swallow: () => {
        swallowed++
      },
      settled: () => false,
      busy: () => false,
      hurt: () => {}
    },
    swings: { running: () => false },
    tumbles: { barge: () => {}, live: () => 0, has: () => false },
    walkHome: { walking: () => false, waiting: () => 0, struck: () => {}, hurt: () => {} },
    // Nobody is MAD: no timer is up, nothing holds the wait (lib/game/madRun.ts).
    madRun: { holding: () => false },
    jetpack: { holds: () => false, live: () => false },
    guided: { live: () => false },
    homing: { live: () => false },
    airships: { holding: () => false },
    // No hull is on water: no TANK or CARRY lost a point this frame, nothing
    // holds the wait (lib/game/hullWater.ts).
    hullWater: { holding: () => false },
    ejects: { live: () => 0 },
    effects: { busy: () => false },
    shots: { busy: () => false },
    grenades: { live: () => 0, thrown: () => 0, all: () => [] },
    mines: { live: () => 0, bedAll: () => {} },
    corpses: { playing: () => 0 },
    numbers: { live: () => 0 },
    airDrops: { falling: () => 0 },
    training: false,
    // The real tally the battle's core carries (lib/game/battle/core.ts):
    // the listener credits every hurt and kill to it.
    scoreboard: createScoreboard()
  } as unknown as BattleCore
  listen(core)
  // exe: weapons/jetpack-doused.md, 0x437D98, 0x437DDE — lifted 180 and put
  // into FLYING with no velocity (unit/jetpack.spec.ts proves the lift).
  pig.position = { x: pig.position.x, y: pig.position.y - THROW_LIFT, z: pig.position.z }
  fling(core, pig, { vx: 0, vy: 0, vz: 0 }, false, false, pig.position)
  bus.emit({ kind: 'pilotDoused', pig: pig.id })
  const step = (): boolean => {
    drowning.update(STEP_SECONDS, { acting: pig, walkAway: walkingAway(state), aloft: state.loco.airborne !== null })
    chargeLanding(pig, state.loco, false, bus.emit)
    return wadeBeat(core, STEP_SECONDS)
  }
  return { core, pig, heard, swallowed: () => swallowed, step }
}

test('R1 the pilot falls from rest into the water, and the fall costs nothing', { tag: '@nodata' }, () => {
  const { core, pig, step } = doused(shore())
  const health = pig.health
  const from = { ...pig.position }
  let landed = false
  for (let k = 0; k < 600 && !landed; k++) {
    step()
    // exe: 0x470C70 writes no velocity: straight down, nothing along.
    expect([pig.position.x, pig.position.z]).toEqual([from.x, from.z])
    landed = core.state.loco.airborne === null
  }
  expect(landed).toBe(true)
  // exe: movement/landing.md, 0x470D8A..0x470FC7 — the water arm settles it
  // where it is, standing in the water…
  expect(inWater(core.query, pig.position.x, pig.position.z, pig.position.y)).toBe(true)
  expect(core.state.loco.swimming).toBe(true)
  // exe: movement/falling.md, 0x47724B — …and the fall-damage arm is skipped
  // on a water tile: no landing recorded, nothing charged.
  expect(core.state.loco.impact).toBeNull()
  expect(pig.health).toBe(health)
})

test('R2 the turn is kept, and the controls are off from the douse on', { tag: '@nodata' }, () => {
  const { core, step, swallowed } = doused(shore())
  // exe: 0x437E58 — the douse calls no `Game::EndTurn`, and 50's press spent
  // nothing (`weapons/jetpack-let-go.md`, 0x49432E..0x494340: `[game+0x518]`
  // = 0; lib/game/spend.ts).
  expect(core.state.spent).toBe(false)
  expect(core.state.wade).not.toBeNull()
  // exe: 0x470101 — mode 13, the mode the doubled bite is taken off in.
  expect(walkingAway(core.state)).toBe(true)
  for (let k = 1; k <= stepsIn(10); k++) {
    // exe: 0x495283 → 0x4947F0 → 0x49518A — the pad steers nothing.
    expect(step()).toBe(true)
    expect(swallowed()).toBe(k)
  }
})

test('R2 after five frames in the water it wades to the nearest shore by itself', { tag: '@nodata' }, () => {
  const { core, pig, heard, step } = doused(shore())
  const start = { x: pig.position.x, heading: pig.heading }
  let steps = 0
  let wading = true
  while (wading && steps < 3000) {
    wading = step()
    steps++
    // exe: water/notes.md, 0x47004A — more than five frames of `[pig+0x384]`
    // before 0x472DD0 is called (0x470072): until then it neither turns nor moves.
    if (inWater(core.query, pig.position.x, pig.position.z, pig.position.y) &&
        core.drowning.soaked(pig) <= SOAK_BEFORE_SHORE) {
      expect(pig.position.x).toBe(start.x)
      expect(pig.heading).toBe(start.heading)
    }
  }
  expect(wading).toBe(false)
  // Ashore: the nearest dry ground is east, over x = 0.
  expect(pig.position.x).toBeGreaterThanOrEqual(0)
  expect(inWater(core.query, pig.position.x, pig.position.z, pig.position.y)).toBe(false)
  // exe: 0x494729 — NORMAL MODE on the same pig, the camera on it: the turn
  // goes on.
  expect(core.state.wade).toBeNull()
  expect(core.state.spent).toBe(false)
  expect(isDead(pig)).toBe(false)
  expect(core.game.currentPig).toBe(pig)
  expect(core.state.loco.airborne).toBeNull()
  expect(core.state.loco.swimming).toBe(false)
  expect([core.state.loco.x, core.state.loco.z]).toEqual([pig.position.x, pig.position.z])
  expect(heard.at(-1)).toEqual({ kind: 'cameraReset' })
})

test('R2 ashore, the wait passes on ONE quiet frame', { tag: '@nodata' }, () => {
  const { core, pig, step } = doused(shore())
  /** The step the pilot came out of the water in, and the one the wade ended in. */
  let dry = -1
  let steps = 0
  for (; steps < 3000 && core.state.wade !== null; steps++) {
    step()
    const wet = inWater(core.query, pig.position.x, pig.position.z, pig.position.y)
    if (dry < 0 && core.drowning.soaked(pig) > 0 && !wet) dry = steps
  }
  expect(dry).toBeGreaterThan(0)
  expect(core.state.wade).toBeNull()
  // exe: turns/aftermath.md, 0x4952BC — `[game+0x518]` is 0 for skill 50
  // (0x4D82A0, +0x1D = 0), so ONE quiet frame, not the end of a turn's fifteen.
  expect(WADE_QUIET).toBe(FRAME_SECONDS)
  // exe: turns/aftermath.md, 0x4952BC — the end of a turn's is fifteen.
  expect(WALK_AWAY_QUIET).toBe(15 * FRAME_SECONDS)
  // One exe frame of engine steps after the step it came out in: the first
  // step past 2.4 of them (the last may spill a step over on the float sum).
  const quiet = steps - 1 - dry
  expect(quiet).toBeGreaterThanOrEqual(Math.ceil(STEPS_PER_FRAME))
  expect(quiet).toBeLessThanOrEqual(Math.ceil(STEPS_PER_FRAME) + 1)
})

test('R2 with no dry tile in reach the pilot drowns, and the beat lets go', { tag: '@nodata' }, () => {
  const { core, pig, heard, step } = doused(sea())
  let steps = 0
  while (step() && steps < 3000) steps++
  // exe: water/notes.md, 0x4731F5 → 0x4680E0 — no ray found a tile: dead on
  // the spot, which hands the turn on (0x4731FA → 0x494430; the clock's beat
  // sees the acting pig dead, lib/game/battle/turnEnd.ts).
  expect(isDead(pig)).toBe(true)
  expect(heard).toContainEqual({ kind: 'killed', pig: pig.id, drowned: true })
  expect(core.state.wade).toBeNull()
  // The swim that never began: it drowned where it fell.
  expect(pig.position.x).toBe(-600)
})

test('R2 the turn clock runs while the pilot wades', { tag: '@nodata' }, () => {
  const { core, step } = doused(shore())
  core.game.cutTurnStart()
  const left = core.game.timeLeft
  let steps = 0
  for (; steps < stepsIn(20) && core.state.wade !== null; steps++) step()
  expect(core.state.wade).not.toBeNull()
  // exe: turns/clock-hold.md — mode 13 holds the clock only while
  // `[game+0x4D8]` is up (0x48FECD..0x48FEE8), and `Pig::Shoot` let it go at
  // the launch for skill 50, whose record has no wait and no watch-the-hurt
  // (0x479F8C..0x479FAF; 0x4D82A0 +0x18 = 0, +0x1D = 0). So every step of the
  // wade comes off the turn.
  expect(core.game.timeLeft).toBeCloseTo(left - steps * STEP_SECONDS, 6)
})

test('R2 if the clock runs out in the wade, the swim goes on and the turn passes once it is still', { tag: '@nodata' }, () => {
  const { core, pig, step } = doused(shore())
  core.game.cutTurnStart()
  // Half a second of the turn left, well short of the shore.
  core.game.hurryTurn(0.5)
  const wade = core.state.wade
  let steps = 0
  while (core.state.wade !== null && steps < 3000) {
    step()
    steps++
  }
  // exe: turns/clock-hold.md, 0x4900FF..0x4901D8 — run out in mode 13, the
  // mode stays 13 with `[game+0x518]` up (0x49004E): the turn is now ending…
  expect(core.game.timeLeft).toBeLessThanOrEqual(0)
  expect(core.state.wade).toBeNull()
  expect(core.state.walkAway).not.toBeNull()
  // …through the SAME swim, not a new one: still in the water and making for
  // the shore it was making for.
  expect(core.state.walkAway).toBe(wade)
  expect(inWater(core.query, pig.position.x, pig.position.z, pig.position.y)).toBe(true)
  const walk = core.state.walkAway
  if (walk === null) throw new Error('no walk')
  let dry = -1
  let done = false
  let k = 0
  for (; k < 6000 && !done; k++) {
    core.drowning.update(STEP_SECONDS, { acting: pig, walkAway: walkingAway(core.state), aloft: false })
    done = walk.update(STEP_SECONDS, false)
    if (dry < 0 && !inWater(core.query, pig.position.x, pig.position.z, pig.position.y)) dry = k
  }
  expect(done).toBe(true)
  expect(pig.position.x).toBeGreaterThanOrEqual(0)
  // exe: 0x4952BC — with `[game+0x518]` up the wait asks the end of a turn's
  // fifteen frames (WALK_AWAY_QUIET), not the wade's one; 0x494570 then takes
  // the `[game+0x518]` arm, 0x497760 (0x494676): the turn passes
  // (lib/game/battle/turnEnd.ts `walkAwayBeat` cashes it).
  const quiet = (k - 1 - dry) * STEP_SECONDS
  expect(quiet).toBeGreaterThanOrEqual(WALK_AWAY_QUIET - STEP_SECONDS)
  expect(quiet).toBeLessThanOrEqual(WALK_AWAY_QUIET + STEP_SECONDS)
})

// ---- the clock from the douse on, with the battle's own shot and pack ----

/** Flat ground at 0 whose far half, z past 6000, is water: the take-off is on
 * dry land and the ride comes down plunging into the water (the lake of
 * unit/jetpack.spec.ts). */
const lake = (): TerrainQuery => terrain(() => 0, (_x, z) => (z > 6000 ? WATER : {}))

/** A commando that FIRES the jetpack through the battle's real attack and
 * rides the real pack into the lake, the douse heard by the battle. The rest
 * of the battle is stubbed quiet, as in `doused`. */
const rodeIn = (): Scene & { attack: Attack; jetpack: Jetpack } => {
  const query = lake()
  const game = new Game({
    players: [{ name: 'A', pigNames: ['pilot'] }],
    spawns: [{ x: 0, z: 0, y: 0, heading: 0, body: NO_BODY, pigClass: COMMANDO }]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  const pig = pigs[0]
  pig.holding = SKILL.JETPACK
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const state = createState(game, query, () => false)
  const drowning = createDrowning({ pigs: () => pigs, query, training: false, poison: { afflict: () => {} } }, bus.emit)
  let core: BattleCore | null = null
  const jetpack = createJetpack(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query,
      mines: { tread: () => false },
      // The battle's own flight from rest (lib/game/engine.ts wires it so).
      knock: (one) => {
        if (core !== null) fling(core, one, { vx: 0, vy: 0, vz: 0 }, false, false, one.position)
      },
      obstacles: NO_OBSTACLES,
      crates: { touching: () => null, touched: () => {} }
    },
    bus.emit
  )
  const parts: AttackParts = {
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: { parked: () => false, thrown: () => 0, live: () => 0 } as unknown as Lobs,
    swings: { begin: () => false } as unknown as Strikes,
    heals: { begin: () => false } as unknown as Heals,
    pockets: { begin: () => false },
    hides: { begin: () => false },
    sacrifice: { begin: () => false },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack,
    guided: { launch: () => false, detonate: () => false, live: () => false },
    mines: { lay: () => false },
    sights: { refuse: () => {}, angle: () => 512 } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  }
  const attack = createAttack(parts)
  core = {
    game,
    query,
    bus,
    emit: bus.emit,
    everyone: () => pigs,
    state,
    drowning,
    scenery: { obstacles: NO_OBSTACLES },
    anim: { setClip: () => {}, overlay: () => {}, animating: () => false, playOnce: () => {} },
    attack,
    swings: { running: () => false },
    tumbles: { barge: () => {}, live: () => 0, has: () => false },
    walkHome: { walking: () => false, waiting: () => 0, struck: () => {}, hurt: () => {} },
    // Nobody is MAD: no timer is up, nothing holds the wait (lib/game/madRun.ts).
    madRun: { holding: () => false },
    jetpack,
    guided: { live: () => false },
    homing: { live: () => false },
    airships: { holding: () => false },
    // No hull is on water: no TANK or CARRY lost a point this frame, nothing
    // holds the wait (lib/game/hullWater.ts).
    hullWater: { holding: () => false },
    ejects: { live: () => 0 },
    effects: { busy: () => false },
    shots: { busy: () => false },
    grenades: { live: () => 0, thrown: () => 0, all: () => [] },
    mines: { live: () => 0, bedAll: () => {} },
    corpses: { playing: () => 0 },
    numbers: { live: () => 0 },
    airDrops: { falling: () => 0 },
    training: false,
    // The real tally the battle's core carries (lib/game/battle/core.ts):
    // the listener credits every hurt and kill to it.
    scoreboard: createScoreboard()
  } as unknown as BattleCore
  const battle = core
  listen(battle)
  // The press, and the fuse to the take-off (unit/jetpack.spec.ts proves it).
  attack.press()
  expect(attack.begin(pig, SKILL.JETPACK)).toBe('used')
  for (let k = 0; k < stepsIn(40) && !jetpack.live(); k++) attack.update(STEP_SECONDS, pig, SKILL.JETPACK)
  expect(jetpack.live()).toBe(true)
  // The ride, until the water puts the pack out.
  for (let k = 0; k < stepsIn(4000) && battle.state.wade === null; k++) jetpack.update(STEP_SECONDS)
  expect(battle.state.wade).not.toBeNull()
  // In the engine's order: the battle's frame, then the jetpack's
  // (lib/game/engine.ts).
  const step = (): boolean => {
    drowning.update(STEP_SECONDS, { acting: pig, walkAway: walkingAway(state), aloft: state.loco.airborne !== null })
    chargeLanding(pig, state.loco, false, bus.emit)
    const had = wadeBeat(battle, STEP_SECONDS)
    jetpack.update(STEP_SECONDS)
    return had
  }
  return { core: battle, pig, heard, swallowed: () => 0, step, attack, jetpack }
}

test('R2 the clock runs from the douse, while the doused pack still sinks', { tag: '@nodata' }, () => {
  const { core, attack, jetpack, step } = rodeIn()
  // exe: weapons/jetpack-doused.md, 0x437D34 — the pack out and sinking, and
  // the shot is not over until it has sunk (lib/game/attack.ts `settled`).
  expect(jetpack.state().pack?.sinking).toBe(SINK_FRAMES)
  expect(attack.busy()).toBe(true)
  core.game.cutTurnStart()
  const left = core.game.timeLeft
  let steps = 0
  // The sink's frames in engine steps, and one more for the float sum's spill.
  for (; steps < stepsIn(SINK_FRAMES) + 1 && jetpack.state().pack !== null; steps++) {
    // The battle's own hold is up all the while: the pack has not sunk yet.
    expect(attack.busy(), `step ${steps + 1}`).toBe(true)
    step()
    // exe: turns/clock-hold.md, 0x48FECD..0x48FEE8 — mode 13 holds the clock
    // only while `[game+0x4D8]` is up, and 0x479FAF let it go at the launch
    // for skill 50 (0x4D82A0 +0x18 = 0, +0x1D = 0): every step of the sink
    // comes off the turn, however busy the shot still is.
    expect(core.game.timeLeft, `step ${steps + 1}`).toBeCloseTo(left - (steps + 1) * STEP_SECONDS, 6)
  }
  // The sink ran its frames inside the wade, and then the shot settled.
  expect(jetpack.state().pack).toBeNull()
  expect(steps).toBeGreaterThan(STEPS_PER_FRAME)
  expect(core.state.wade).not.toBeNull()
})
