// PHASE 002 (domain) — 16 GUIDED MISSILE: flown by the player. Pure.
//
// Read whole in `weapons/missiles.md` (the disasm repo): kind 34's row at
// 0x4C2580, the powered state 4 (0x436A87), the pad's steering of the shot
// parked on the pig (0x494829 → 0x435EB0 / 0x435EF0), the hand-detonate
// 0x435B90, the a2 tests of both contact handlers (0x437F37, 0x438481; §
// Meeting the ground, a body or a blast) and the destructor 0x433133. Every
// number asserted here says where it was read; the frame-by-frame ones are
// the exe's per-frame arithmetic, stepped once per `FRAME_SECONDS`
// (lib/game/jetpack.ts says why that clock).

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import { burstPoint } from '../src/lib/game/burstPoint'
import type { AttackParts } from '../src/lib/game/attack'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GUIDED_EFFECT_ID } from '../src/lib/game/blast'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import {
  FUSE_FRAMES,
  FUSE_JITTER,
  GUIDED_BLAST,
  GUIDED_DAMAGE,
  GUIDED_FORCE,
  GUIDED_KIND,
  LAUNCH_SPEED,
  STEER,
  createGuided,
  flyTurn,
  padTurn,
  pitchBy,
  stickTurn,
  yawBy
} from '../src/lib/game/guided'
import type { GuidedInput } from '../src/lib/game/guided'
import { STILL_STICK, passStick, readStick, stillPair } from '../src/lib/game/stick'
import type { StickBytes } from '../src/lib/game/stick'
import { NO_PAIRS, modeOf, readControls } from '../src/lib/game/controls'
import type { Held, Situation } from '../src/lib/game/controls'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { LAUNCH_HOLD } from '../src/lib/game/launchHold'
import type { Bodies } from '../src/lib/game/bodyTouch'
import { SKILL } from '../src/lib/game/skills'
import { steerMissile } from '../src/lib/game/battle/steer'
import { endsTurn } from '../src/lib/game/spend'
import { yawOfHeading } from '../src/lib/game/targeting'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { BattleEvent } from '../src/lib/game/events'
import type { Bullets } from '../src/lib/game/bullets'
import type { Lobs } from '../src/lib/game/lobs'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import { BARREL_SOUND, BATTLE_SOUNDS } from '../src/renderer/src/audio/battle'
import { Place } from '../src/renderer/src/audio/ears'
import { terrain } from './fixture'
import { waterSounds } from './listening'
import { heldRig } from './launchHoldFixture'
import { NO_CRATES, block, cratesOf, crateIn, fieldOf } from './roundWorld'
import { press } from './weapons/kit'

/** 45° up in the aim's own units — the floor skill 16 is aimed from
 * (0x46A86D, lib/game/aim.ts). */
const AIM_45 = 512
/** Pigs standing at these points, on flat ground, heading 0. */
const field = (...at: { x: number; z: number }[]): Pig[] => {
  const game = new Game({
    players: [{ name: 'A', pigNames: at.map((_, i) => `pig${i}`) }],
    spawns: at.map(({ x, z }) => ({ x, z, heading: 0, pigClass: 0 }))
  })
  return game.players.flatMap((player) => player.pigs)
}

/** How high over the ground the stub hand holds the muzzle. */
const HAND = 300

interface RigOptions {
  roll?: number
  wet?: boolean
  obstacles?: Bodies['obstacles']
  crates?: Bodies['crates']
}

/** A guided missile over ground at height 0 (or water), recording what it
 * says. `roll` is the battle's stream, pinned; the hand is `HAND` over the
 * pig's feet; the map's boxes and crates are none unless a spec hands some
 * in. */
const rig = (
  pigs: Pig[],
  { roll = 0, wet = false, obstacles = NO_OBSTACLES, crates = NO_CRATES }: RigOptions = {}
) => {
  const events: BattleEvent[] = []
  const held = heldRig()
  const guided = createGuided(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: wet ? terrain(() => 0, () => ({ type: TILE_WATER | 4 })) : terrain(() => 0),
      obstacles,
      crates,
      holds: held.holds,
      mines: { tread: () => false },
      random: () => roll,
      pose: { boneToWorld: (pig) => ({ x: pig.position.x, y: pig.position.y - HAND, z: pig.position.z }) },
      shells: () => []
    },
    (event) => events.push(event)
  )
  /** One exe frame. */
  const frame = (): void => held.step(() => guided.update(FRAME_SECONDS))
  const blasts = (): BattleEvent[] => events.filter((event) => event.kind === 'blasted')
  return { guided, events, frame, blasts }
}

/** The keys' axes as the steering set hands them over, the stick at rest —
 * a key is down exactly when its axis is off rest. */
const keys = (walk: number, turn: number): GuidedInput => ({
  walk,
  turn,
  walkKeys: walk !== 0 || turn !== 0,
  stick: STILL_STICK
})

/** No walk key down, the stick at (x, y). */
const stick = (x: number, y: number): GuidedInput => ({
  walk: 0,
  turn: 0,
  walkKeys: false,
  stick: [x, y, 0, 0]
})

/** Frames until it is gone, at most `limit`. */
const flyOut = (frame: () => void, live: () => boolean, limit: number): number => {
  let frames = 0
  while (live() && frames < limit) {
    frame()
    frames++
  }
  return frames
}

test('the row: kind 34, 249 a frame, seventy-five points over 2048, thirty seconds of fuse', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, row 34 at 0x4C2580 — speed 250, +0x04 2048,
  // +0x08 5200, +0x0C 9600, +0x18 750; the fuse's jitter is `rand & 7`.
  expect(GUIDED_KIND).toBe(34)
  expect([GUIDED_BLAST, GUIDED_FORCE, GUIDED_DAMAGE]).toEqual([2048, 5200, 9600])
  expect(GUIDED_DAMAGE / 128).toBe(75)
  expect([FUSE_FRAMES, FUSE_JITTER]).toEqual([750, 7])
  // exe: weapons/fire/gauge.md, 0x493EEC — the guns' charge 0xFFF, and
  // 250 · 0xFFF >> 12 rounds toward zero to 249 (weapons/missiles.md).
  expect(LAUNCH_SPEED).toBe(249)
  // exe: weapons/missiles.md, 0x49489D..0x4948DE — 0x40 a frame, 5.6°.
  expect(STEER).toBe(0x40)
})

test('unsteered it flies STRAIGHT at 249 a frame, along the aim and the heading', { tag: '@nodata' }, () => {
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  expect(guided.launch(pig, AIM_45)).toBe(true)
  // A second one while it is up is refused.
  expect(guided.launch(pig, AIM_45)).toBe(false)
  const start = guided.state().missile!
  expect([start.x, start.y, start.z]).toEqual([0, -HAND, 0])
  // exe: weapons/missiles.md, 0x431F00's arguments — the aim [pig+0x304] is
  // the pitch, the pig's yaw the yaw.
  expect(start.pitch).toBe(AIM_45)
  expect(start.yaw).toBe(yawOfHeading(pig.heading))
  let last = start
  for (let k = 0; k < 20; k++) {
    frame()
    const now = guided.state().missile!
    // exe: 0x436AAB — the velocity SET at [+0x8C] along its own angles every
    // frame: no gravity shows, no speed is lost.
    expect(Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z)).toBeCloseTo(LAUNCH_SPEED, 6)
    expect(now.pitch).toBe(AIM_45)
    // 45° up: as much up (y down) as along.
    expect(last.y - now.y).toBeCloseTo(Math.hypot(now.x - last.x, now.z - last.z), 6)
    last = now
  }
})

test('the walk keys fly it 0x40 a frame: UP noses it down, LEFT adds to the yaw', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x494888..0x4948E9 — bit 1 (up) pitches −0x40,
  // bit 2 (down) +0x40, bit 4 (left) yaws +0x40, bit 8 (right) −0x40.
  expect(padTurn(1, 0)).toEqual({ pitch: -0x40, yaw: 0 })
  expect(padTurn(-1, 0)).toEqual({ pitch: 0x40, yaw: 0 })
  expect(padTurn(0, -1)).toEqual({ pitch: 0, yaw: 0x40 })
  expect(padTurn(0, 1)).toEqual({ pitch: 0, yaw: -0x40 })
  expect(padTurn(0, 0)).toEqual({ pitch: 0, yaw: 0 })

  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  const yaw0 = guided.state().missile!.yaw
  guided.steer(keys(1, -1))
  for (let k = 1; k <= 4; k++) {
    frame()
    const now = guided.state().missile!
    expect(now.pitch).toBe(AIM_45 - k * STEER)
    expect(now.yaw).toBe((yaw0 + k * STEER) & 0xfff)
  }
  // Let go, and it holds the line it was turned onto.
  guided.steer(keys(0, 0))
  const held = guided.state().missile!
  frame()
  expect(guided.state().missile!.pitch).toBe(held.pitch)
  expect(guided.state().missile!.yaw).toBe(held.yaw)
})

// ——— #409: the order within a frame. The game logic runs first (0x47FB35)
// and the pad turns the angles there (0x494888..0x4948E9); then the world
// step (0x47FBD4) runs the physics (0x4A8945), which moves the missile by the
// velocity the LAST frame's state 4 set, and only then does state 4 set the
// velocity along the new angles (0x436AAB) (`weapons/fire/projectile-pose.md`
// § The order within a frame). ———

/** The unit vector `aim` sets the velocity along: pitch up-positive, yaw
 * forward `(cos a, sin a)` on game x and z, y down. */
const along = (pitch: number, yaw: number): { x: number; y: number; z: number } => {
  const p = (pitch * 2 * Math.PI) / 4096
  const a = (yaw * 2 * Math.PI) / 4096
  return { x: Math.cos(a) * Math.cos(p), y: -Math.sin(p), z: Math.sin(a) * Math.cos(p) }
}

/** One frame of an unobstructed missile: the way it moved over the frame, a
 * unit vector, and its angles after it. */
const stepOnce = (guided: ReturnType<typeof rig>['guided'], frame: () => void) => {
  const before = guided.state().missile!
  frame()
  const after = guided.state().missile!
  const moved = { x: after.x - before.x, y: after.y - before.y, z: after.z - before.z }
  const length = Math.hypot(moved.x, moved.y, moved.z)
  return {
    moved: { x: moved.x / length, y: moved.y / length, z: moved.z / length },
    length,
    after
  }
}

const expectAlong = (
  moved: { x: number; y: number; z: number },
  direction: { x: number; y: number; z: number }
): void => {
  expect(moved.x).toBeCloseTo(direction.x, 9)
  expect(moved.y).toBeCloseTo(direction.y, 9)
  expect(moved.z).toBeCloseTo(direction.z, 9)
}

test('#409 R1 a key pressed on frame n first turns the path on frame n + 1', { tag: '@nodata' }, () => {
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  // Straight for three frames.
  for (let k = 0; k < 3; k++) frame()
  const { pitch, yaw } = guided.state().missile!
  // LEFT, +0x40 on the yaw a frame (0x4948C7), pressed on frame n.
  guided.steer(keys(0, -1))
  const n = stepOnce(guided, frame)
  // exe: 0x494888 — the pad turns the angles in the game logic, first…
  expect(n.after.yaw).toBe((yaw + STEER) & 0xfff)
  // exe: 0x4A8930, 0x436A87 — …and the physics then moves it by the
  // velocity the last frame set, along the angles BEFORE the turn.
  expectAlong(n.moved, along(pitch, yaw))
  // exe: 0x436AAB — state 4 sets the velocity along the turned angles last.
  expectAlong(
    { x: n.after.vx / LAUNCH_SPEED, y: n.after.vy / LAUNCH_SPEED, z: n.after.vz / LAUNCH_SPEED },
    along(pitch, yaw + STEER)
  )
  // exe: the same — frame n + 1 moves along the angles frame n turned to.
  const next = stepOnce(guided, frame)
  expectAlong(next.moved, along(pitch, yaw + STEER))
  expect(next.after.yaw).toBe((yaw + 2 * STEER) & 0xfff)
  // UNCHANGED — exe: 0x436AAB, the speed [+0x8C] = 249 a frame.
  expect(n.length).toBeCloseTo(LAUNCH_SPEED, 6)
  expect(next.length).toBeCloseTo(LAUNCH_SPEED, 6)
})

test('#409 R1 a key let go on frame m: frame m still carries the last turn, straight from m + 1', { tag: '@nodata' }, () => {
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  frame()
  // UP held, −0x40 on the pitch a frame (0x49489D), for three frames.
  guided.steer(keys(1, 0))
  let last = stepOnce(guided, frame)
  for (let k = 0; k < 2; k++) last = stepOnce(guided, frame)
  const { pitch, yaw } = last.after
  // Let go on frame m: no turn (0x494888 tests the bits, none are down).
  guided.steer(keys(0, 0))
  const m = stepOnce(guided, frame)
  expect(m.after.pitch).toBe(pitch)
  // exe: 0x4A8930, 0x436A87 — frame m moves by the velocity frame m − 1 set,
  // along the angles of its turn: a turn on from frame m − 1's own movement.
  expectAlong(m.moved, along(pitch, yaw))
  expectAlong(last.moved, along(pitch + STEER, yaw))
  // exe: the same — from frame m + 1 the path is straight.
  const after = stepOnce(guided, frame)
  expectAlong(after.moved, m.moved)
})

test('#409 R2 what it reports it MOVED by is the velocity the frame before set', { tag: '@nodata' }, () => {
  // exe: weapons/fire/projectile-pose.md, 0x436163..0x436297 — the body is
  // turned to the frame's movement, which is the last frame's velocity
  // (0x4A8930) while state 4 has already set the new one (0x436AAB): the
  // draw turns the nose by `mx`, `my`, `mz` (lib/game/engine.ts).
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  // Before its first frame: the launch's velocity, which that frame moves it
  // by (the constructor, 0x43238E).
  const born = guided.state().missile!
  expect([born.mx, born.my, born.mz]).toEqual([born.vx, born.vy, born.vz])
  guided.steer(keys(0, 1))
  for (let k = 0; k < 3; k++) {
    const before = guided.state().missile!
    frame()
    const now = guided.state().missile!
    expect(now.mx).toBeCloseTo(now.x - before.x, 9)
    expect(now.my).toBeCloseTo(now.y - before.y, 9)
    expect(now.mz).toBeCloseTo(now.z - before.z, 9)
    expect([now.mx, now.my, now.mz]).toEqual([before.vx, before.vy, before.vz])
  }
})

test('#409 the fuse runs out after the frame has moved it, and it bursts one movement further on', { tag: '@nodata' }, () => {
  const [pig] = field({ x: 0, z: 0 })
  // Roll 0: the fuse is row +0x18's 750 and nothing more (0x43207A..0x432095).
  const { guided, frame, blasts } = rig([pig])
  // Level, so nothing but the fuse ends it.
  guided.launch(pig, 0)
  for (let k = 0; k < FUSE_FRAMES; k++) frame()
  const before = guided.state().missile!
  expect(before.timer).toBe(FUSE_FRAMES)
  // The frame the timer passes the fuse. exe: 0x4A8945 before 0x4A8982 — the
  // world step's physics moves it first; then the update counts the timer
  // (0x436944), state 4 sets the velocity (0x436AAB), and the fuse
  // (0x436AB0..0x436AC4) only sets state 6 and returns. The walk keeps it:
  // it deletes on `[+0x31]` (0x4A8985), which only state 6's own arm sets.
  frame()
  const fused = guided.state().missile!
  expect(fused.timer).toBe(FUSE_FRAMES + 1)
  expect(Math.hypot(fused.x - before.x, fused.y - before.y, fused.z - before.z)).toBeCloseTo(LAUNCH_SPEED, 6)
  expect(blasts()).toEqual([])
  // exe: 0x435BB3 — the hand-detonate turns state 6 away.
  expect(guided.detonate()).toBe(false)
  // The next frame. exe: 0x4A8945 — the physics moves it once more, by the
  // velocity the fuse's frame set; then the update's state 6 arm sets
  // `[+0x31]` (0x43614C, table 0x436DA0 entry 6) and the walk deletes it
  // (0x4A8985): its destructor bursts it where that move left it (0x433133).
  frame()
  expect(guided.live()).toBe(false)
  expect(blasts()).toHaveLength(1)
  const at = (blasts()[0] as { at: { x: number; y: number; z: number } }).at
  expect(at.x).toBeCloseTo(fused.x + fused.vx, 6)
  expect(at.y).toBeCloseTo(fused.y + fused.vy, 6)
  expect(at.z).toBeCloseTo(fused.z + fused.vz, 6)
  expect(Math.hypot(at.x - fused.x, at.y - fused.y, at.z - fused.z)).toBeCloseTo(LAUNCH_SPEED, 6)
})

test('R1 the stick turns it by half its bytes: +Y/2 on the pitch, −X/2 on the yaw', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, frontend/analog-input.md, 0x4947FB..0x494831 —
  // each byte halved, rounded toward zero; 0x494900..0x494915 the
  // pitch takes +Y/2, 0x494923..0x494938 the yaw −X/2.
  expect(stickTurn([127, 0, 0, 0])).toEqual({ pitch: 0, yaw: -63 })
  expect(stickTurn([-127, 0, 0, 0])).toEqual({ pitch: 0, yaw: 63 })
  expect(stickTurn([0, 127, 0, 0])).toEqual({ pitch: 63, yaw: 0 })
  expect(stickTurn([0, -127, 0, 0])).toEqual({ pitch: -63, yaw: 0 })
  // Toward zero, not down: −9 halves to −4.
  expect(stickTurn([9, -9, 0, 0])).toEqual({ pitch: -4, yaw: -4 })
  // As fast as a key at full push, give or take one: 63 against 0x40.
  expect(STEER - Math.abs(stickTurn([127, 127, 0, 0]).yaw)).toBe(1)
})

test('R1 the stick pushed fully right turns its yaw by −63 a frame, no key held', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x494923..0x494938 — Yaw(−X/2), X = 127 a full
  // push (frontend/analog-input.md, 0x45D9C3..0x45D9F5).
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  const start = guided.state().missile!
  guided.steer(stick(127, 0))
  for (let k = 1; k <= 3; k++) {
    frame()
    const now = guided.state().missile!
    expect(now.yaw).toBe((start.yaw - 63 * k) & 0xfff)
    expect(now.pitch).toBe(start.pitch)
  }
})

test('R1 the stick pulled fully back noses it up by 63 a frame, refused past straight up', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x494900..0x494915 — Pitch(+Y/2), Y = 127 the
  // stick pulled back; 0x435EB0 refuses a sum at or past 0x400, straight up.
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  const start = guided.state().missile!
  guided.steer(stick(0, 127))
  // 512 + 8 × 63 = 1016, the last step short of 1024 (0x400).
  for (let k = 1; k <= 8; k++) {
    frame()
    expect(guided.state().missile!.pitch).toBe(AIM_45 + 63 * k)
  }
  frame()
  frame()
  expect(guided.state().missile!.pitch).toBe(AIM_45 + 63 * 8)
  expect(guided.state().missile!.yaw).toBe(start.yaw)
})

test('R1 the stick at rest in its dead centre turns nothing', { tag: '@nodata' }, () => {
  // exe: frontend/analog-input.md, 0x45D953..0x45D981 — strictly inside
  // ±2048 an axis is 0; weapons/missiles.md, 0x4948FB, 0x49491A — a byte of 0
  // turns nothing.
  const rest: StickBytes = readStick(2000, -2000, false).bytes
  expect(stickTurn(rest)).toEqual({ pitch: 0, yaw: 0 })
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  const start = guided.state().missile!
  guided.steer({ walk: 0, turn: 0, walkKeys: false, stick: rest })
  for (let k = 0; k < 5; k++) frame()
  expect(guided.state().missile!.pitch).toBe(start.pitch)
  expect(guided.state().missile!.yaw).toBe(start.yaw)
})

test('R1 while a walk key is down the stick is not read — a cancelling pair included', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x4948EE — with any of the four direction bits
  // of the input word down, the handler returns before the stick.
  const full: StickBytes = [127, 127, 0, 0]
  // UP held, the stick full right and back: only UP's −0x40 on the pitch
  // (0x49489D).
  expect(flyTurn({ walk: 1, turn: 0, walkKeys: true, stick: full })).toEqual({ pitch: -STEER, yaw: 0 })
  // Both of a pair down: the keys do nothing (0x494890..0x494897,
  // 0x4948B4..0x4948BB) and the stick is still not read.
  expect(flyTurn({ walk: 0, turn: 0, walkKeys: true, stick: full })).toEqual({ pitch: 0, yaw: 0 })
  // Let go, and the stick is read.
  expect(flyTurn({ walk: 0, turn: 0, walkKeys: false, stick: full })).toEqual({ pitch: 63, yaw: -63 })

  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  const start = guided.state().missile!
  guided.steer({ walk: 0, turn: -1, walkKeys: true, stick: full })
  frame()
  expect(guided.state().missile!.yaw).toBe((start.yaw + STEER) & 0xfff)
  expect(guided.state().missile!.pitch).toBe(start.pitch)

  // The steering set hands over whether a key is down, which the axes lose
  // when a pair cancels (lib/game/controls.ts).
  const pair: Held = {
    walk: 0,
    turn: 0,
    walkKeys: true,
    pairs: { walk: false, turn: true },
    stick: STILL_STICK,
    aim: 0,
    sighting: false,
    idle: false,
    firing: false,
    fired: false
  }
  expect(readControls('steering', pair).walkKeys).toBe(true)
  // …and only it: no other set reads the stick through this.
  expect(readControls('battle', pair).walkKeys).toBe(false)
})

test('R1 the battle hands the missile this pass\'s stick bytes', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x4947FB — the handler reads `[game+0x444]`,
  // this pass's bytes, not last pass's `[game+0x44C]`
  // (frontend/analog-input.md).
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  const start = guided.state().missile!
  const pair = stillPair()
  passStick(pair, [127, 0, 0, 0])
  passStick(pair, [-127, 0, 0, 0])
  steerMissile({ guided, intent: { walk: 0, turn: 0, walkKeys: false, pairs: NO_PAIRS, aim: 0, sighting: false }, stick: pair })
  frame()
  expect(guided.state().missile!.yaw).toBe((start.yaw + 63) & 0xfff)
})

test('the nose never goes vertical: the turn that would take it there is refused', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x435EB0 — the sum is stored when it is past
  // 0xC00 or under 0x400, and the old pitch kept inside 0x400..0xC00.
  expect(pitchBy(0x380, 0x40)).toBe(0x3c0)
  expect(pitchBy(0x3c0, 0x40)).toBe(0x3c0)
  expect(pitchBy(0xc40, -0x40)).toBe(0xc40)
  expect(pitchBy(0xc80, -0x40)).toBe(0xc40)
  // …and it is tested before it is wrapped: through level both ways.
  expect(pitchBy(0x10, -0x40)).toBe(0xfd0)
  expect(pitchBy(0xff0, 0x40)).toBe(0x30)
  // exe: 0x435EF0 — the yaw is free, wrapped.
  expect(yawBy(0xfe0, 0x40)).toBe(0x20)
  expect(yawBy(0x20, -0x40)).toBe(0xfe0)
})

test('it goes off by itself after 750 frames — and up to seven more', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x436AB0 — state 6 once the timer is past
  // [+0xB8], row +0x18 plus `rand & 7`: on frame fuse + 1. The update after
  // that finishes it — state 6's arm sets `[+0x31]` (0x43614C) and the walk
  // deletes it (0x4A8985) — so it is gone on frame fuse + 2.
  for (const [roll, jitter] of [
    [0, 0],
    [0.999, FUSE_JITTER]
  ]) {
    const [pig] = field({ x: 0, z: 0 })
    const { guided, frame, blasts } = rig([pig], { roll })
    guided.launch(pig, AIM_45)
    const frames = flyOut(frame, () => guided.live(), 2000)
    expect(frames).toBe(FUSE_FRAMES + jitter + 2)
    // exe: 0x433133 — effect 0x48.
    expect(blasts()).toEqual([expect.objectContaining({ effect: GUIDED_EFFECT_ID })])
  }
})

test('a second FIRE blows it up where it is, from its first frame', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x494839 → 0x435B90 — row 34's +0x1D is 1, and
  // state 4 passes the entry's 0-and-6 test from the start.
  const pigs = field({ x: 0, z: 0 }, { x: 0, z: 600 })
  const [pig, near] = pigs
  const { guided, frame, events, blasts } = rig(pigs)
  expect(guided.detonate()).toBe(false)
  guided.launch(pig, AIM_45)
  frame()
  const at = guided.state().missile!
  expect(guided.detonate()).toBe(true)
  expect(guided.live()).toBe(false)
  expect(blasts()).toEqual([
    // exe: weapons/missiles.md, 0x433133 — its row's radius and force ride
    // out with it, the phantom's (lib/game/blastSweep.ts); where it is, made
    // whole (0x432862..0x4328A8, lib/game/burstPoint.ts).
    { kind: 'blasted', at: burstPoint(at), effect: GUIDED_EFFECT_ID, radius: GUIDED_BLAST, force: GUIDED_FORCE }
  ])
  // …and its destructor's end is told, for the scorch: kind 34 and row +0x0C, 75
  // points of 128 (effects/blast-scorch.md § Kind by kind, 0x435A16).
  expect(events.filter((event) => event.kind === 'detonated')).toEqual([
    { kind: 'detonated', at: burstPoint(at), projectile: 34, damage: 9600 }
  ])
  // …and it HURTS: the burst's falloff, a pig a few hundred off taking some
  // of the seventy-five.
  const hurt = events.filter((event) => event.kind === 'damaged' && event.pig === near.id)
  expect(hurt).toHaveLength(1)
})

test('flown into the ground it goes off; into water it goes out', { tag: '@nodata' }, () => {
  for (const wet of [false, true]) {
    const [pig] = field({ x: 0, z: 0 })
    const { guided, frame, events, blasts } = rig([pig], { wet })
    guided.launch(pig, AIM_45)
    // Nose it down, hard.
    guided.steer(keys(1, 0))
    flyOut(frame, () => guided.live(), 200)
    expect(guided.live()).toBe(false)
    if (wet) {
      // exe: weapons/missiles.md, 0x437CC2 — a2 3 douses whatever the speed.
      expect(blasts()).toEqual([])
      expect(events.some((event) => event.kind === 'doused')).toBe(true)
      // exe: 0x437CF3 — FT_WATER, and no other sound of the contact (#1252).
      expect(waterSounds(events)).toEqual(['FT_WATER'])
    } else {
      // exe: 0x437F37 — a2 3 sets state 6 on any landscape contact.
      expect(blasts()).toHaveLength(1)
      expect((blasts()[0] as { at: { y: number } }).at.y).toBeCloseTo(0, 6)
    }
  }
})

test('it goes off on the pig it meets — but not on its firer at launch', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x438481 — a2 3 sets state 6 on any body; the
  // firer's body is out of the world for its ten-frame hold (0x47A241).
  // Fired level along the firer's own heading (z), straight at a pig 2000 on.
  const pigs = field({ x: 0, z: 0 }, { x: 0, z: 2000 })
  const [pig, target] = pigs
  // Bodies whose origin is the hand's height, so the level shot meets the
  // target's square on.
  for (const one of pigs) one.body = { ...one.body, footOffset: HAND }
  const { guided, frame, blasts } = rig(pigs)
  guided.launch(pig, 0)
  // Born inside its firer's body, and not set off by it.
  frame()
  expect(guided.live()).toBe(true)
  const frames = flyOut(frame, () => guided.live(), 40)
  expect(blasts()).toHaveLength(1)
  const at = (blasts()[0] as { at: { z: number } }).at
  // At the target's body, not past it.
  expect(Math.abs(at.z - target.position.z)).toBeLessThan(120)
  expect(frames).toBeLessThan(10)
})

test('the press ARMS like a gun, the launch is at the end of the fuse, and a press in flight blows it', { tag: '@nodata' }, () => {
  // exe: weapons/fire/gauge.md, 0x493EEC — 16 goes through `Pig::Fire` with
  // the guns' full charge: the battle cry and the ten-frame fuse first, the
  // fire arm 0x47AB08 at its end (weapons/missiles.md).
  const [pig] = field({ x: 0, z: 0 })
  pig.holding = SKILL.GUIDED_MISSILE
  const launched: [Pig, number][] = []
  let barks = 0
  let up = false
  let blown = 0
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
    jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
    guided: {
      launch: (who, aim) => {
        launched.push([who, aim])
        up = true
        return true
      },
      detonate: () => {
        blown++
        up = false
        return true
      },
      live: () => up
    },
    sights: { refuse: () => {}, angle: () => AIM_45 } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {
      barks++
    }
  }
  const attack = createAttack(parts)
  attack.press()
  expect(attack.begin(pig, SKILL.GUIDED_MISSILE)).toBe('used')
  expect(barks).toBe(1)
  expect(launched).toEqual([])
  for (let k = 0; k < 40 && launched.length === 0; k++) attack.update(FRAME_SECONDS / 2, pig, SKILL.GUIDED_MISSILE)
  expect(launched).toEqual([[pig, AIM_45]])
  // The shot is not over while it flies, so the turn's clock stands.
  expect(attack.settled()).toBe(false)
  // …and the next press is the hand-detonate, not a fresh use.
  attack.press()
  expect(attack.begin(pig, SKILL.GUIDED_MISSILE)).toBe('none')
  expect(blown).toBe(1)
  expect(attack.settled()).toBe(true)
  // The real ladder's door, and it spends the turn like any gun.
  expect(press(0, SKILL.GUIDED_MISSILE)).toBe('missile')
  expect(endsTurn(SKILL.GUIDED_MISSILE)).toBe(true)
})

test('while it flies the walk keys are its own control set, and FIRE still answers', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x494829 — the input handler steers the parked
  // shot and runs none of the pig's own controls.
  const situation: Situation = {
    ending: false,
    pregame: false,
    dropping: false,
    missing: false,
    watching: false,
    starting: false,
    selecting: false,
    inventory: false,
    locked: true,
    charging: false,
    steering: true,
    armed: false,
    looking: false,
    sighting: false,
    downBarrel: false
  }
  expect(modeOf(situation)).toBe('steering')
  const held: Held = {
    walk: 1,
    turn: -1,
    walkKeys: true,
    pairs: NO_PAIRS,
    stick: STILL_STICK,
    aim: 1,
    sighting: true,
    idle: false,
    firing: true,
    fired: true
  }
  expect(readControls('steering', held)).toEqual({
    walk: 1,
    turn: -1,
    walkKeys: true,
    pairs: NO_PAIRS,
    aim: 0,
    sighting: false,
    firing: true,
    fired: true
  })
})

test('it leaves with the ROCKET sample a tenth higher', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, the fire arm 0x47AB08 — Sound::Play(0x2C, 100,
  // 110), index 44 of Audio/sfxday.srl, L_ROC.
  expect(BARREL_SOUND[SKILL.GUIDED_MISSILE]).toBe('guided')
  expect(BATTLE_SOUNDS.guided).toEqual({ sound: 'L_ROC', volume: 100, pitch: 110, place: Place.World })
})

// ——— What it MEETS besides the ground: both contact handlers ask only the
// row's a2 of 3 (`weapons/missiles.md` § Meeting the ground, a body or a
// blast: 0x437F37, 0x438481), and kind 34 is in state 4 for its whole
// flight. ———

/** Where an unsteered missile fired at 45° from a pig at the origin is
 * after each frame, nothing in its way: entry k is after frame k + 1. */
const flight = (frames: number): { x: number; y: number; z: number }[] => {
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame } = rig([pig])
  guided.launch(pig, AIM_45)
  const at: { x: number; y: number; z: number }[] = []
  for (let k = 0; k < frames; k++) {
    frame()
    const one = guided.state().missile
    if (one === null) throw new Error(`the twin missile ended on frame ${k + 1}`)
    at.push({ x: one.x, y: one.y, z: one.z })
  }
  return at
}

/** Stand `pig` with its body's centre at `at` (a body with no art has its
 * origin at its feet, lib/game/body.ts). */
const standAt = (pig: Pig, at: { x: number; y: number; z: number }): void => {
  pig.position = { x: at.x, y: at.y + pig.body.footOffset, z: at.z }
}

/** The frame the specs below put something in its way on: well past the
 * launch hold, well short of the ground. */
const MEET = 15

test('R1 a box — a building, a vehicle, a prop — bursts it', { tag: '@nodata' }, () => {
  const on = flight(MEET)[MEET - 1]
  // A wall across the flight, just short of where it is on that frame.
  const wall = on.z - 100
  const [pig] = field({ x: 0, z: 0 })
  const across = block(1, { x: [-3000, 3000], y: [-9000, 9000], z: [wall, wall + 6000] })
  const { guided, frame, blasts } = rig([pig], { obstacles: fieldOf(across) })
  guided.launch(pig, AIM_45)
  // exe: weapons/missiles.md, 0x4382EB → 0x438330 → 0x438462 → 0x438481 —
  // any body that is not a pig, a projectile or an effect.
  expect(flyOut(frame, () => guided.live(), 60)).toBe(MEET)
  expect(blasts()).toEqual([expect.objectContaining({ effect: GUIDED_EFFECT_ID })])
})

test('R1 a crate bursts it, and the crate is told it was touched', { tag: '@nodata' }, () => {
  const on = flight(MEET)[MEET - 1]
  const CRATE = 7
  // Its near corner is just short of where the missile is on that frame, 20 to
  // the side of its line: the missile's box of 64 (0x43225C) reaches it.
  const { contact, told: touched } = cratesOf([
    crateIn(CRATE, { x: [on.x + 20, on.x + 148], y: [on.y - 64, on.y + 64], z: [on.z - 20, on.z + 108] })
  ])
  const [pig] = field({ x: 0, z: 0 })
  const { guided, frame, blasts } = rig([pig], { crates: contact })
  guided.launch(pig, AIM_45)
  // exe: 0x4382EB → 0x438462 → 0x438481 for the missile (a crate is type
  // 0x135B); the pickup class's own slot 0x4664F0 for the crate, which drops
  // if it is still under its canopy (0x4665B1..0x46664E).
  expect(flyOut(frame, () => guided.live(), 60)).toBe(MEET)
  expect(blasts()).toHaveLength(1)
  expect(touched).toEqual([CRATE])
})

test('R1 the pig it bursts on takes the blast, and nothing from the touch', { tag: '@nodata' }, () => {
  const on = flight(MEET)[MEET - 1]
  const pigs = field({ x: 0, z: 0 }, { x: -9000, z: -9000 })
  const [pig, other] = pigs
  standAt(other, on)
  const { guided, frame, blasts, events } = rig(pigs)
  guided.launch(pig, AIM_45)
  // exe: 0x4382D6 → 0x438462 → 0x438481 — a pig is type 0x1357.
  expect(flyOut(frame, () => guided.live(), 60)).toBe(MEET)
  expect(blasts()).toHaveLength(1)
  // exe: 0x478735..0x478756 — `Pig::HitByProjectile` turns kind 0x22 away,
  // so the touch gives nothing: all the pig takes is the blast's, inside its
  // core the whole seventy-five, 9600 / 128 (0x433133, row 34 +0x0C).
  const took = events.flatMap((event) => (event.kind === 'damaged' && event.pig === other.id ? [event.amount] : []))
  expect(took).toEqual([GUIDED_DAMAGE / 128])
})

test('R3 its firer is no body to it for exactly the ten-frame launch hold', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md § The fire arms, the common shape — 16's arm
  // writes 0x0A to the firer's hold (0x47AB14) and takes its body out of the
  // world (0x47AB1E).
  expect(LAUNCH_HOLD).toBe(10)
  const at = flight(LAUNCH_HOLD + 1)
  const last = at[LAUNCH_HOLD - 1]
  const after = at[LAUNCH_HOLD]

  // On the hold's last frame it flies through its firer…
  {
    const pigs = field({ x: 0, z: 0 })
    const [pig] = pigs
    const { guided, frame, blasts } = rig(pigs)
    guided.launch(pig, AIM_45)
    standAt(pig, last)
    for (let k = 0; k < LAUNCH_HOLD; k++) frame()
    expect(guided.live()).toBe(true)
    expect(blasts()).toEqual([])
  }
  // …which any other pig there would have burst it on…
  {
    const pigs = field({ x: 0, z: 0 }, { x: -9000, z: -9000 })
    const [pig, other] = pigs
    standAt(other, last)
    const { guided, frame, blasts } = rig(pigs)
    guided.launch(pig, AIM_45)
    expect(flyOut(frame, () => guided.live(), 60)).toBe(LAUNCH_HOLD)
    expect(blasts()).toHaveLength(1)
  }
  // …and on the frame after it, its firer is a pig like any other.
  {
    const pigs = field({ x: 0, z: 0 })
    const [pig] = pigs
    const { guided, frame, blasts } = rig(pigs)
    guided.launch(pig, AIM_45)
    standAt(pig, after)
    expect(flyOut(frame, () => guided.live(), 60)).toBe(LAUNCH_HOLD + 1)
    expect(blasts()).toHaveLength(1)
  }
})
