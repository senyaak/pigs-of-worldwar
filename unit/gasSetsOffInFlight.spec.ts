// PHASE 002 (domain) — a gas cloud's sweep reaches the projectiles that go off
// when a sweep reaches them: 50 JETPACK's pack, 16 GUIDED MISSILE and 34
// HOMING MISSILE (#585). Pure.
//
// Read in `weapons/projectile-contacts.md` § Meeting a blast (the disasm
// repo): every effect of id 0x42..0x62 gets a phantom of its row's radius and
// sweeps once, at its first update (0x489493, 0x48A579..0x48A593); a gas's,
// ids 0x5D..0x60, queues the contact with no rays and no push
// (0x489AAA..0x489AB3, 0x40A12B, 0x40A30E), so it sets off kinds 34, 35 and 47
// as a blast does. Here the real gas (lib/game/gas.ts) puffs on a real bus,
// the real step-end seam (lib/game/flightSweeps.ts) the engine builds holds
// the cloud's sweep, and the real pack and missiles answer it. Every number
// asserted says where it was read.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeFrames } from '../src/lib/game/ballistics'
import { burstPoint } from '../src/lib/game/burstPoint'
import { GUIDED_EFFECT_ID, HOMING_EFFECT_ID, JETPACK_EFFECT_ID } from '../src/lib/game/blast'
import type { Bodies } from '../src/lib/game/bodyTouch'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { createFlightSweeps } from '../src/lib/game/flightSweeps'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAS_OPEN_FRAMES, createGas } from '../src/lib/game/gas'
import type { Gas } from '../src/lib/game/gas'
import { GasCloud } from '../src/lib/game/gasCloud'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import type { Lobbed } from '../src/lib/game/grenade'
import { createGuided } from '../src/lib/game/guided'
import { createHoming } from '../src/lib/game/homing'
import { createJetpack } from '../src/lib/game/jetpack'
import { createFreeze } from '../src/lib/game/freeze'
import { createMadness } from '../src/lib/game/madness'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { createPoison } from '../src/lib/game/poison'
import type { Point } from '../src/lib/game/pose'
import { SKILL } from '../src/lib/game/skills'
import { toExeY } from '../src/lib/game/terrain'
import { canopyOver } from './canopyFixture'
import { terrain } from './fixture'

/** 45° up in the aim's own units, the jetpack's floor (lib/game/aim.ts). */
const AIM_45 = 512
/** The COMMANDO, whose kit carries the jetpack (lib/game/kits.ts). */
const COMMANDO = 4
/** The three canisters, by skill (lib/game/grenade.ts, rows 24..26). */
const FREEZE = 24
const MADNESS = 25
/** A canister's cloud: radius 512, force 0 — kinds 26..28's +0x04 and +0x08
 * (`weapons/gas.md`, the rows table; 0x487AD0's fourth and sixth arguments,
 * `0x487AD0(x, z, 0x5E, 512, 1, 0, 1920)` at 0x4366d6). */
const CLOUD_RADIUS = 512
/** The GAS SHELL's pop is off its own row 41: radius 2048
 * (`weapons/artillery.md` § The six shells, 0x4344F4). */
const SHELL_RADIUS = 2048
/** Where the missiles leave from: 500 over the ground at the origin. */
const MUZZLE: Point = { x: 0, y: -500, z: 0 }
const NO_CRATES: Bodies['crates'] = { touching: () => null, touched: () => {} }

/** Where a flying one is, and its velocity, a distance a frame. */
interface Flight {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
}

/** One flying projectile that a sweep sets off, on the bus the gas puffs on. */
interface Rig {
  name: string
  effect: number
  /** One exe frame of it. */
  frame(): void
  flight(): Flight | null
}

/** A commando at the origin, flat ground at 0, everything on one bus. */
const battle = () => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['pilot'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: COMMANDO }]
  })
  const pig = game.players[0].pigs[0]
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const blast = {
    pigs: () => [pig],
    targets: [],
    present: () => true,
    training: false,
    query: terrain(() => 0),
    obstacles: NO_OBSTACLES,
    crates: NO_CRATES,
    mines: { tread: () => false }
  }
  const jetpack = createJetpack({ ...blast, knock: () => {}, canopy: canopyOver(blast.query) }, bus.emit)
  const missile = { ...blast, random: () => 0, pose: { boneToWorld: () => ({ ...MUZZLE }) }, shells: () => [] }
  const guided = createGuided(missile, bus.emit)
  const homing = createHoming(missile, bus.emit)
  // The engine's own seam, built as lib/game/engine.ts builds it.
  const seam = createFlightSweeps(bus, [jetpack, guided, homing])
  // The real gas, its clouds on the same bus. No pig for it to touch: what a
  // cloud does to a pig is lib/game/gas.ts's own (unit/gas.spec.ts).
  const gas = createGas(
    {
      pigs: () => [],
      training: false,
      poison: createPoison({ training: false }, bus.emit),
      freeze: createFreeze(bus.emit, () => 0, false),
      madness: createMadness(bus.emit)
    },
    bus.emit
  )
  return { pig, bus, heard, jetpack, guided, homing, seam, gas }
}

type Battle = ReturnType<typeof battle>

const RIGS: { name: string; launch(one: Battle): Rig }[] = [
  {
    name: 'the jetpack',
    launch: ({ pig, jetpack }) => {
      jetpack.begin(pig, AIM_45)
      return {
        name: 'the jetpack',
        effect: JETPACK_EFFECT_ID,
        frame: () => jetpack.update(FRAME_SECONDS),
        flight: () => jetpack.state().pack
      }
    }
  },
  {
    name: 'the guided missile',
    launch: ({ pig, guided }) => {
      guided.launch(pig, AIM_45)
      return {
        name: 'the guided missile',
        effect: GUIDED_EFFECT_ID,
        frame: () => guided.update(FRAME_SECONDS),
        flight: () => guided.state().missile
      }
    }
  },
  {
    name: 'the homing missile',
    launch: ({ pig, homing }) => {
      homing.launch(pig, MUZZLE, AIM_45, GAUGE_FULL, { x: 0, y: -500, z: 20000 })
      return {
        name: 'the homing missile',
        effect: HOMING_EFFECT_ID,
        frame: () => homing.update(FRAME_SECONDS),
        flight: () => homing.state().missile
      }
    }
  }
]

const flying = (rig: Rig): Flight => {
  const one = rig.flight()
  if (one === null) throw new Error(`${rig.name} is gone`)
  return { ...one }
}

/** A canister of `skill` at `at`, still, `age` into its flight. */
const canister = (skill: number, at: Point, age = 0): Lobbed => ({
  id: 7,
  skill: skill as Lobbed['skill'],
  x: at.x,
  y: at.y,
  z: at.z,
  vx: 0,
  vy: 0,
  vz: 0,
  heading: 0,
  aim: 0,
  fuse: 5,
  age,
  sinceClick: 0,
  weightless: false,
  gravityCount: 0,
  spin: { x: 0, y: 0, z: 0 },
  resting: false,
  unturned: false,
  doused: false,
  sink: null,
  owner: 9
})

/** Half of each one's box across its flight, 64 over 2 (0x4322A2, 0x43225C). */
const SIDE = 32
/** …and half the longest of them along it, the pack's 128 over 2 (0x4322A2). */
const PACK_AHEAD = 64

/** `across` units to the −x side of `at`, level with it. */
const beside = (at: Point, across: number): Point => ({ x: at.x - across, y: at.y, z: at.z })

const burstsOf = (heard: BattleEvent[], effect: number): Extract<BattleEvent, { kind: 'blasted' }>[] =>
  heard.flatMap((one) => (one.kind === 'blasted' && one.effect === effect ? [one] : []))

/** A flying one, a frame into its flight, and the gas popped beside it by
 * `pop`; then the step's end hands the sweeps over. */
const poppedBeside = (make: (one: Battle) => Rig, pop: (gas: Gas, at: Flight) => void) => {
  const one = battle()
  const rig = make(one)
  rig.frame()
  const was = flying(rig)
  pop(one.gas, was)
  one.seam.deliver()
  return { ...one, rig, was }
}

test('#585 R1 each of the three canisters\' clouds sets it off, one frame along its own velocity', { tag: '@nodata' }, () => {
  // exe: weapons/gas.md § The stream, § FREEZE, § MADNESS — the pops spawn
  // 0x5E (kind 28), 0x5D (kind 26, 0x435AD4) and 0x5F (kind 27, 0x435AD8).
  const canisters = [
    { skill: SKILL.POISON_GAS, cloud: GasCloud.Poison },
    { skill: FREEZE, cloud: GasCloud.Freeze },
    { skill: MADNESS, cloud: GasCloud.Madness }
  ]
  for (const { launch, name } of RIGS) {
    for (const { skill, cloud } of canisters) {
      const { rig, was, heard } = poppedBeside(launch, (gas, at) => gas.pop(canister(skill, beside(at, 300))))
      const puffed = heard.filter((one) => one.kind === 'gasPuffed')
      expect(puffed.map((one) => one.kind === 'gasPuffed' && one.cloud)).toEqual([cloud])
      // exe: weapons/projectile-contacts.md § Meeting a blast — the contact
      // reaches the handler with the next frame's pump (0x4A8B4C..0x4A8B5D):
      // nothing goes off before it.
      expect(burstsOf(heard, rig.effect), `${name}, cloud ${cloud}`).toHaveLength(0)
      rig.frame()
      // exe: 0x4383E6..0x4383F6 → 0x43845C (the pack, any id in 0x41..0x63),
      // 0x438481 (the missiles' a2 of 3 and 4) — state 6, and it bursts one
      // frame along its velocity (0x410DE0), which the cloud did NOT push
      // (`[ph+0x51]` 0 for 0x5D..0x60, 0x40A30E).
      const burst = burstsOf(heard, rig.effect)
      expect(burst, `${name}, cloud ${cloud}`).toHaveLength(1)
      // exe: 0x432862..0x4328A8 — the burst is that point made whole (lib/game/burstPoint.ts).
      const there = burstPoint({ x: was.x + was.vx, y: was.y + was.vy, z: was.z + was.vz })
      expect(burst[0].at.x).toBeCloseTo(there.x, 6)
      expect(burst[0].at.y).toBeCloseTo(there.y, 6)
      expect(burst[0].at.z).toBeCloseTo(there.z, 6)
      expect(rig.flight()).toBeNull()
    }
  }
})

test('#585 R1 a streamed cloud sets it off as the pop\'s does', { tag: '@nodata' }, () => {
  for (const { launch, name } of RIGS) {
    // exe: weapons/gas.md § The stream — from frame 15 of the flight the
    // canister lets a cloud go at its own spot (0x4365BA, 0x4366D6).
    const { rig, heard } = poppedBeside(launch, (gas, at) =>
      gas.stream(canister(SKILL.POISON_GAS, beside(at, 300), fromExeFrames(GAS_OPEN_FRAMES)))
    )
    expect(heard.filter((one) => one.kind === 'gasPuffed'), name).toHaveLength(1)
    rig.frame()
    expect(burstsOf(heard, rig.effect), name).toHaveLength(1)
  }
})

test('#585 R1 the cloud reaches it straight beside it out to its radius and the box\'s 32', { tag: '@nodata' }, () => {
  for (const { launch, name } of RIGS) {
    // exe: movement/box-sphere.md § When it hits, 0x404200 — straight out from a
    // face of its box, nearer than the phantom's radius, the row's 512, past it:
    // the box is turned to its flight, and its side face is 32 out (0x4322A2,
    // 0x43225C).
    const inside = poppedBeside(launch, (gas, at) => {
      gas.pop(canister(SKILL.POISON_GAS, beside(at, CLOUD_RADIUS + SIDE - 1)))
    })
    inside.rig.frame()
    expect(burstsOf(inside.heard, inside.rig.effect), name).toHaveLength(1)

    const outside = poppedBeside(launch, (gas, at) => {
      gas.pop(canister(SKILL.POISON_GAS, beside(at, CLOUD_RADIUS + SIDE + 1)))
    })
    outside.rig.frame()
    expect(burstsOf(outside.heard, outside.rig.effect), name).toHaveLength(0)
    expect(outside.rig.flight(), name).not.toBeNull()
  }
})

test('#585 R1 the GAS SHELL\'s pop reaches as far as its own row\'s 2048', { tag: '@nodata' }, () => {
  for (const { launch, name } of RIGS) {
    // exe: weapons/artillery.md § The six shells — the destructor 0x4344F4
    // spawns its 0x5E off the shell's own row, radius 2048: far past a
    // canister's 512. On the +x side, inside the nine cells its sweep looks in
    // (0x40686D..0x4068C2).
    const { rig, heard } = poppedBeside(launch, (gas, at) =>
      gas.pop(canister(SKILL.GAS_SHELL, beside(at, 8 - SHELL_RADIUS)))
    )
    rig.frame()
    expect(burstsOf(heard, rig.effect), name).toHaveLength(1)
  }
})

test('#585 R1 flying into the cloud after its first moment sets nothing off', { tag: '@nodata' }, () => {
  for (const { launch, name } of RIGS) {
    const one = battle()
    const rig = launch(one)
    rig.frame()
    const was = flying(rig)
    // A cloud ahead on its path, just out of reach now, in the exe's space
    // (heights doubled, `toExeY`); it flies into the sphere over the next
    // frames.
    const step = Math.hypot(was.vx, toExeY(was.vy), was.vz)
    const ahead = (CLOUD_RADIUS + PACK_AHEAD + 1 + step) / step
    const at = { x: was.x + was.vx * ahead, y: was.y + was.vy * ahead, z: was.z + was.vz * ahead }
    one.gas.pop(canister(SKILL.POISON_GAS, at))
    one.seam.deliver()
    // The nearest it comes to the cloud's centre over the next frames — the
    // homing missile's arming fall bends its path away from the line.
    let nearest = Infinity
    for (let frame = 0; frame < 10; frame++) {
      rig.frame()
      one.seam.deliver()
      const now = flying(rig)
      nearest = Math.min(nearest, Math.hypot(now.x - at.x, toExeY(now.y - at.y), now.z - at.z))
    }
    expect(nearest, name).toBeLessThan(CLOUD_RADIUS)
    // exe: weapons/projectile-contacts.md § Meeting a blast — the effect
    // sweeps once, at its first update (0x48A579..0x48A593; `[eff+0x6D]`
    // written only at 0x4894BF and 0x48A58F): it meets nothing afterwards.
    expect(burstsOf(one.heard, rig.effect), name).toHaveLength(0)
  }
})

test('#585 R1 a gas cloud announces no blast: the picture of a cloud is unchanged', { tag: '@nodata' }, () => {
  // exe: weapons/gas.md § The stream — a cloud is effect 0x5D..0x5F, drawn as
  // its little cloud (lib/game/effects.ts hears `gasPuffed`); the pop is no
  // 0x54 blast (0x432d83). The sweep is held without saying `blasted`.
  const { heard } = poppedBeside(RIGS[1].launch, (gas, at) => gas.pop(canister(SKILL.POISON_GAS, beside(at, 300))))
  expect(heard.filter((one) => one.kind === 'blasted')).toEqual([])
})
