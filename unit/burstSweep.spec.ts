// PHASE 002 (domain) — #766: WHERE A BURST'S LATER ROUNDS GO. 8 RIFLE BURST
// kicks its sights up after each round; 9, 10, 14 and the pillbox's 45 and 46
// swing the pig, or the pillbox, left over the wind-up and sweep it back while
// they fire (lib/game/projectile.ts `Cadence`, lib/game/battle/burst.ts).
//
// `[exe]`: `weapons/fire/burst.md` in the disasm repo, the routine 0x479BD0 —
// the kick 0x479CBD, the turns 0x479CF5 and 0x479D03, the set-up 0x479BF6,
// 0x479C09 and 0x479C26. A round leaves BEFORE its own frame's turn
// (0x479CDE, then 0x479CF5).
//
// Whole headless battles: a press of FIRE, and every round read off the engine
// as it leaves.

import { expect, test } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { Bone } from '../src/lib/formats/hir'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { MotorAxis } from '../src/lib/game/gunMotor'
import { hurtPig } from '../src/lib/game/health'
import { ANIM, createLocomotion } from '../src/lib/game/locomotion'
import { terrain, terrainBlocks } from './fixture'

const RIFLE_BURST = 8
const MACHINE_GUN = 9
const HEAVY_M_GUN = 10
const FLAME_THROWER = 14
const PILLBOX_M_GUN = 45
const PILLBOX_FLAME = 46

const BONES = 15
const CLIP_FRAMES = 20
/** Clip 4, the turn on the spot, as the library has it. */
const TURN_FRAMES = 13
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, (_, clip) => {
  const frameCount = clip === ANIM.TURN ? TURN_FRAMES : CLIP_FRAMES
  return { frameCount, rotations: new Float32Array(frameCount * BONES * 3) }
})
/** The same clips with a hip that turns: each its own way, and on through its frames,
 * so a hand hung off the hip is somewhere else in another clip or on another frame. */
const SWAYING: ClipFrames[] = CLIPS.map((clip, index) => {
  const rotations = new Float32Array(clip.rotations.length)
  for (let frame = 0; frame < clip.frameCount; frame++) rotations[frame * BONES * 3 + 1] = index * 0.05 + frame * 0.02
  return { ...clip, rotations }
})
/** The hands are held over the ground, so the rounds are born clear of it. */
const SKELETON: Bone[] = Array.from({ length: BONES }, (_, bone) => (bone === 0 ? { parentIndex: -1, x: 0, y: 0, z: 0 } : { parentIndex: 0, x: 0, y: -400, z: 0 }))

const PILLBOX = 1
const pillbox = {
  id: PILLBOX,
  name: 'PILLBOX',
  type: 0,
  x: 0,
  y: 176,
  z: 0,
  yaw: 0,
  shape: SHAPE_BOX,
  flags: 0,
  box: { x: 640, y: 352, z: 640 },
  contents: null,
  fields: new Int16Array(31)
} as unknown as MapObject

/** An angle in the exe's 4096ths of a turn, -2048..2048. */
const units = (radians: number): number => {
  const turned = (radians * 4096) / (2 * Math.PI)
  return turned - 4096 * Math.round(turned / 4096)
}

interface Scene {
  engine: Engine
  game: Game
  pig: Pig
  other: Pig
  heard: BattleEvent[]
  /** Say a blast went off somewhere, which opens the beat after a blow. */
  blast: () => void
  /** Hurt a pig through the one damage path, onto the battle's bus. */
  hurt: (pig: Pig, amount: number) => void
  step: () => void
}

/** The acting pig facing +z with `skill` out and its turn begun, on its feet or
 * in the pillbox, and the other side's at `other`; water in the tiles `wet` names. */
const scene = (skill: number, inPillbox = false, other = { x: 9000, z: 9000 }, wet: (x: number) => boolean = () => false, clips = CLIPS): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: -3000, heading: 0 },
      { ...other, heading: 0 }
    ],
    turnSeconds: 60
  })
  game.cutTurnStart()
  const [pig] = game.players[0].pigs
  const tile = (x: number): { type?: number } => (wet(x) ? { type: TILE_WATER | 4 } : {})
  const query = terrain(() => 0, tile)
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(() => 0, tile),
      terrainArt: [],
      objects: inPillbox ? [pillbox] : [],
      clips,
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query
  })
  const step = (): void => {
    engine.update(STEP_SECONDS)
  }
  step()
  if (inPillbox) {
    const [carrier] = engine.indoors.all()
    engine.indoors.seat(pig, carrier, createLocomotion(query, pig.position.x, pig.position.z, pig.heading))
  }
  pig.holding = skill
  step()
  for (let k = 0; engine.battle.view().readying > 0; k++) {
    if (k > 600) throw new Error('the weapon never came out')
    step()
  }
  return { engine, game, pig, other: game.players[1].pigs[0], heard, blast: () => { bus.emit({ kind: 'blasted', at: { x: 9000, y: 0, z: 9000 }, effect: 0, radius: 0, force: 0, quiet: true }) }, hurt: (one, amount) => hurtPig(one, amount, false, bus.emit), step }
}

/** Which way a round left: how far LEFT of where the pig faced at the press, and
 * how far up, in 4096ths. */
interface Round {
  left: number
  up: number
}

interface Told {
  rounds: Round[]
  /** Where the pig, or the pillbox, faced at the press. */
  from: number
  /** How far left of it the pig stands when the last round is down. */
  ends: number
  /** …and the sights over where they stood. */
  sights: number
}

/** The way the shooter faces: the pillbox's barrel, or the pig. */
const facing = ({ engine, pig }: Scene): number => {
  const housing = engine.indoors.inside(pig)
  // The box's yaw is a quarter turn off the walking heading (lib/game/drive.ts).
  return housing === null ? pig.heading : housing.box.turn + Math.PI / 2
}

/** One press of FIRE, stepped until the last round is down; `each` runs after
 * every step of it, with the exe frames since the rifle's fuse ran out. */
const press = (at: Scene, each: (frame: number) => void = () => {}): Told => {
  const { engine, step } = at
  const from = facing(at)
  const sights = engine.battle.view().aimAngle
  const rounds: Round[] = []
  let named = -1
  const look = (): void => {
    for (const shot of engine.shots.live()) {
      if (shot.id <= named) continue
      named = shot.id
      // Game space counts y down, so up is a smaller y.
      rounds.push({ left: -units(Math.atan2(shot.line.x, shot.line.z) - from), up: units(Math.asin(-shot.line.y)) })
    }
  }
  engine.battle.setFiring(true, true)
  step()
  engine.battle.setFiring(false, false)
  for (let k = 0; !engine.shots.busy(); k++) {
    if (k > 120) throw new Error('the press fired nothing')
    look()
    step()
  }
  // The fuse ran out in the step before, which stepped the burst once.
  for (let k = 1; engine.shots.busy(); k++) {
    if (k > 3000) throw new Error('the rounds never came down')
    look()
    each((k * STEP_SECONDS) / FRAME_SECONDS)
    step()
  }
  return { rounds, from, ends: -units(facing(at) - from), sights: engine.battle.view().aimAngle - sights }
}

/** `count` numbers from `first`, `by` apart. */
const run = (first: number, by: number, count: number): number[] => Array.from({ length: count }, (_, k) => first + by * k)

const expectNear = (got: number[], exe: number[]): void => {
  expect(got).toHaveLength(exe.length)
  for (const [k, value] of got.entries()) expect(value, `round ${k + 1}`).toBeCloseTo(exe[k], 3)
}

/** exe: weapons/fire/burst.md, 0x479CF5, 0x479D03 — twenty frames of 9 to the
 * left before the first round (180), then 9 a frame to the right: four frames
 * between two rounds of 9, 10 and 45, 36 a round, to −180. */
const M_GUN_SWEEP = run(180, -36, 11)
/** …and five frames between two of 14 and 46, 45 a round, to frame 60's −180;
 * that frame still turns right (−189), and each after it left (0x479C35..0x479C50):
 * −189 + 4 × 9 = −153 on frame 65, to 162 on frame 100. */
const FLAME_SWEEP = [...run(180, -45, 9), ...run(-153, 45, 8)]

test('R1: 8 RIFLE BURST kicks its sights 16 up after each round and leaves them 48 up', { tag: '@nodata' }, () => {
  const { rounds, ends, sights } = press(scene(RIFLE_BURST))
  // exe: weapons/fire/burst.md, 0x479CBD — ChangeAimAngle(16) after each of the
  // three rounds, so they leave at the press's pitch, +16 and +32…
  expectNear(rounds.map((one) => one.up), [0, 16, 32])
  // …and the sights stand 48 over it.
  expect(sights).toBeCloseTo(48, 6)
  // exe: 0x479CC2 → 0x479E41 — 8's arm goes past both turns: the heading stands.
  expectNear(rounds.map((one) => one.left), [0, 0, 0])
  expect(ends).toBeCloseTo(0, 6)
})

test('R1: the kick stops at the sights\' own stop', { tag: '@nodata' }, () => {
  const at = scene(RIFLE_BURST)
  at.engine.battle.setAim(1)
  for (let k = 0; k < 600; k++) at.step()
  at.engine.battle.setAim(0)
  // exe: 0x46A82F..0x46A846 — ±0x3FF.
  expect(at.engine.battle.view().aimAngle).toBe(1023)
  const { rounds, sights } = press(at)
  expectNear(rounds.map((one) => one.up), [1023, 1023, 1023])
  expect(sights).toBe(0)
})

for (const [name, skill] of [
  ['9 MACHINE GUN', MACHINE_GUN],
  ['10 HEAVY M-GUN', HEAVY_M_GUN]
] as const) {
  test(`R2: ${name} swings its pig 180 left, then sweeps right through its eleven rounds`, { tag: '@nodata' }, () => {
    const at = scene(skill)
    const { rounds, ends, sights } = press(at)
    expectNear(rounds.map((one) => one.left), M_GUN_SWEEP)
    // exe: weapons/fire/burst.md — frame 60 turns too, after its round: 20 frames
    // left and 41 right is −189.
    expect(ends).toBeCloseTo(-189, 3)
    // exe: 0x479CC7..0x479D05 — no kick on this arm.
    expectNear(rounds.map((one) => one.up), Array<number>(11).fill(0))
    expect(sights).toBe(0)
  })
}

test('R2: left is the screen\'s left, the way the left key turns the pig', { tag: '@nodata' }, () => {
  const key = scene(MACHINE_GUN)
  key.engine.battle.setIntent(0, -1, true)
  for (let k = 0; k < 6; k++) key.step()
  // The left key: a smaller heading (lib/game/locomotion.ts, 0x492C46).
  expect(units(key.pig.heading)).toBeLessThan(-10)
  const at = scene(MACHINE_GUN)
  let first: number | null = null
  press(at, () => {
    const [shot] = at.engine.shots.live()
    if (first === null && shot !== undefined) first = shot.vx
  })
  // The pig faces +z, and the scene is the game's space turned half over about x
  // (docs/facts/space-and-scale.md), so −x is on its left.
  expect(first).toBeLessThan(0)
})

test('R3: 14 FLAME THROWER sweeps right to frame 60 and back left through its last eight rounds', { tag: '@nodata' }, () => {
  const { rounds, ends } = press(scene(FLAME_THROWER))
  expectNear(rounds.map((one) => one.left), FLAME_SWEEP)
  // exe: weapons/fire/burst.md — 20 left, 41 right, 40 left: 180 − 369 + 360.
  expect(ends).toBeCloseTo(171, 3)
})

for (const [name, skill, sweep, ends] of [
  // exe: 0x479C15 and 0x479C50 ask four times as much, 36 a frame, and the
  // building turns a quarter of it (0x4402DD..0x4402E5): the same 9.
  ['45 HEAVY M-GUN', PILLBOX_M_GUN, M_GUN_SWEEP, -189],
  ['46 FLAME THROWER', PILLBOX_FLAME, FLAME_SWEEP, 171]
] as const) {
  test(`R4: ${name} turns the pillbox through the same angles, its gunner with it`, { tag: '@nodata' }, () => {
    const at = scene(skill, true)
    const told = press(at)
    expectNear(told.rounds.map((one) => one.left), [...sweep])
    expect(told.ends).toBeCloseTo(ends, 3)
    expect(-units(at.pig.heading - told.from)).toBeCloseTo(ends, 3)
    // exe: 0x4402EB..0x4402F2 — the turn raises the motor's key like a hand's.
    expect(at.heard.some((one) => one.kind === 'gunMotor' && one.axis === MotorAxis.Turn && one.playing)).toBe(true)
  })
}

test('R4: the pillbox bats away the pig its burst swings into, which does not stop it', { tag: '@nodata' }, () => {
  // Clear of the box, 320 either way from its middle, and in the way of its right
  // front corner as it comes round to the left in the wind-up.
  const at = scene(PILLBOX_M_GUN, true, { x: 200, z: 410 })
  const { ends } = press(at)
  // exe: objects/buildings.md, 0x4403F0..0x440531 — twenty points and the throw.
  expect(at.heard.filter((one) => one.kind === 'batted' && one.pig === at.other.id).length).toBeGreaterThan(0)
  // A pig does not stop the turn (0x44053F is for the rest).
  expect(ends).toBeCloseTo(-189, 3)
})

for (const [skill, inPillbox, sweep, ups] of [
  [RIFLE_BURST, false, [0, 0, 0], [0, 16, 32]],
  [MACHINE_GUN, false, M_GUN_SWEEP, Array<number>(11).fill(0)],
  [PILLBOX_M_GUN, true, M_GUN_SWEEP, Array<number>(11).fill(0)]
] as const) {
  test(`R5: held keys and a pushed stick turn and aim nothing during a burst of ${skill}`, { tag: '@nodata' }, () => {
    const at = scene(skill, inPillbox)
    const { battle } = at.engine
    const held = (): void => {
      battle.setIntent(1, 1, true)
      battle.setAim(1)
      battle.setSighting(true)
    }
    const { rounds } = press(at, held)
    // exe: weapons/fire/burst.md § Nobody steers it — the game is in mode 11 until
    // the burst's end, whose arm reads no walk, turn or aim key (0x491838..0x491878).
    expectNear(rounds.map((one) => one.left), [...sweep])
    expectNear(rounds.map((one) => one.up), [...ups])
  })
}

test('a hit on the shooter on frame 30 leaves it facing where the sweep had it', { tag: '@nodata' }, () => {
  const at = scene(MACHINE_GUN)
  let cut = false
  let faced: number | null = null
  const { rounds, from, ends } = press(at, (frame) => {
    if (cut || frame < 30) return
    cut = true
    at.hurt(at.pig, 1)
    faced = -units(facing(at) - from0)
  })
  // exe: 0x467BD6 — the hit clears the burst's flag, and with it the turns: rounds
  // 20, 24 and 28 are away, and nothing puts the heading back.
  expect(rounds).toHaveLength(3)
  // 180 left by frame 20 and ten frames of 9 back, to within a step of the clock.
  expect(faced).toBeGreaterThan(80)
  expect(faced).toBeLessThan(100)
  expect(ends).toBe(faced)
  expect(from).toBe(from0)
})
/** Where every scene's pig faces at first. */
const from0 = 0

test('a pig thrown off its feet mid-burst fires on, neither turned nor kicked', { tag: '@nodata' }, () => {
  for (const skill of [MACHINE_GUN, RIFLE_BURST]) {
    const at = scene(skill)
    let thrown = false
    const { rounds } = press(at, (frame) => {
      if (thrown || frame < 6) return
      thrown = true
      // Off its feet with no damage, so the burst is not cut.
      at.engine.battle.fling(at.pig, { vx: 0, vy: -2500, vz: 0 })
    })
    // exe: 0x46AF3E, 0x467A28 — `Pig::Turn` and `MayAct` refuse a flying pig, and
    // the rounds leave all the same (weapons/fire/burst.md).
    if (skill === MACHINE_GUN) {
      expect(rounds.length).toBe(11)
      expect(rounds[0].left).toBeGreaterThan(40)
      expect(rounds[0].left).toBeLessThan(63)
      expect(rounds[1].left).toBe(rounds[0].left)
    } else expectNear(rounds.map((one) => one.up), [0, 16, 16])
  }
})

/** Throw the pig off its feet, unhurt, once `press` has come to `from`. */
const thrownAt = (at: Scene, from: number): ((frame: number) => void) => {
  let thrown = false
  return (frame) => {
    if (thrown || frame < from) return
    thrown = true
    at.engine.battle.fling(at.pig, { vx: 0, vy: -1200, vz: 0 })
  }
}

for (const [name, skill, from] of [
  ['9 MACHINE GUN', MACHINE_GUN, 6],
  ['14 FLAME THROWER', FLAME_THROWER, 6],
  ['14 FLAME THROWER, down again on its way back left,', FLAME_THROWER, 50]
] as const) {
  test(`${name} thrown mid-burst wears clip 4 from the first turned frame after its landing`, { tag: '@nodata' }, () => {
    const at = scene(skill)
    const toss = thrownAt(at, from)
    let faced = at.pig.heading
    let [aloft, turnedAfter] = [false, 0]
    const { index: before } = at.engine.anim.wornBy(at.pig)
    expect(before).not.toBe(ANIM.TURN)
    press(at, (frame) => {
      const { index } = at.engine.anim.wornBy(at.pig)
      if (index === ANIM.EJECTED || index === ANIM.BOUNCE) aloft = true
      const turned = at.pig.heading !== faced
      faced = at.pig.heading
      // exe: weapons/fire/burst.md § Thrown and down again mid-burst — the landing is
      // state 0 (0x471544), where `Pig::Turn` raises its bit again (0x46AF7F) and the
      // arm asks only whether the clip is 4 (0x46C3B9), not whether the pig gets up.
      if (turned) expect(index, `frame ${frame}`).toBe(ANIM.TURN)
      if (turned && aloft) turnedAfter++
      toss(frame)
    })
    expect(aloft).toBe(true)
    expect(turnedAfter).toBeGreaterThan(20)
  })
}

for (const from of [34, 38, 42]) {
  test(`9 MACHINE GUN thrown at frame ${from}, down again before its last round, never gets up`, { tag: '@nodata' }, () => {
    const at = scene(MACHINE_GUN)
    const toss = thrownAt(at, from)
    const worn: (number | null)[] = []
    const look = (): void => void worn.push(at.engine.anim.wornBy(at.pig).index)
    press(at, (frame) => {
      look()
      toss(frame)
    })
    // Three seconds past the last round: the get-up is 20 frames long here.
    for (let k = 0; k < 3 / STEP_SECONDS; k++) {
      look()
      at.step()
    }
    const down = worn.lastIndexOf(ANIM.EJECTED)
    expect(down).toBeGreaterThan(0)
    // Down with turns still to come, so clip 4 came on…
    expect(worn.slice(down)).toContain(ANIM.TURN)
    // exe: weapons/fire/burst.md § Thrown and down again mid-burst — …in the get-up's
    // place (0x46C3B9..0x46C3E7), and after the burst nothing puts that on again: the
    // clip 4 plays on, or an idle clip follows (0x46EBB9..0x46EBC7, 0x46E842).
    expect(worn).not.toContain(ANIM.LAND)
  })
}

test('…in the beat after a blow too, its feet moving', { tag: '@nodata' }, () => {
  const at = scene(FLAME_THROWER)
  const toss = thrownAt(at, 6)
  let faced = at.pig.heading
  let [inBeat, blown] = [0, false]
  const shuffled: { frame: number; revision: number; elapsed: number }[] = []
  press(at, (frame) => {
    const turned = at.pig.heading !== faced
    faced = at.pig.heading
    const { index, revision, elapsed } = at.engine.anim.wornBy(at.pig)
    if (turned) expect(index, `frame ${frame}`).toBe(ANIM.TURN)
    const { loco, aftermath } = at.engine.battle.view()
    // The heading the acting pig is drawn at (three/battle/drawn.ts) and its walk goes by.
    if (turned) expect(loco.heading, `frame ${frame}`).toBe(at.pig.heading)
    if (turned && frame > 25 && aftermath) {
      inBeat++
      // Its get-up is given up for good: nothing puts that on, or waits for it.
      expect([loco.getUp, loco.commit], `frame ${frame}`).toEqual([0, false])
      shuffled.push({ frame, revision, elapsed })
    }
    toss(frame)
    if (!blown && frame > 8) {
      blown = true
      at.blast()
    }
  })
  expect(inBeat).toBeGreaterThan(20)
  // The one clip all the while, never put on anew…
  expect(new Set(shuffled.map((one) => one.revision)).size).toBe(1)
  // exe: 0x46C3F1..0x46C406 — …and its cursor goes by 9/32 of a clip frame a frame,
  // forwards to frame 60.
  const right = shuffled.filter((one) => one.frame < 60)
  const [first, last] = [right[0], right[right.length - 1]]
  expect(last.frame - first.frame).toBeGreaterThan(20)
  expect((last.elapsed - first.elapsed) / FRAME_SECONDS).toBeCloseTo(((last.frame - first.frame) * 9) / 32, 0)
})

test('thrown into the water mid-burst, it is turned on and keeps the swim', { tag: '@nodata' }, () => {
  // Dry where it stands, wet from the next tile on along +x; the other pig is on dry
  // ground, for one in the water with no shore in reach dies of it (lib/game/noShore.ts).
  const at = scene(FLAME_THROWER, false, { x: -3000, z: 9000 }, (x) => x > 0)
  let thrown = false
  let faced = at.pig.heading
  let swept = 0
  press(at, (frame) => {
    const turned = at.pig.heading !== faced
    faced = at.pig.heading
    if (turned && at.engine.battle.view().loco.swimming) {
      swept++
      // exe: weapons/fire/burst.md § What the pig wears, 0x46C39B..0x46C3B7 — a wet
      // point with the feet down puts no clip 4 on.
      expect(at.engine.anim.wornBy(at.pig).index, `frame ${frame}`).not.toBe(ANIM.TURN)
    }
    if (thrown || frame < 6) return
    thrown = true
    at.engine.battle.fling(at.pig, { vx: 1500, vy: -1200, vz: 0 })
  })
  // Not for long: the water's own hurt cuts the burst like any other (0x467BD6).
  expect(swept).toBeGreaterThan(0)
})

test('the turn goes on after a burst its shooter landed in: it ends, and the pig walks in its next', { tag: '@nodata' }, () => {
  const at = scene(MACHINE_GUN)
  press(at, thrownAt(at, 6))
  const until = (what: string, done: () => boolean): void => {
    for (let k = 0; !done(); k++) {
      if (k > 12000) throw new Error(`${what} never came`)
      at.step()
    }
  }
  until('the other pig\'s turn', () => at.game.currentPig === at.other)
  until('its own next turn', () => at.game.currentPig === at.pig)
  at.game.cutTurnStart()
  const { z } = at.pig.position
  at.engine.battle.setIntent(1, 0, true)
  for (let k = 0; k < 30; k++) at.step()
  expect(at.engine.anim.wornBy(at.pig).index).toBe(ANIM.RUN)
  expect(Math.hypot(at.pig.position.z - z, at.pig.position.x)).toBeGreaterThan(100)
})

test('8 RIFLE BURST turns nobody, so its thrown shooter keeps the get-up', { tag: '@nodata' }, () => {
  const at = scene(RIFLE_BURST)
  const worn = new Set<number | null>()
  let thrown = false
  press(at, (frame) => {
    if (!thrown && frame >= 1) {
      thrown = true
      at.engine.battle.fling(at.pig, { vx: 0, vy: -500, vz: 0 })
    }
    worn.add(at.engine.anim.wornBy(at.pig).index)
  })
  // exe: 8's arm calls no `Pig::Turn` (0x479CC2), so nothing puts clip 4 on over
  // the settle's clip 10 (0x4714E7..0x47150C).
  expect(worn).toContain(ANIM.LAND)
  expect(worn).not.toContain(ANIM.TURN)
})

test('the sweeping pig wears clip 4, backwards to the left and forwards to the right', { tag: '@nodata' }, () => {
  const at = scene(FLAME_THROWER)
  const seen: { frame: number; clip: number | null; elapsed: number }[] = []
  press(at, (frame) => {
    const { index, elapsed, revision } = at.engine.anim.wornBy(at.pig)
    // What the drawn face goes by (three/faces.ts).
    expect(at.engine.snapshot().pigs.find((one) => one.id === at.pig.id)?.clipRevision).toBe(revision)
    if (frame < 101) seen.push({ frame, clip: index, elapsed })
  })
  // exe: weapons/fire/burst.md § What the pig wears, 0x46C36F..0x46C3E7 — the turn's
  // bit puts clip 4 on, from its last frame for a turn to the left.
  const turning = seen.filter((one) => one.frame > 2)
  for (const one of turning) expect(one.clip, `frame ${one.frame}`).toBe(ANIM.TURN)
  // The cursor counts under nought from the clip's start, which is its last frame.
  expect(turning[0].elapsed).toBeLessThan(0)
  // exe: 0x46C3F1..0x46C406 — the cursor goes by the clip's step × request / 32: 9/32
  // of a clip frame a frame, back for the left.
  const at1 = (frame: number): number => {
    const one = turning.find((step) => step.frame >= frame)
    if (one === undefined) throw new Error(`no step at frame ${frame}`)
    return one.elapsed / FRAME_SECONDS
  }
  expect(at1(15) - at1(5)).toBeCloseTo((-10 * 9) / 32, 0)
  expect(at1(55) - at1(25)).toBeCloseTo((30 * 9) / 32, 0)
  expect(at1(95) - at1(65)).toBeCloseTo((-30 * 9) / 32, 0)
})

for (const [name, skill, falls] of [
  ['9 MACHINE GUN', MACHINE_GUN, [[4, 1], [40, 1], [41, 2]]],
  ['10 HEAVY M-GUN', HEAVY_M_GUN, [[4, 1], [40, 1], [41, 2]]],
  ['14 FLAME THROWER', FLAME_THROWER, [[4, 1], [40, 1], [41, 2], [86, 1]]]
] as const) {
  test(`${name}'s sweep is heard: its footfalls go by the backward rule to the end`, { tag: '@nodata' }, () => {
    const at = scene(skill)
    const heard: (readonly [number, number])[] = []
    let read = at.heard.length
    press(at, (frame) => {
      // The hooves are read ahead of the rounds, so off the step before. The exe's
      // updates are counted from the one that puts the clip on, a frame after the
      // fuse ran out: the turn's bit waits for the next update.
      const update = Math.floor(frame - STEP_SECONDS / FRAME_SECONDS + 1e-6) - 1
      for (const event of at.heard.slice(read)) {
        if (event.kind === 'stepped' && event.pig === at.pig.id) heard.push([update, event.foot])
      }
      read = at.heard.length
    })
    // exe: weapons/fire/burst.md § What is heard of it, 0x473350 and 0x4735C0 run on
    // clip 4's rows — the start to the left leaves the rate at -1 (0x46C3C6), so the
    // rows come last first, each at or under its phase (0x473431..0x473465): two
    // updates running after the wrap, and none at 1890 and 3780 on the way up.
    expect(heard).toEqual(falls)
  })
}

test('the rifle\'s kick turns no pig: it does not wear the turn', { tag: '@nodata' }, () => {
  const at = scene(RIFLE_BURST)
  press(at, () => expect(at.engine.anim.wornBy(at.pig).index).not.toBe(ANIM.TURN))
})

for (const [when, blown] of [
  ['', false],
  [', in the beat after a blow too', true]
] as const) {
  test(`#1793 R1: 8 RIFLE BURST's three rounds leave from the pose its pig fired the first in${when}`, { tag: '@nodata' }, () => {
    const at = scene(RIFLE_BURST, false, undefined, undefined, SWAYING)
    const { engine, pig } = at
    /** Where each round left from, over the ground. */
    const from = new Map<number, { x: number; z: number }>()
    const worn = new Set<string>()
    let told = false
    press(at, (frame) => {
      for (const shot of engine.shots.live()) {
        const ago = shot.age * FRAME_SECONDS
        if (!from.has(shot.id)) from.set(shot.id, { x: shot.x - shot.vx * ago, z: shot.z - shot.vz * ago })
      }
      if (blown && !told && frame > 3) {
        told = true
        at.blast()
      }
      const { index, revision, elapsed } = engine.anim.wornBy(pig)
      if (frame < 20) worn.add(`${index} ${revision} ${elapsed}`)
      if (blown && frame > 5 && frame < 20) expect(engine.battle.view().aftermath, `frame ${frame}`).not.toBeNull()
    })
    // exe: weapons/fire/burst.md, 0x46E438 then 0x46E43D: while the burst's flag is
    // up the pig's update runs the burst and leaves, ahead of the stand and its
    // picker (0x46F237..0x46F4EA): the clip and its cursor are the first round's.
    expect(worn.size).toBe(1)
    const [first, ...later] = from.values()
    expect(later).toHaveLength(2)
    for (const [k, one] of later.entries()) {
      expect(one.x, `round ${k + 2}`).toBeCloseTo(first.x, 3)
      expect(one.z, `round ${k + 2}`).toBeCloseTo(first.z, 3)
    }
    // The burst over, the pig stands about again.
    const { elapsed, revision } = engine.anim.wornBy(pig)
    for (let k = 0; k < 3; k++) at.step()
    const after = engine.anim.wornBy(pig)
    expect(after.revision !== revision || after.elapsed > elapsed).toBe(true)
  })
}
