// PHASE 002 (domain) — 50 JETPACK DOUSED: its pilot keeps the turn, and is the
// player's again the moment it lands in the water.
//
// Read whole in `weapons/jetpack-doused.md` § The turn comes back in the water
// (the disasm repo). What the douse does to the pack and the pilot's lift is
// unit/jetpack.spec.ts; this is the battle's half, the beat the pilot is in
// from the splash to the landing (lib/game/battle/wade.ts), driven in the
// battle's own order: the water, the landing's charge, then the beat. The rest
// of the battle is stubbed quiet. FIRE and the menu in the water are
// unit/keptTurn.spec.ts's.

import { expect, test } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Attack, AttackParts } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleCore } from '../src/lib/game/battle/core'
import { fling, flyOn } from '../src/lib/game/battle/flight'
import { listen } from '../src/lib/game/battle/listeners'
import { clockBeat } from '../src/lib/game/battle/turnEnd'
import { createState } from '../src/lib/game/battle/state'
import { WADE_QUIET, wadeBeat, walkingAway } from '../src/lib/game/battle/wade'
import { NO_BODY } from '../src/lib/game/body'
import { DeathKind } from '../src/lib/game/corpses'
import { createDrowning, soakDamage } from '../src/lib/game/drowning'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { chargeLanding } from '../src/lib/game/falling'
import { GRUNT, Game } from '../src/lib/game/game'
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
import { createOwnAim } from '../src/lib/game/ownAim'
import { WALK_AWAY_QUIET } from '../src/lib/game/walkAway'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { quietWalkHome, stepAshore } from './ashore'
import { canopyOver } from './canopyFixture'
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

/** A pig of `pigClass` (a commando unless asked) with 50 in hand, 90 over the
 * water at (-600, 0) — the pack's last seat and the douse's lift — and the
 * douse heard. */
const doused = (query: TerrainQuery, pigClass = COMMANDO): Scene => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['pilot'] }],
    spawns: [{ x: -600, z: 0, y: 0, body: NO_BODY, pigClass }]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  const pig = pigs[0]
  // The jetpack it rode: the douse writes nothing to the hand (0x437CCE..0x437E58).
  pig.holding = SKILL.JETPACK
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const state = createState(game, query, () => false)
  // Open water, never a swamp: nothing here poisons (lib/game/poison.ts).
  const drowning = createDrowning({ pigs: () => pigs, query, training: false, poison: { afflict: () => {} }, players: 1 }, bus.emit)
  let swallowed = 0
  const core = {
    game,
    query,
    bus,
    emit: bus.emit,
    everyone: () => pigs,
    state,
    drowning,
    scenery: { obstacles: NO_OBSTACLES, remaining: () => [], counting: () => false },
    anim: { setClip: () => {}, overlay: () => {}, animating: () => false, playOnce: () => {} },
    attack: {
      swallow: () => {
        swallowed++
      },
      settled: () => false,
      busy: () => false,
      hurt: () => {},
      release: () => {}
    },
    // The run-out's holster puts 50 away, which closes 34's view were it up
    // (lib/game/battle/turnEnd.ts); it is not.
    homingAim: { open: () => false, putAway: () => {} },
    swings: { running: () => false, hurt: () => {} },
    // The water's bite calls off a skill in its fuse: none is.
    heals: { hurt: () => {} },
    firstAid: { hurt: () => {} },
    shockwave: { hurt: () => {} },
    tumbles: { live: () => 0, has: () => false },
    walkHome: quietWalkHome({ everyone: () => pigs, query, drowning, emit: bus.emit }),
    // Nobody is MAD: no timer is up, nothing holds the wait (lib/game/madRun.ts).
    madRun: { holding: () => false },
    jetpack: { holds: () => false, live: () => false },
    guided: { live: () => false },
    homing: { live: () => false },
    airships: { holding: () => false },
    // No hull is on water: no TANK or CARRY lost a point this frame, nothing
    // holds the wait (lib/game/hullWater.ts).
    hullWater: { holding: () => false },
    buildings: { holding: () => false },
    // No crate a blast threw is loose or sinking (lib/game/wokenCrates.ts).
    wokenCrates: { awake: () => 0, sinking: () => false },
    // …and no breakable is loose (lib/game/wokenPieces.ts).
    pickupDamage: { counting: () => false },
    woken: { awake: () => 0, counting: () => false },
    indoors: { all: () => [], hanging: () => false, inside: () => null, holdsBody: () => false },
    ejects: { live: () => 0, climbingIn: () => false },
    holds: { passes: () => false },
    effects: { busy: () => false },
    shots: { busy: () => false },
    grenades: { laid: () => null, live: () => 0, thrown: () => 0, all: () => [] },
    mines: { live: () => 0, bedAll: () => {} },
    corpses: { playing: () => 0, playingOut: () => false, mark: () => {}, takeSpin: () => 0 },
    numbers: { live: () => 0 },
    airDrops: { falling: () => 0, live: () => [] },
    computer: () => false,
    training: false,
    // The real tally the battle's core carries (lib/game/battle/core.ts):
    // the listener credits every hurt and kill to it.
    scoreboard: createScoreboard(),
    ownAim: createOwnAim()
  } as unknown as BattleCore
  listen(core)
  // exe: weapons/jetpack-doused.md, 0x437D98, 0x437DDE — lifted 180 and put
  // into FLYING with no velocity (unit/jetpack.spec.ts proves the lift).
  pig.position = { x: pig.position.x, y: pig.position.y - THROW_LIFT, z: pig.position.z }
  fling(core, pig, { vx: 0, vy: 0, vz: 0 }, false, false, pig.position)
  bus.emit({ kind: 'pilotDoused', pig: pig.id })
  const step = (): boolean => {
    drowning.update(STEP_SECONDS, { acting: pig, walkAway: walkingAway(state), aloft: () => state.loco.airborne !== null, attacking: () => false, riding: () => false })
    stepAshore(core, STEP_SECONDS)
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

/** Steps until the pilot's flight is over; throws if it never is. */
const fall = (scene: Scene): number => {
  let steps = 0
  while (scene.core.state.loco.airborne !== null && steps < 600) {
    scene.step()
    steps++
  }
  if (scene.core.state.loco.airborne !== null) throw new Error('the pilot never came down')
  return steps
}

test('#519 R1 the turn is kept, and the controls are off while the pilot falls', { tag: '@nodata' }, () => {
  const { core, step, swallowed } = doused(shore())
  // exe: 0x437E58 — the douse calls no `Game::EndTurn`, and 50's press spent
  // nothing (`weapons/jetpack-let-go.md`, 0x49432E..0x494340: `[game+0x518]`
  // = 0; lib/game/spend.ts).
  expect(core.state.spent).toBe(false)
  expect(core.state.wade).not.toBeNull()
  // exe: 0x470101 — mode 13, the mode the doubled bite is taken off in.
  expect(walkingAway(core.state)).toBe(true)
  let k = 0
  while (core.state.loco.airborne !== null) {
    k++
    // exe: 0x495283 → 0x4947F0 → 0x49518A — the pad steers nothing.
    expect(step()).toBe(true)
    expect(swallowed()).toBe(k)
  }
  expect(k).toBeGreaterThan(1)
})

test('#519 R1 WHEN the doused pilot lands in the water THEN the turn comes back at once, standing in it', { tag: '@nodata' }, () => {
  const { core, pig, heard, step } = doused(shore())
  const from = { x: pig.position.x, z: pig.position.z, heading: pig.heading }
  fall({ core, pig, heard, step, swallowed: () => 0 })
  // exe: turns/kept-turn.md, weapons/jetpack-doused.md § The turn comes back
  // in the water, 0x4714B4..0x4714E0 — the settle's arm 1 on a water tile,
  // 50 in hand and `[game+0x518]` down, calls 0x494570, which takes 0x494729:
  // NORMAL MODE on the same pig, not mode 13…
  expect(core.state.wade).toBeNull()
  expect(core.state.walkAway).toBeNull()
  expect(walkingAway(core.state)).toBe(false)
  expect(core.state.spent).toBe(false)
  expect(core.game.currentPig).toBe(pig)
  // …the camera on it (0x494735..0x49475E)…
  expect(heard.at(-1)).toEqual({ kind: 'cameraReset' })
  // …standing in the water where it fell: nothing walked it (`Pig::MakeForShore`
  // runs for the acting pig only in mode 13, water/notes.md 0x470072).
  expect(inWater(core.query, pig.position.x, pig.position.z, pig.position.y)).toBe(true)
  expect(core.state.loco.swimming).toBe(true)
  expect([pig.position.x, pig.position.z, pig.heading]).toEqual([from.x, from.z, from.heading])
  // exe: turns/press-flag.md § The jetpack's pilot, 0x494781..0x4947DD — with
  // jetpacks left 50 stays in hand.
  expect(pig.holding).toBe(SKILL.JETPACK)
  // The beat is over: the next step is the battle's own.
  expect(step()).toBe(false)
})

test('#519 R1 handed back in the water, the pilot takes the water\'s bite twice', { tag: '@nodata' }, () => {
  // A GRUNT, with a jetpack out of a crate (docs/facts/weapons/reachable.md,
  // the maps' own crates and the generated level's): the commando and the heroes, the classes
  // whose kits carry 50, take no bite at all in a game of one player
  // (water/notes.md, 0x47008D..0x4700BC; lib/game/drowning.ts `SWIMMERS`).
  const { core, pig, heard, step } = doused(shore(), GRUNT)
  fall({ core, pig, heard, step, swallowed: () => 0 })
  expect(core.state.wade).toBeNull()
  const soaked = core.drowning.soaked(pig)
  const before = heard.length
  core.drowning.update(STEP_SECONDS, { acting: pig, walkAway: walkingAway(core.state), aloft: () => false, attacking: () => false, riding: () => false })
  const bites = heard.slice(before).filter((event) => event.kind === 'hurt')
  expect(bites).toHaveLength(1)
  // exe: water/notes.md, 0x470101..0x47011C — the bite again, the same
  // amount, for the ACTING pig when the mode is not 13.
  const bite = bites[0]
  if (bite.kind !== 'hurt') throw new Error('not a bite')
  expect(bite.amount).toBeCloseTo(soakDamage(soaked + STEP_SECONDS, true, STEP_SECONDS), 9)
  expect(bite.amount).toBeCloseTo(2 * soakDamage(soaked + STEP_SECONDS, false, STEP_SECONDS), 9)
})

test('#519 R1 the turn clock runs while the pilot falls', { tag: '@nodata' }, () => {
  const { core, step } = doused(shore())
  core.game.cutTurnStart()
  const left = core.game.timeLeft
  let steps = 0
  for (; core.state.wade !== null && steps < 600; steps++) step()
  expect(steps).toBeGreaterThan(1)
  // exe: turns/clock-hold.md — mode 13 holds the clock only while
  // `[game+0x4D8]` is up (0x48FECD..0x48FEE8), and `Pig::Shoot` let it go at
  // the launch for skill 50, whose record has no wait and no watch-the-hurt
  // (0x479F8C..0x479FAF; 0x4D82A0 +0x18 = 0, +0x1D = 0). So every step of the
  // fall comes off the turn.
  expect(core.game.timeLeft).toBeCloseTo(left - steps * STEP_SECONDS, 6)
})

test('#519 R1 if the clock ran out before the pilot came down, it swims ashore by itself and the turn passes once it is still', { tag: '@nodata' }, () => {
  const { core, pig, step } = doused(shore())
  core.game.cutTurnStart()
  // One step of the turn left: it runs out while the pilot is still falling.
  core.game.hurryTurn(STEP_SECONDS)
  const wade = core.state.wade
  step()
  // exe: turns/clock-hold.md, 0x4900FF..0x4901D8 — run out in mode 13, the
  // mode stays 13 with `[game+0x518]` up (0x49004E): the turn is now ending,
  // through the SAME walk.
  expect(core.game.timeLeft).toBeLessThanOrEqual(0)
  expect(core.state.wade).toBeNull()
  expect(core.state.walkAway).toBe(wade)
  expect(core.state.loco.airborne).not.toBeNull()
  const walk = core.state.walkAway
  if (walk === null) throw new Error('no walk')
  let dry = -1
  let done = false
  let k = 0
  let landed = false
  for (; k < 6000 && !done; k++) {
    core.drowning.update(STEP_SECONDS, { acting: pig, walkAway: walkingAway(core.state), aloft: () => core.state.loco.airborne !== null, attacking: () => false, riding: () => false })
    stepAshore(core, STEP_SECONDS)
    // exe: 0x47000D — the wait holds for every frame in the water, and of the walk.
    done = walk.update(STEP_SECONDS, core.state.loco.airborne !== null || core.walkHome.waiting() > 0)
    flyOn(core, STEP_SECONDS)
    if (!landed && core.state.loco.airborne === null) {
      landed = true
      // exe: weapons/jetpack-doused.md, 0x4714CC — with `[game+0x518]` up the
      // landing's arm is skipped: down in the water, still mode 13.
      expect(inWater(core.query, pig.position.x, pig.position.z, pig.position.y)).toBe(true)
      expect(core.state.walkAway).toBe(walk)
    }
    if (landed && dry < 0 && !inWater(core.query, pig.position.x, pig.position.z, pig.position.y)) dry = k
  }
  expect(done).toBe(true)
  // exe: water/notes.md, 0x470072 → 0x472DD0 — the acting pig makes for the
  // nearest shore by itself in mode 13: dry ground is east, over x = 0.
  expect(pig.position.x).toBeGreaterThanOrEqual(0)
  // exe: 0x4952BC — with `[game+0x518]` up the wait asks the end of a turn's
  // fifteen frames (WALK_AWAY_QUIET), not the wade's one; 0x494570 then takes
  // the `[game+0x518]` arm, 0x497760 (0x494676): the turn passes
  // (lib/game/battle/turnEnd.ts `walkAwayBeat` cashes it).
  const quiet = (k - 1 - dry) * STEP_SECONDS
  expect(quiet).toBeGreaterThanOrEqual(WALK_AWAY_QUIET - STEP_SECONDS)
  expect(quiet).toBeLessThanOrEqual(WALK_AWAY_QUIET + STEP_SECONDS)
})

test('#519 R1 …and with no dry tile in reach it drowns where it fell', { tag: '@nodata' }, () => {
  const { core, pig, heard, step } = doused(sea())
  core.game.cutTurnStart()
  core.game.hurryTurn(STEP_SECONDS)
  step()
  const walk = core.state.walkAway
  if (walk === null) throw new Error('no walk')
  for (let k = 0; k < 6000 && !isDead(pig); k++) {
    core.drowning.update(STEP_SECONDS, { acting: pig, walkAway: walkingAway(core.state), aloft: () => core.state.loco.airborne !== null, attacking: () => false, riding: () => false })
    stepAshore(core, STEP_SECONDS)
    walk.update(STEP_SECONDS, core.state.loco.airborne !== null || core.walkHome.waiting() > 0)
    flyOn(core, STEP_SECONDS)
  }
  // exe: water/notes.md, 0x4731F5 → 0x4680E0 — no ray found a tile: dead on
  // the spot. Its kind is the wrong tile's (damage/remains.md, 0x473170): x & 0x3F
  // of −600 and z & 0x3F of 0 are column 40, row 0, water like the rest of this
  // sea, so the wet death (0x47317E; lib/game/noShore.ts).
  expect(isDead(pig)).toBe(true)
  expect(heard).toContainEqual({ kind: 'killed', pig: pig.id, noShore: DeathKind.Water })
  expect(pig.position.x).toBe(-600)
  // #548 R3 — it was the acting pig: `Game::EndTurn` (0x4731FA..0x47320F), which the
  // battle answers the moment its acting pig is dead (turnEnd.ts, `clockBeat`).
  expect(clockBeat(core, STEP_SECONDS)).toBe(true)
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
  const drowning = createDrowning({ pigs: () => pigs, query, training: false, poison: { afflict: () => {} }, players: 1 }, bus.emit)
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
      crates: { touching: () => null, touched: () => {} },
      canopy: canopyOver(query)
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
    scenery: { obstacles: NO_OBSTACLES, remaining: () => [], counting: () => false },
    anim: { setClip: () => {}, overlay: () => {}, animating: () => false, playOnce: () => {} },
    attack,
    // What the clock's beat asks after the handback (lib/game/battle/waits.ts
    // `committed`): nothing of these runs here.
    heals: { running: () => false, hurt: () => {} },
    pockets: { running: () => false },
    hides: { running: () => false },
    sacrifice: { running: () => false },
    firstAid: { running: () => false, hurt: () => {} },
    shockwave: { running: () => false, hurt: () => {} },
    airStrike: { running: () => false },
    homingAim: { open: () => false },
    swings: { running: () => false, hurt: () => {} },
    tumbles: { live: () => 0, has: () => false },
    walkHome: quietWalkHome({ everyone: () => pigs, query, drowning, emit: bus.emit }),
    // Nobody is MAD: no timer is up, nothing holds the wait (lib/game/madRun.ts).
    madRun: { holding: () => false },
    jetpack,
    guided: { live: () => false },
    homing: { live: () => false },
    airships: { holding: () => false },
    // No hull is on water: no TANK or CARRY lost a point this frame, nothing
    // holds the wait (lib/game/hullWater.ts).
    hullWater: { holding: () => false },
    buildings: { holding: () => false },
    // No crate a blast threw is loose or sinking (lib/game/wokenCrates.ts).
    wokenCrates: { awake: () => 0, sinking: () => false },
    // …and no breakable is loose (lib/game/wokenPieces.ts).
    pickupDamage: { counting: () => false },
    woken: { awake: () => 0, counting: () => false },
    indoors: { all: () => [], hanging: () => false, inside: () => null, holdsBody: () => false },
    ejects: { live: () => 0, climbingIn: () => false },
    holds: { passes: () => false },
    effects: { busy: () => false },
    shots: { busy: () => false },
    grenades: { laid: () => null, live: () => 0, thrown: () => 0, all: () => [] },
    mines: { live: () => 0, bedAll: () => {} },
    corpses: { playing: () => 0, playingOut: () => false, mark: () => {}, takeSpin: () => 0 },
    numbers: { live: () => 0 },
    airDrops: { falling: () => 0, live: () => [] },
    computer: () => false,
    training: false,
    // The real tally the battle's core carries (lib/game/battle/core.ts):
    // the listener credits every hurt and kill to it.
    scoreboard: createScoreboard(),
    ownAim: createOwnAim()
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
    drowning.update(STEP_SECONDS, { acting: pig, walkAway: walkingAway(state), aloft: () => state.loco.airborne !== null, attacking: () => false, riding: () => false })
    stepAshore(battle, STEP_SECONDS)
    chargeLanding(pig, state.loco, false, bus.emit)
    // The wade, and once the pilot is handed back the battle's own clock.
    const had = wadeBeat(battle, STEP_SECONDS) || clockBeat(battle, STEP_SECONDS)
    jetpack.update(STEP_SECONDS)
    return had
  }
  return { core: battle, pig, heard, swallowed: () => 0, step, attack, jetpack }
}

test('#519 R1 the clock runs from the douse, while the doused pack still sinks', { tag: '@nodata' }, () => {
  const { core, attack, jetpack, step } = rodeIn()
  // exe: weapons/jetpack-doused.md, 0x437D34 — the pack out and sinking, and
  // the shot not over while the pilot falls (lib/game/battle/wade.ts `handBack`).
  // The douse's own step runs the first sink frame (0x4A8955, then 0x4A895A).
  expect(jetpack.state().pack?.sinking).toBe(SINK_FRAMES - 1)
  expect(attack.busy()).toBe(true)
  core.game.cutTurnStart()
  const left = core.game.timeLeft
  let steps = 0
  /** Steps the pig was free with the pack still sinking. */
  let freed = 0
  // The sink's frames in engine steps, and one more for the float sum's spill.
  for (; steps < stepsIn(SINK_FRAMES) + 1 && jetpack.state().pack !== null; steps++) {
    // The shot holds the pig while the pilot falls, and not a frame past the
    // handback, the pack still sinking (`weapons/jetpack-doused.md` § The
    // turn comes back in the water, 0x4714E0 → 0x494729).
    expect(attack.busy(), `step ${steps + 1}`).toBe(core.state.wade !== null)
    if (!attack.busy()) freed++
    step()
    // exe: turns/clock-hold.md, 0x48FECD..0x48FEE8 — mode 13 holds the clock
    // only while `[game+0x4D8]` is up, and 0x479FAF let it go at the launch
    // for skill 50 (0x4D82A0 +0x18 = 0, +0x1D = 0); normal mode after the
    // handback holds nothing either: every step of the sink comes off the
    // turn, however busy the shot still is.
    expect(core.game.timeLeft, `step ${steps + 1}`).toBeCloseTo(left - (steps + 1) * STEP_SECONDS, 6)
  }
  // The sink ran its frames, and the pilot came down in the water and was
  // handed back before it was over (0x4714B4..0x4714E0).
  expect(jetpack.state().pack).toBeNull()
  expect(steps).toBeGreaterThan(STEPS_PER_FRAME)
  expect(freed).toBeGreaterThan(0)
  expect(core.state.wade).toBeNull()
  expect(core.state.walkAway).toBeNull()
})
