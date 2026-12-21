// PHASE 002 (domain) — THE BATTLE SENDS THE AMBIENT AIRSHIP: NORMAL MODE's gate
// put to every exe frame of it, the airship that comes in, and everything it
// does not touch. The gate, the way in and the flight themselves, draw by
// draw, are `ambientAirship.spec.ts`.
//
// `[exe]`: `objects/airship.md` § "The ambient airship — 0x470630, sent by
// nobody" (the disasm repo) — the gate 0x491699..0x4916D5 inside mode 6's arm
// 0x491560, the sender 0x470670, the flight 0x49C850.
//
// The first half drives lib/game/ambientAirships.ts with a scripted stream; the
// second plays a whole headless engine on flat fixture ground, where what is
// watched is the gate being asked (`engine.ambient.pass`), so no assertion
// hangs on which frame a seed happens to roll a 0.

import { expect, test } from '@playwright/test'

import { AMBIENT_HEIGHT, AMBIENT_SPEED, EDGE, SEND_MASK } from '../src/lib/game/ambientAirship'
import type { AmbientAirship } from '../src/lib/game/ambientAirship'
import { createAmbientAirships } from '../src/lib/game/ambientAirships'
import type { AmbientAirships, AmbientSky } from '../src/lib/game/ambientAirships'
import { Cargo } from '../src/lib/game/airship'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { ambientGate } from '../src/lib/game/battle/ambientGate'
import type { BattleCore } from '../src/lib/game/battle/core'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent, Emit } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { give } from '../src/lib/game/inventory'
import { ObstacleField } from '../src/lib/game/obstacles'
import { SKILL } from '../src/lib/game/skills'
import type { Bone } from '../src/lib/formats/hir'
import { headingOfYaw } from '../src/lib/game/targeting'
import { terrain, terrainBlocks } from './fixture'
import { quietGate } from './quietGate'

const CEILING = -300
/** 35 MINE, laid with the turn kept: its record's `+0x1c` is 0
 * (lib/game/spend.ts). */
const MINE = 35

/** A stream whose `rand()` (0..0x7FFF) answers `draws` in turn, then `rest`;
 * `drawn` counts them. */
const stream = (draws: number[], rest: number): { random: () => number; drawn: () => number } => {
  let at = 0
  return {
    random: () => (at < draws.length ? draws[at++] : (at++, rest)) / 0x8000,
    drawn: () => at
  }
}

/** A roll the gate turns down: `rand & 0xF` is not 0. */
const REFUSED = 1
/** A whole exe frame, and a hair over, so that sixtieths add up to one. */
const frame = FRAME_SECONDS + 1e-9

const sky = (over: Partial<AmbientSky> & Pick<AmbientSky, 'random'>, emit: Emit = () => {}): AmbientAirships =>
  createAmbientAirships(
    { ceiling: CEILING, networkGame: false, strikes: () => 0, boxes: new ObstacleField([]), wreck: () => {}, ...over },
    emit
  )

test('#668 R1: the gate is put once to every exe frame of NORMAL MODE, whatever the step', { tag: '@nodata' }, () => {
  // exe: objects/airship.md, 0x4916AD — one roll a pass, and a pass is a battle
  // step of 40 ms (scale/frame-rate.md, 0x48F02B): 25 a second.
  const { random, drawn } = stream([], REFUSED)
  const ambient = sky({ random })
  for (let k = 0; k < 60; k++) ambient.pass(1 / 60 + 1e-9, false)
  expect(drawn()).toBe(25)
  expect(ambient.flight()).toBeNull()
})

test('#668 R1, R2: the pass that rolls 0 sends one by the way in, and the same step flies its first frame', { tag: '@nodata' }, () => {
  // The gate refuses twice, then passes; then the sender's seven draws in the
  // exe's order (0x470670 and the constructor's waypoint, 0x499E53).
  const { random, drawn } = stream([REFUSED, REFUSED, 0, 0, 0, 0, 1, 0x200, 0, 0], REFUSED)
  const ambient = sky({ random })
  ambient.pass(frame, false)
  ambient.pass(frame, false)
  expect(ambient.flight()).toBeNull()
  ambient.pass(frame, false)
  // exe: 0x470693 — x = 0x3000, z = rand % 0x3000, and 0x4706D8 turns x over;
  // 0x4706CF — the ceiling + 0x1200 (game space is Y-down); 0x470796 — speed 0x40.
  const sent = { ...(ambient.flight() as AmbientAirship) }
  expect([sent.x, sent.y, sent.z, sent.speed]).toEqual([-0x3000, CEILING - 0x1200, 0, 0x40])
  // One draw a refused pass, one for the passed, seven for the way in.
  expect(drawn()).toBe(3 + 7)
  // exe: scale/frame-rate.md — the mode machine (0x47FB35), then the world
  // (0x47FBD4), in one step: it flies at once, `(cos a, sin a) * 64`
  // (0x49CB28). Headed for the middle from −x is along +x.
  ambient.update(STEP_SECONDS)
  expect(ambient.flight()?.x).toBe(-0x3000 + 0x40)
})

test('#668 R1: one at a time, and it flies on with the gate shut', { tag: '@nodata' }, () => {
  // exe: 0x4916B6, 0x4916BF — none while an airship of any sort is alive, the
  // roll drawn all the same. Every roll here is a 0.
  const { random, drawn } = stream([], 0)
  const ambient = sky({ random })
  ambient.pass(frame, false)
  const ship = ambient.flight()
  expect(ship).not.toBeNull()
  const before = drawn()
  ambient.pass(frame, false)
  expect(ambient.flight()).toBe(ship)
  expect(drawn()).toBe(before + 1)
  // exe: 0x49ABA1 → 0x49C850 — the vehicle's own update, in any mode.
  const { x, z } = ship as AmbientAirship
  for (let k = 0; k < 5; k++) ambient.update(frame)
  const now = ambient.flight() as AmbientAirship
  expect(Math.hypot(now.x - x, now.z - z)).toBeGreaterThan(4 * AMBIENT_SPEED)
})

test('#668 R1: a strike airship in the air keeps it away, and a charging gauge the roll too', { tag: '@nodata' }, () => {
  let strikes = 1
  const { random, drawn } = stream([], 0)
  const ambient = sky({ random, strikes: () => strikes })
  // exe: 0x4916B6 — AIRSHIP1 alive, the strike's included (0x4998F8).
  ambient.pass(frame, false)
  expect(ambient.flight()).toBeNull()
  expect(drawn()).toBe(1)
  // exe: 0x491699 — `[game+0x4E4]`, before the roll.
  strikes = 0
  ambient.pass(frame, true)
  expect(ambient.flight()).toBeNull()
  expect(drawn()).toBe(1)
  ambient.pass(frame, false)
  expect(ambient.flight()).not.toBeNull()
})

test('#670 R2: its drone is the `drone` event, EN_BIP fading in to 32 at pitch 112, and then still', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const { random } = stream([0, 0, 0, 0, 1, 0x200, 0, 0], REFUSED)
  const ambient = sky({ random }, (event) => heard.push(event))
  ambient.pass(frame, false)
  for (let k = 0; k < 40; k++) ambient.update(frame)
  // exe: objects/airship.md, 0x49C85B..0x49C950 — the ramp steps 4 a frame from
  // 0 (0x499A20); on the step it reaches 0x18 EN_BIP starts looping at volume
  // 0 and pitch min(speed/2 + 0x50, 0xA0) = 0x70 (0x49C930), and each step sets
  // the volume to the ramp less 0x18; with no cargo the ramp stops at 0x1E +
  // 0x18 (0x499ECA), so the last is 32, and no pitch is ever set again.
  const drone = (volume: number): BattleEvent => ({ kind: 'drone', ship: -1, playing: true, volume, pitch: 0x70 })
  expect(heard).toEqual([0, 4, 8, 12, 16, 20, 24, 28, 32].map(drone))
})

// --- the whole battle ---------------------------------------------------------

const CLIP_FRAMES = 20
const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: CLIP_FRAMES, rotations: new Float32Array(CLIP_FRAMES * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))
/** The highest ground of the flat fixture is 0, and Y goes down. */
const flat = (): number => 0

interface Scene {
  game: Game
  engine: Engine
  bus: BattleBus
  pig: Pig
  /** Every time the gate was asked since the last look: the gauge it was told. */
  asked: () => boolean[]
  step: (count?: number) => void
  until: (done: () => boolean, what: string) => void
  /** `skill` in the hand and its draw clip over. */
  drawn: (skill: number) => void
  press: () => void
  release: () => void
}

const battle = ({ seed, networkGame }: { seed?: number; networkGame?: boolean } = {}): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  const [pig] = game.players[0].pigs
  const bus = createBus()
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: STILL, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    ...(seed === undefined ? {} : { seed }),
    ...(networkGame === undefined ? {} : { networkGame })
  })
  let gate: boolean[] = []
  const { pass } = engine.ambient
  engine.ambient.pass = (delta, charging) => {
    gate.push(charging)
    pass(delta, charging)
  }
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (done: () => boolean, what: string): void => {
    for (let k = 0; !done(); k++) {
      if (k >= 3600) throw new Error(`not in a minute: ${what}`)
      step()
    }
  }
  return {
    game,
    engine,
    bus,
    pig,
    asked: () => {
      const seen = gate
      gate = []
      return seen
    },
    step,
    until,
    drawn: (skill) => {
      give(pig.carrying, skill, 9)
      pig.holding = skill
      step()
      until(() => engine.battle.view().readying <= 0, 'the weapon is out')
    },
    press: () => {
      engine.battle.setFiring(true, true)
      step()
      engine.battle.setFiring(true, false)
    },
    release: () => {
      engine.battle.setFiring(false, false)
      step()
    }
  }
}

/** A battle past its first card, the acting pig in hand. */
const inPlay = (options: { seed?: number; networkGame?: boolean } = {}): Scene => {
  const one = battle(options)
  one.step()
  one.game.cutTurnStart()
  one.step(2)
  one.asked()
  return one
}

const flightOf = (one: Scene): AmbientAirship => {
  const ship = one.engine.ambient.flight()
  if (ship === null) throw new Error('no ambient airship')
  return { ...ship }
}

test('#668 R1: with a pig in hand one comes in over the map’s edge, and cruises', { tag: '@nodata' }, () => {
  const one = inPlay()
  one.until(() => one.engine.ambient.flight() !== null, 'the ambient airship')
  const came = flightOf(one)
  // exe: 0x470693..0x4706C0 — on the edge of the ±0x3000 square, a frame or so
  // of 0x40 in by now; 0x4706CF — 0x1200 over the highest ground, the flat 0.
  expect(Math.max(Math.abs(came.x), Math.abs(came.z))).toBeGreaterThan(EDGE - 2 * AMBIENT_SPEED)
  expect(came.y).toBe(-AMBIENT_HEIGHT)
  // exe: 0x49CB28..0x49CBCE — 0x40 along the heading a 40 ms frame, level, the
  // two axes cut to whole units: a second of it is 25 frames, turning a little.
  one.step(60)
  const later = flightOf(one)
  const gone = Math.hypot(later.x - came.x, later.z - came.z)
  expect(gone).toBeGreaterThan(20 * AMBIENT_SPEED)
  expect(gone).toBeLessThanOrEqual(26 * AMBIENT_SPEED)
  expect(later.y).toBe(came.y)
})

test('#668 R1: NORMAL MODE is the pig in hand: not under the card, nor once the shot is off', { tag: '@nodata' }, () => {
  const one = battle()
  // exe: turns/notes.md — mode 4, the card at the top of a turn.
  one.step(30)
  expect(one.game.starting).toBe(true)
  expect(one.asked()).toEqual([])
  one.game.cutTurnStart()
  one.step(2)
  one.asked()
  // exe: 0x491560 — mode 6's arm, each step of it.
  one.step(10)
  expect(one.asked()).toEqual(Array(10).fill(false))
  // A gauge filling is mode 6 still, and the gate is told of it (0x491699).
  one.drawn(SKILL.BAZOOKA)
  one.asked()
  one.press()
  one.step(5)
  expect(one.engine.battle.situation().charging).toBe(true)
  expect(one.asked()).toEqual(Array(6).fill(true))
  // exe: turns/notes.md, 0x494570 — used, it goes to mode 11 and then 13, and
  // the next side's card follows: not a pass until that side has a pig in hand.
  one.release()
  one.asked()
  one.until(() => one.game.currentPig !== one.pig, 'the turn passed')
  expect(one.asked()).toEqual([])
})

for (const [skill, name] of [
  [MINE, 'a mine going down'],
  [SKILL.HEALING_HANDS, 'the healing hands']
] as const) {
  test(`#668 R1: a skill that keeps the turn is out of NORMAL MODE while it is acted out, then back in: ${name}`, { tag: '@nodata' }, () => {
    const one = inPlay()
    one.drawn(skill)
    one.press()
    one.release()
    one.asked()
    // exe: turns/press-flag.md — mode 11 until the pig's clip has run, the
    // ten-frame fuse in front of it (0x46937B)…
    let shut = 0
    while (one.asked().length === 0) {
      shut++
      expect(shut, 'it is over within a minute').toBeLessThan(3600)
      one.step()
    }
    expect(shut * STEP_SECONDS).toBeGreaterThan(10 * FRAME_SECONDS)
    // …and 0x494570 → 0x494729 hands the same pig back to mode 6.
    expect(one.game.currentPig).toBe(one.pig)
    one.asked()
    one.step(5)
    expect(one.asked()).toHaveLength(5)
  })
}

test('#668 R1: out of NORMAL MODE until a carrier’s passenger is out', { tag: '@nodata' }, () => {
  // exe: turns/clock-hold.md § 62 EJECT PIG, 0x47CAFE..0x47CB09 — the
  // passenger's climb is what lets mode 11 go. The battle stubbed quiet around
  // the gate, a passenger gliding and then down.
  let gliding = 1
  let passes = 0
  const core = {
    ...quietGate(),
    state: { spent: false },
    attack: { firing: () => null, striking: () => false, charging: () => false },
    ejects: { live: () => gliding },
    ambient: { pass: () => passes++ }
  } as unknown as BattleCore
  ambientGate(core, STEP_SECONDS)
  expect(passes).toBe(0)
  gliding = 0
  ambientGate(core, STEP_SECONDS)
  expect(passes).toBe(1)
})

test('#669 R1: none is sent while the skill menu is up, and the gate is back the step it shuts', { tag: '@nodata' }, () => {
  const one = inPlay()
  one.step(5)
  expect(one.asked()).toHaveLength(5)
  // exe: objects/airship.md § Who builds it — the skill menu is mode 10
  // (opened at 0x492A7B, turns/kept-turn.md), and its arm 0x491700..0x491837
  // has no gate: only mode 6's 0x491699 sends one. The renderer tells the
  // battle the menu is up (lib/game/battle.ts, `setSkillMenu`).
  one.engine.battle.setSkillMenu(true)
  one.step(1200)
  // Sixteen steps are the average wait in NORMAL MODE (0x4916AD); not one
  // pass in twelve hundred, and so no airship.
  expect(one.asked()).toEqual([])
  expect(one.engine.ambient.flight()).toBeNull()
  // UNCHANGED: shut, it is mode 6 again, and the gate is put to every step of it.
  one.engine.battle.setSkillMenu(false)
  one.step(5)
  expect(one.asked()).toHaveLength(5)
  one.until(() => one.engine.ambient.flight() !== null, 'the ambient airship after the menu')
})

test('#669: one already in the air flies on while the skill menu is up', { tag: '@nodata' }, () => {
  const one = inPlay()
  one.until(() => one.engine.ambient.flight() !== null, 'the ambient airship')
  one.engine.battle.setSkillMenu(true)
  one.asked()
  const before = flightOf(one)
  one.step(60)
  // exe: 0x49ABA1 → 0x49C850 — the vehicle's own update, in the world's half of
  // the step (0x47FBD4), whatever mode the battle is in.
  const after = flightOf(one)
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(20 * AMBIENT_SPEED)
  expect(one.asked()).toEqual([])
})

test('#668 R1: a blow on the pig in hand ends NORMAL MODE at once, whatever is still in the air', { tag: '@nodata' }, () => {
  const one = inPlay()
  // Something in the air for the turn to wait on: a strike's airship inbound.
  one.engine.airships.launch({ x: 0, y: 0, z: 0 }, 0, Cargo.Bombs)
  one.step(5)
  expect(one.asked()).toHaveLength(5)
  // exe: 0x467D4F → `Game::EndTurn` 0x494430, which writes mode 13.
  one.bus.emit({ kind: 'damaged', at: { x: 0, y: 0, z: 0 }, pig: one.pig.id, amount: 1, blow: true })
  one.step(5)
  expect(one.engine.airships.holding()).toBe(true)
  expect(one.game.currentPig).toBe(one.pig)
  expect(one.asked()).toEqual([])
})

test('#668 R1: the ambient airship holds nothing: the turn passes under it, and it flies on', { tag: '@nodata' }, () => {
  const one = inPlay()
  one.until(() => one.engine.ambient.flight() !== null, 'the ambient airship')
  // exe: objects/airship.md § The two flights side by side — it raises no
  // hold ([0x537FC0]) and takes no camera; no strike is in the air.
  expect(one.engine.airships.all()).toEqual([])
  expect(one.engine.airships.holding()).toBe(false)
  one.drawn(SKILL.BAZOOKA)
  one.press()
  one.step(5)
  one.release()
  one.until(() => one.game.currentPig !== one.pig, 'the turn passed')
  const before = flightOf(one)
  one.step(60)
  const after = flightOf(one)
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0)
})

test('#668 R1: none is sent while the air strike’s own is in the air', { tag: '@nodata' }, () => {
  const one = battle()
  one.step()
  // exe: 0x4916B6 — the strike's AIRSHIP1 counts (0x4998F8, 0x49A102).
  one.engine.airships.launch({ x: 0, y: 0, z: 0 }, 0, Cargo.Bombs)
  one.game.cutTurnStart()
  let passes = 0
  while (one.engine.airships.all().length > 0) {
    one.step()
    if (one.engine.airships.all().length === 0) break
    passes += one.asked().length
    expect(one.engine.ambient.flight()).toBeNull()
  }
  // The gate was asked all that while, many sixteens of it.
  expect(passes * STEP_SECONDS).toBeGreaterThan(4 * (SEND_MASK + 1) * FRAME_SECONDS)
  one.until(() => one.engine.ambient.flight() !== null, 'one once the strike has gone')
})

test('#668: a network game gets none', { tag: '@nodata' }, () => {
  // exe: 0x4916A3 — `[game+0x320]`, before the roll (frontend/network-pause.md
  // § "Which game sets [0x51ABC8]").
  const one = inPlay({ networkGame: true })
  one.step(1200)
  // Asked in every step, and refused in every one: sixteen frames are the
  // average wait without it, and these are five hundred.
  expect(one.asked()).toHaveLength(1200)
  expect(one.engine.ambient.flight()).toBeNull()
})

test('#668 R2: the gate and the flight roll on the battle’s one seeded stream', { tag: '@nodata' }, () => {
  // exe: 0x4AE3E0 — the one `rand()`. Ours is the battle's seed (lib/game/random.ts),
  // and a battle that reached for Math.random would not play twice alike.
  const real = Math.random
  Math.random = () => {
    throw new Error('Math.random in lib/game')
  }
  try {
    const trace = (seed: number): string => {
      const one = inPlay({ seed })
      const seen: unknown[] = []
      for (let k = 0; k < 600; k++) {
        one.step()
        seen.push(one.engine.ambient.flight() === null ? null : flightOf(one))
      }
      expect(seen.at(-1)).not.toBeNull()
      return JSON.stringify(seen)
    }
    expect(trace(1)).toBe(trace(1))
    expect(trace(1)).not.toBe(trace(2))
  } finally {
    Math.random = real
  }
})

test('#670 R3: the snapshot carries it mid-flight — where it is, its heading and its bank — and nothing before it comes', { tag: '@nodata' }, () => {
  const one = inPlay()
  expect(one.engine.snapshot().ambient).toBeNull()
  one.until(() => one.engine.ambient.flight() !== null, 'the ambient airship')
  // Into a turn, so the bank is up (0x49CA39..0x49CAA1).
  one.until(() => flightOf(one).bank > 0, 'the airship banking')
  const ship = flightOf(one)
  const shot = one.engine.snapshot().ambient
  // exe: objects/airship.md, 0x49CB25 — the hull is turned by
  // 0x4A9660(−heading, 2·bank, 0), Ry(−heading)·Rx(2·bank) in the exe's y-up
  // world (movement/turned-bodies.md); the snapshot's roll is game space,
  // Y-down, where that Rx turns the other way (docs/facts/space-and-scale.md).
  expect(shot).toEqual({ id: -1, x: ship.x, y: ship.y, z: ship.z, heading: headingOfYaw(ship.heading), roll: -2 * ship.bank })
  // A copy: the next frame moves the airship and not the snapshot taken.
  one.step(10)
  expect(shot?.x).toBe(ship.x)
  expect(one.engine.snapshot().ambient?.x).not.toBe(ship.x)
})

test('#670 R2: its drone and a strike airship’s under it are two loops, not one', { tag: '@nodata' }, () => {
  const one = inPlay()
  const ships = new Map<number, number>()
  one.bus.on((event) => {
    if (event.kind === 'drone') ships.set(event.ship, event.volume)
  })
  one.until(() => one.engine.ambient.flight() !== null, 'the ambient airship')
  // exe: objects/airship.md § What it leaves alone — a strike can be called
  // under it (the gate's count, 0x4916B6, is the gate's alone).
  one.engine.airships.launch({ x: 0, y: 0, z: 0 }, 0, Cargo.Bombs)
  one.step(120)
  expect([...ships.keys()].sort((a, b) => a - b)).toEqual([-1, 0])
  // exe: 0x49C950 with [veh+0x176] = 0x1E (0x499ECA) — the ambient one ends at
  // 32, whatever the strike's does.
  expect(ships.get(-1)).toBe(32)
})

test('#671 R1, R2: in a whole battle, a rifle round loosed up under it stops in its box and downs it', { tag: '@nodata' }, () => {
  const one = inPlay()
  one.until(() => one.engine.ambient.flight() !== null, 'the ambient airship')
  const ship = flightOf(one)
  const hurt: BattleEvent[] = []
  one.bus.on((event) => {
    if (event.kind === 'damaged' && event.structure === true) hurt.push(event)
  })
  // 7 RIFLE's round from no muzzle, 200 under its box (1024 each way, 0x499D5B;
  // Y-down, so under is +y), straight up: the exe's aim 0x400.
  expect(one.engine.shots.release(7, { x: ship.x, y: ship.y + 1224, z: ship.z }, 0, 0x400, undefined)).toBe(true)
  one.until(() => one.engine.ambient.flight() === null, 'the ambient airship downed')
  // exe: 0x43832D — the round's whole 0xA00 off its one point (0x4C2244, 0x4D94DC);
  // 0x49AFE5 — gone on its next update, and the round stopped in it, not past it.
  expect(hurt.map((event) => (event.kind === 'damaged' ? event.amount : 0))).toEqual([20])
  expect(one.engine.snapshot().ambient).toBeNull()
  expect(one.engine.shots.live()).toEqual([])
})
