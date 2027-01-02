// PHASE 002 (domain) — 16 GUIDED MISSILE and 34 HOMING MISSILE put out by the
// water: they stop dead where they touched and sink, 32 a frame for 25 frames,
// then are gone with no blast. Pure, no Electron.
//
// `weapons/fire/water-one-handler-no-depth.md` § And the douse STOPS it, in the
// disasm repo: the douse zeroes the body's velocity (0x4A9EE0), takes it out of
// the world (0x4A9E50) and sets the sink count `[proj+0x86]` = 0x19
// (0x437D3B); the update lowers it 0x20 a frame while the count runs
// (0x435F8E..0x435FE0), finishes it with state 6 (0x435FF0), and the
// destructor takes its quiet branch (0x4328C9). The water arm takes rows 34 and
// 35 whatever the speed (`[proj+0xA2]` 3 or 4, 0x437CBC), and every kind it
// takes sinks: the update's one kind test before the sink belongs to the height
// clamp (`weapons/jetpack-doused.md` § The pack sinks and is gone, 0x435F6E).
// `weapons/fire/water-douse.md` § Step by step: the douse's own frame already
// lowers it, and frame 26 ends it. The 15 ROCKET's round, kind 0x2E, is
// proved the same in unit/waterSink.spec.ts.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { LOB_EFFECT_ID } from '../src/lib/game/blast'
import type { Sweep } from '../src/lib/game/blastSweep'
import type { Bodies } from '../src/lib/game/bodyTouch'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { STEER, createGuided } from '../src/lib/game/guided'
import type { GuidedInput } from '../src/lib/game/guided'
import { createHoming } from '../src/lib/game/homing'
import { homingShot } from '../src/lib/game/homingShot'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { STILL_STICK } from '../src/lib/game/stick'
import type { BattleEvent } from '../src/lib/game/events'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'
import { SINK_ROW } from './sinkRow'

/** 45° up in the aim's own units — the floor skill 16 is aimed from
 * (0x46A86D, lib/game/aim.ts). */
const AIM_45 = 512
/** Where the muzzle is: 300 over the pond at the origin. */
const MUZZLE: Point = { x: 0, y: -300, z: 0 }
/** No crate anywhere. */
const NO_CRATES: Bodies['crates'] = { touching: () => null, touched: () => {} }

/** exe: 0x437D3B — the douse sets the sink count to 0x19 frames. */
const FRAMES = 0x19
/** exe: 0x435FCA — the body's y lowered by 0x20 a frame. */
const STEP = 0x20
/** exe: water-douse.md § Step by step — where it stands after each of frames
 * 1..25, below where it touched: 32 to 800. */
const DEPTHS = Array.from({ length: FRAMES }, (_, k) => (k + 1) * STEP)

const firer = (): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['firer'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: 0 }]
  })
  return game.players[0].pigs[0]
}

/** A pond everywhere — water tiles of type 4, the sheet at 0 — and nobody in
 * the way but the firer. */
const pondWorld = (pig: Pig) => ({
  pigs: () => [pig],
  holds: createLaunchHolds(),
  targets: [],
  present: () => true,
  training: false,
  query: terrain(
    () => 0,
    () => ({ type: TILE_WATER | 4 })
  ),
  obstacles: NO_OBSTACLES,
  crates: NO_CRATES,
  mines: { tread: () => false },
  random: () => 0,
  pose: { boneToWorld: () => ({ ...MUZZLE }) },
  shells: () => []
})

/** The walk keys' axes, the stick at rest. */
const keys = (walk: number, turn: number): GuidedInput => ({
  walk,
  turn,
  walkKeys: walk !== 0 || turn !== 0,
  stick: STILL_STICK
})

/** A missile flown into the pond, as these specs see it. */
interface Rig {
  name: string
  /** One exe frame. */
  frame(): void
  at(): (Point & { vx: number; vy: number; vz: number; sinking: boolean; alpha: number }) | null
  live(): boolean
  blasted(sweep: Sweep): void
  events: BattleEvent[]
}

/** 16 GUIDED, launched at 45° and nosed down hard into the pond, the keys let
 * go once it is in. */
const guidedRig = (): Rig & { guided: ReturnType<typeof createGuided> } => {
  const pig = firer()
  const events: BattleEvent[] = []
  const guided = createGuided(pondWorld(pig), (event) => events.push(event))
  guided.launch(pig, AIM_45)
  guided.steer(keys(1, 0))
  return {
    name: 'guided',
    guided,
    frame: () => guided.update(FRAME_SECONDS),
    at: () => guided.state().missile,
    live: () => guided.live(),
    blasted: (sweep) => guided.blasted(sweep),
    events
  }
}

/** 34 HOMING, launched 45° down at a full gauge, at a point beyond the pond. */
const homingRig = (): Rig & { homing: ReturnType<typeof createHoming> } => {
  const pig = firer()
  const events: BattleEvent[] = []
  const homing = createHoming(pondWorld(pig), (event) => events.push(event))
  homing.launch(pig, MUZZLE, -AIM_45, GAUGE_FULL, { x: 0, y: 0, z: 20000 })
  return {
    name: 'homing',
    homing,
    frame: () => homing.update(FRAME_SECONDS),
    at: () => homing.state().missile,
    live: () => homing.live(),
    blasted: (sweep) => homing.blasted(sweep),
    events
  }
}

/** Frames until the water puts it out; where the douse said it touched. */
const intoThePond = (rig: Rig): Point => {
  for (let frames = 0; frames < 600; frames++) {
    rig.frame()
    const doused = rig.events.find((one) => one.kind === 'doused')
    if (doused !== undefined && doused.kind === 'doused') return doused.at
  }
  throw new Error(`${rig.name}: it never met the water`)
}

/** Where it stands after each frame from the douse's on, below the touch,
 * and how many frames it lasted; checks it goes straight down and says it is
 * sinking all the while. */
const sinkFrom = (rig: Rig, touched: Point): { depths: number[]; alphas: number[]; frames: number } => {
  const depths: number[] = []
  const alphas: number[] = []
  let frames = 0
  for (; frames < 600; frames++) {
    const now = rig.at()
    if (now === null) break
    expect(rig.live()).toBe(true)
    expect(now.sinking).toBe(true)
    expect(now.x).toBe(touched.x)
    expect(now.z).toBe(touched.z)
    depths.push(now.y - touched.y)
    alphas.push(now.alpha)
    rig.frame()
  }
  return { depths, alphas, frames }
}

/** A grenade's blast 256 to the −x side of `at`, level with it: well within
 * reach of a flying missile (unit/missileSetOff.spec.ts). */
const beside = (at: Point): Sweep => ({
  at: { x: at.x - 256, y: at.y, z: at.z },
  effect: LOB_EFFECT_ID,
  radius: 1024,
  force: 2600
})

const RIGS = [
  { name: 'guided', make: guidedRig },
  { name: 'homing', make: homingRig }
]

for (const { name, make } of RIGS) {
  test(`R1 a ${name} missile the water puts out stops dead and sinks 32 a frame for 25 frames, then is gone with no blast`, { tag: '@nodata' }, () => {
    const rig = make()
    const touched = intoThePond(rig)
    if ('guided' in rig) rig.guided.steer(keys(0, 0))
    // exe: water-one-handler-no-depth.md, 0x4A9EE0 — stopped where it touched,
    // on the water line (the sheet is at 0 here).
    expect(touched.y).toBeCloseTo(0, 6)
    const told = rig.events.length
    const sink = sinkFrom(rig, touched)
    // exe: 0x435FA8..0x435FE0 — 0x20 a frame, the douse's own frame first
    // (water-douse.md § Step by step, 0x4A8955 then 0x4A895A)…
    expect(sink.depths).toEqual(DEPTHS)
    // exe: water-douse.md § Step by step, 0x45E1DD..0x45E1F7, and
    // frontend/overlay-draw.md § The alpha is eased, dll 0x1000D571..0x1000D597 —
    // 232 in the douse's own frame down to 24 in the 25th (#1119).
    expect(sink.alphas).toEqual(SINK_ROW)
    // exe: 0x437D3B, 0x435FF0 — …for the 25 frames of the count, and the next
    // frame ends it.
    expect(sink.frames).toBe(FRAMES)
    expect(rig.live()).toBe(false)
    // exe: 0x4328C9 — the quiet branch: nothing told from the douse to the
    // end, no blast and no sound.
    expect(rig.events.slice(told)).toEqual([])
    expect(rig.events.some((one) => one.kind === 'blasted')).toBe(false)
  })

  test(`R1 a blast does not reach a sinking ${name} missile`, { tag: '@nodata' }, () => {
    const rig = make()
    const touched = intoThePond(rig)
    if ('guided' in rig) rig.guided.steer(keys(0, 0))
    const now = rig.at()
    if (now === null) throw new Error(`${rig.name}: gone at the water line`)
    // exe: water-douse.md § While it sinks — the douse sets the body's bit 0
    // (0x437D5D), which the sweep's candidates skip (0x406A3F;
    // blast-push-projectile.md): no push, no state 6.
    rig.blasted(beside(now))
    expect(rig.at()).toMatchObject({ vx: 0, vy: 0, vz: 0 })
    const sink = sinkFrom(rig, touched)
    expect(sink.depths).toEqual(DEPTHS)
    expect(rig.events.some((one) => one.kind === 'blasted')).toBe(false)
  })
}

test('R1 a FIRE press does not set off a sinking guided missile', { tag: '@nodata' }, () => {
  const rig = guidedRig()
  const touched = intoThePond(rig)
  rig.guided.steer(keys(0, 0))
  // exe: water-douse.md, 0x437D44 — the douse clears `[+0xA3]`, and the pad
  // takes the press only with it at 1 (weapons/missiles/pad-steering.md,
  // 0x494839).
  expect(rig.guided.detonate()).toBe(false)
  const sink = sinkFrom(rig, touched)
  expect(sink.depths).toEqual(DEPTHS)
  expect(rig.events.some((one) => one.kind === 'blasted')).toBe(false)
})

test('R1 the keys still turn a sinking guided missile, which goes straight down all the same', { tag: '@nodata' }, () => {
  const rig = guidedRig()
  const touched = intoThePond(rig)
  const before = rig.guided.state().missile
  if (before === null) throw new Error('gone at the water line')
  // RIGHT held through the sink.
  rig.guided.steer(keys(0, 1))
  rig.frame()
  const after = rig.guided.state().missile
  if (after === null) throw new Error('gone a frame after the douse')
  // exe: weapons/missiles/pad-steering.md, 0x494872 — the pad steers the shot
  // parked on the pig whenever its `[+0xA2]` is 3, which the douse does not
  // write (water-douse.md § While it sinks): RIGHT takes 0x40 off the yaw
  // (0x4948AC).
  expect(after.yaw).toBe((before.yaw - STEER) & 0xfff)
  // exe: 0x435F8E..0x43600C — the sink arm returns before the state machine,
  // so the velocity is never set along the turn (0x436AAB) and the nose is
  // not turned to a movement (weapons/fire/projectile-pose.md,
  // 0x4361F2..0x436297): the move it was last turned to stays, and it goes
  // straight down.
  expect([after.mx, after.my, after.mz]).toEqual([before.mx, before.my, before.mz])
  expect([after.vx, after.vy, after.vz]).toEqual([0, 0, 0])
  expect(after.x).toBe(touched.x)
  expect(after.z).toBe(touched.z)
  expect(after.y - touched.y).toBe(2 * STEP)
})

test('R1 a sinking homing missile goes to the scene as sinking, its fuse stopped', { tag: '@nodata' }, () => {
  const rig = homingRig()
  intoThePond(rig)
  const shot = homingShot(rig.homing.state().missile)
  if (shot === null) throw new Error('gone at the water line')
  // exe: water-douse.md, 0x437D34 — the quiet flag, which the draw asks
  // before the shadow (0x45E343).
  expect(shot.sinking).toBe(true)
  // A doused flight's fuse travels as −1 (lib/game/snapshot.ts).
  expect(shot.fuse).toBe(-1)
  expect([shot.vx, shot.vy, shot.vz]).toEqual([0, 0, 0])
})
