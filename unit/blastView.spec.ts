// PHASE 002 (domain) — CAMERA MODE 2 AFTER A BLAST: it holds where it stood,
// follows the fastest thrown pig, moves on or freezes, and the aim-view key
// turns it while it waits. Pure, no Electron. lib/game/blastView.ts,
// lib/game/blastCamera.ts.
//
// Every number is the disasm repo's `weapons/fire/follow-camera.md`: the
// handler 0x4A1320..0x4A19DA, the picker 0x4A0250, the re-pick test 0x4A0320,
// the probe 0x4A0030, the hand slots 0x49F3B0 / 0x49F430 and the sights
// input's mode-2 arm 0x49647C. The view's frame is the exe's: x and z the
// ground, y height up; yaw 0 looks along +x and 0x400 along +z; the pitch is
// above level, `(pitch + 0x400) & 0xFFF` = 0x400 level, 0x100 67.5° down.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { CLOCK_TICK, createBlastCamera } from '../src/lib/game/blastCamera'
import {
  EMPTY_SLOTS,
  SubjectKind,
  SUICIDE_REACH,
  lookByHand,
  openBlastView,
  pickPig,
  stepBlastView
} from '../src/lib/game/blastView'
import type { BlastPig, BlastView } from '../src/lib/game/blastView'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { GroundAt, Spot } from '../src/lib/game/pressCamera'
import { pressHoldSeconds } from '../src/lib/game/pressView'
import { SKILL } from '../src/lib/game/skills'
import { STILL_STICK } from '../src/lib/game/stick'
import { bearingPitch, turn } from '../src/lib/game/targetView'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

const flat: GroundAt = () => 0
/** Ground far below, so the clearance never lifts the camera. */
const deep: GroundAt = () => -20000

const pig = (id: Pig['id'], at: Spot, over: Partial<BlastPig> = {}): BlastPig => ({
  id,
  at,
  awake: false,
  moved: 0,
  speed: 0,
  gone: false,
  walkingHome: false,
  ...over
})

/** A mode-2 view past its first frame, standing at `camera`. */
const viewAt = (camera: Spot, over: Partial<BlastView> = {}): BlastView => ({
  camera,
  yaw: 0,
  pitch: 0,
  subject: null,
  followed: null,
  entered: true,
  turning: false,
  held: false,
  heldAt: 0,
  since: 0,
  clock: 0,
  leftover: { yaw: 0, pitch: 0 },
  memo: 0,
  reach: 7500 + (SUICIDE_REACH - 7500),
  ...over
})

/** One exe frame: the battle clock's four hundredths, then the handler. */
const frame = (view: BlastView, pigs: BlastPig[], ground: GroundAt = flat): void => {
  view.clock += CLOCK_TICK
  stepBlastView(view, pigs, ground)
}

const NO_PAD = { up: false, down: false, left: false, right: false }

test('the battle clock runs four hundredths a frame', { tag: '@nodata' }, () => {
  // exe: scale/frame-rate.md § The battle clock — `[0x520878]` is real time in
  // hundredths (0x47FAD6), and a frame is 40 ms (0x48F02B).
  expect(CLOCK_TICK).toBe(4)
})

test('R1: with nobody thrown the camera does not cut or pull back: it holds where it stood', { tag: '@nodata' }, () => {
  // exe: weapons/fire/follow-camera.md — the arm hands the camera the blast's
  // effect, not a pig (0x47CC4D), which the entry latch drops (0x4A1452 →
  // 0x49EC45); with none followed the turning returns before it writes a
  // thing (0x4A19D3), so the camera stays where mode 0x10 left it.
  const camera = { x: 0, y: 768, z: -1450 }
  const view = openBlastView(camera, { yaw: 0x400, pitch: 0xf80 }, { kind: SubjectKind.Thing }, [pig(1, { x: 0, y: 0, z: 0 })], flat, SUICIDE_REACH, EMPTY_SLOTS)
  for (let k = 0; k < 200; k++) frame(view, [pig(1, { x: 0, y: 0, z: 0 })])
  expect(view.camera).toEqual(camera)
  expect(view.yaw).toBe(0x400)
  expect(view.pitch).toBe(0xf80)
  expect(view.followed).toBeNull()
})

test('R1: the blast takes the camera close and low behind where the pig stood', { tag: '@nodata' }, () => {
  // exe: weapons/fire/follow-camera.md, weapons/fire/press-camera.md — the
  // press view, mode 0x10, has the camera for the fuse and clip 81, settling
  // 1450 out and 768 up behind the pig, 113° round (§ Where it settles); the
  // suicide's arm then asks for mode 2 (0x47CC67), which keeps it there.
  const game = new Game({ players: [{ name: 'A', pigNames: ['sapper'] }], spawns: [{ x: 0, z: 0, heading: 0 }] })
  const [sapper] = game.players[0].pigs
  const camera = createBlastCamera({
    pigs: () => [sapper],
    height: () => 0,
    surface: () => 0,
    aloft: () => false,
    lastMove: () => 0,
    motion: () => ({ vx: 0, vy: 0, vz: 0 }),
    walkingHome: () => false,
    inside: () => false,
    pressCut: () => null
  })
  expect(camera.open()).toBe(false)
  camera.blast(sapper)
  expect(camera.open()).toBe(true)
  const pose = camera.pose()
  expect(pose).not.toBeNull()
  if (pose === null) return
  const out = Math.hypot(pose.camera.x - sapper.position.x, pose.camera.z - sapper.position.z)
  expect(Math.abs(out - 1450)).toBeLessThan(40)
  expect(Math.abs(pose.camera.y - 768)).toBeLessThan(40)
  // Behind the pig's facing (+z at heading 0): the camera is on the −z side.
  expect(pose.camera.z).toBeLessThan(0)
  // …and a second's frames later, nobody thrown, it has not moved.
  camera.update(1, { sighting: false, walk: 0, turn: 0, walkKeys: false, stick: STILL_STICK })
  expect(camera.pose()).toEqual(pose)
  camera.reset()
  expect(camera.pose()).toBeNull()
})

/** How far a drawn pig's model origin, its hip, is over its feet (measured in
 * the battle; lib/game/body.ts). */
const HIP = 133.5

/** The suicide's camera on a pig standing at the origin on flat open ground,
 * with a model's own height. */
const suicide = (): { sapper: Pig; pose: { camera: Spot; yaw: number; pitch: number } } => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['sapper'] }],
    spawns: [{ x: 0, z: 0, heading: 0, body: { footOffset: HIP } }]
  })
  const [sapper] = game.players[0].pigs
  const camera = createBlastCamera({
    pigs: () => [sapper],
    height: () => 0,
    surface: () => 0,
    aloft: () => false,
    lastMove: () => 0,
    motion: () => ({ vx: 0, vy: 0, vz: 0 }),
    walkingHome: () => false,
    inside: () => false,
    pressCut: () => null
  })
  camera.blast(sapper)
  const pose = camera.pose()
  if (pose === null) throw new Error('mode 2 did not open')
  return { sapper, pose }
}

test('#1425 R1: the blast takes the camera looking at the middle of the pig, as the press view does', { tag: '@nodata' }, () => {
  const { pose } = suicide()
  // exe: weapons/fire/press-camera.md § The press's branch, steps 1 and 2 — the
  // press view looks at the subject's body, 160 over the ground a pig stands on
  // (0x479860, 0x479897), and mode 2 takes the yaw and the pitch it left
  // (weapons/fire/follow-camera.md, 0x4A139B, 0x4A13A1).
  const middle = bearingPitch(pose.camera, { x: 0, y: 160, z: 0 })
  // Within a 4096th: the look is taken off a camera not yet made whole.
  expect(Math.abs(pose.yaw - middle.yaw)).toBeLessThan(2)
  expect(Math.abs(pose.pitch - middle.pitch)).toBeLessThan(2)
})

test('#1425 R1: the picture does not jump when the press view hands over to the blast', { tag: '@nodata' }, () => {
  const { sapper, pose } = suicide()
  const lens = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const chase = createChase(lens, terrain(() => 0))
  // The drawn press view, gliding for the fuse and the clip from where the
  // weapon-in-hand view on the blade row stands…
  chase.follow({ ...sapper.position, heading: sapper.heading, swimming: false }, -HIP, 0, null, 'blade')
  const frames = Math.round(pressHoldSeconds(SKILL.SUICIDE) / FRAME_SECONDS)
  for (let at = 0; at < frames; at++) chase.press(sapper.position, sapper.heading, false, FRAME_SECONDS)
  const pressed = { at: lens.position.clone(), facing: lens.getWorldDirection(new THREE.Vector3()) }
  // …and then the lens where mode 2 opens.
  chase.target(pose, FRAME_SECONDS)
  const facing = lens.getWorldDirection(new THREE.Vector3())
  // exe: weapons/suicide.md, 0x47CC67 — `SetMode(2, 0)` moves nothing: the lens
  // stays, within the press view's own 20 of rest (0x4A0C68)…
  expect(lens.position.distanceTo(pressed.at)).toBeLessThan(20)
  // …and looks the same way. What is left of the look above the pig, 3 of the
  // 4096 (0x4A0DC7..0x4A0DF1), is 0.26°; the hip is 1° under the middle.
  const turned = THREE.MathUtils.radToDeg(facing.angleTo(pressed.facing))
  expect(turned).toBeLessThan(0.5)
})

test('R2: the pig followed is the one flying fastest, of either side; one walking home beats them all', { tag: '@nodata' }, () => {
  // exe: weapons/fire/follow-camera.md § The picker, 0x4A0250 — an awake body
  // (0x4A029F) that moved furthest, strictly (0x4A02C4), not state 8
  // (0x4A02BD); a pig not awake in state 2 wins (0x4A02DC, 0x4A02FA).
  const at = { x: 0, y: 0, z: 0 }
  const view = viewAt(at)
  pickPig(view, [
    pig(1, at, { awake: true, moved: 100 }),
    pig(2, at, { awake: true, moved: 400 }),
    pig(3, at, { awake: true, moved: 900, gone: true }),
    pig(4, at, { awake: true, moved: 50 })
  ])
  expect(view.followed).toBe(2)
  // The first of equals.
  pickPig(view, [pig(1, at, { awake: true, moved: 400 }), pig(2, at, { awake: true, moved: 400 })])
  expect(view.followed).toBe(1)
  // A pig that has not moved is not picked: best starts at 0.
  pickPig(view, [pig(1, at, { awake: true, moved: 0 })])
  expect(view.followed).toBeNull()
  pickPig(view, [pig(1, at, { awake: true, moved: 900 }), pig(2, at, { walkingHome: true })])
  expect(view.followed).toBe(2)
})

test('R2: the view swings a sixth of the remaining turn a frame, the short way round', { tag: '@nodata' }, () => {
  // exe: 0x4A17A6..0x4A1821 — the gap times 0.166667 (0x4BD6C0) or −0.166667
  // (0x4BD6A8), truncated, wrapping at ±0x800.
  const pigs = [pig(1, { x: 0, y: 1000, z: 5000 })]
  const view = viewAt({ x: 0, y: 1000, z: 0 }, { followed: 1, turning: true })
  frame(view, pigs)
  // Bearing 0x400, from 0: a sixth, truncated.
  expect(view.yaw).toBe(Math.trunc(0x400 * 0.166667))
  // Level on level: the pitch is not touched.
  expect(view.pitch).toBe(0)
  const behind = viewAt({ x: 0, y: 1000, z: 0 }, { yaw: 0xf00, followed: 1, turning: true })
  // Bearing 0x400 from 0xF00 is 0x500 the short way, up through 0xFFF.
  frame(behind, pigs)
  expect(behind.yaw).toBe(turn(0xf00 + Math.trunc(0x500 * 0.166667)))
  // And it keeps closing, until a sixth of what is left truncates to nothing:
  // within 5 — of 0x3FF, what 0x44E8A0 makes of a quarter turn (0x4BC720).
  for (let k = 0; k < 60; k++) frame(behind, pigs)
  expect(Math.abs(behind.yaw - 0x3ff)).toBeLessThan(6)
})

test('R2: it glides only past 7000 on the flat, a ninth of the extra a frame', { tag: '@nodata' }, () => {
  // exe: 0x4A1538 `sub eax, 0x1B58`, 0x4A154D the share 0.111111 (0x4BD6B0),
  // along the bearing to the pig (0x4A1578..0x4A15B9).
  const near = viewAt({ x: 0, y: 0, z: 0 }, { followed: 1 })
  frame(near, [pig(1, { x: 7000, y: 0, z: 0 })], deep)
  expect(near.camera).toEqual({ x: 0, y: 0, z: 0 })
  const far = viewAt({ x: 0, y: 0, z: 0 }, { followed: 1 })
  frame(far, [pig(1, { x: 7900, y: 0, z: 0 })], deep)
  expect(far.camera).toEqual({ x: Math.trunc(900 * 0.111111), y: 0, z: 0 })
})

test('R2: it rises or sinks only past 3072 in height, a ninth of the extra a frame', { tag: '@nodata' }, () => {
  // exe: 0x4A15C3 `sub eax, 0xC00`; up by 0.111111 (0x4BD6B0, 0x4A15F0),
  // down by −0.111111 (0x4BD6B8, 0x4A15DD).
  const level = viewAt({ x: 0, y: 0, z: 0 }, { followed: 1 })
  frame(level, [pig(1, { x: 5000, y: 3072, z: 0 })], deep)
  expect(level.camera.y).toBe(0)
  const below = viewAt({ x: 0, y: 0, z: 0 }, { followed: 1 })
  frame(below, [pig(1, { x: 5000, y: 3972, z: 0 })], deep)
  expect(below.camera.y).toBe(Math.trunc(900 * 0.111111))
  const above = viewAt({ x: 0, y: 3972, z: 0 }, { followed: 1 })
  frame(above, [pig(1, { x: 5000, y: 0, z: 0 })], deep)
  expect(above.camera.y).toBe(3972 + Math.trunc(900 * -0.111111))
})

test('R2: never under 768 above the ground, which is sampled only inside ±15000', { tag: '@nodata' }, () => {
  // exe: 0x4A18B6 `ground + 0x300`; the bounds 0x3A98 / 0xC568 (0x4A187C).
  const hill: GroundAt = () => 1000
  const view = viewAt({ x: 0, y: 500, z: 0 })
  frame(view, [], hill)
  expect(view.camera.y).toBe(1768)
  const edge = viewAt({ x: 15000, y: 500, z: 0 })
  frame(edge, [], hill)
  expect(edge.camera.y).toBe(500)
})

test('R2: never more than 67.5° down', { tag: '@nodata' }, () => {
  // exe: 0x4A1828 — below 0x100 in the `+0x400` frame the pitch is set to
  // 0xD00 (0x4A1830).
  const pigs = [pig(1, { x: 10, y: 0, z: 0 })]
  const view = viewAt({ x: 0, y: 5000, z: 0 }, { followed: 1, turning: true })
  let steepest = 0x400
  for (let k = 0; k < 60; k++) {
    frame(view, pigs)
    steepest = Math.min(steepest, turn(view.pitch + 0x400))
  }
  expect(steepest).toBe(0x100)
  expect(view.pitch).toBe(0xd00)
})

test('R2: ground rising between it and the pig makes it climb round the pig', { tag: '@nodata' }, () => {
  // exe: weapons/fire/follow-camera.md § The probe, 0x4A0030 — the steepest
  // look down onto the pig from rising ground on the camera's side within
  // 4000 (0x4A0079); steeper than the camera's own, it swings round the pig
  // a sixth of the gap (0x4A1916, 0x44E800), keeping its distance.
  const hill: GroundAt = (x) => (x < -1000 && x > -3000 ? 2000 : 0)
  const pigs = [pig(1, { x: 0, y: 0, z: 0 })]
  const view = viewAt({ x: -4000, y: 800, z: 0 }, { pitch: turn(-0x33), followed: 1, turning: true })
  const before = Math.hypot(view.camera.x, view.camera.y)
  frame(view, pigs, hill)
  expect(view.camera.y).toBeGreaterThan(800)
  expect(Math.abs(Math.hypot(view.camera.x, view.camera.y) - before)).toBeLessThan(3)
})

test('R3: a pig that has nearly stopped is let go only past three seconds after the blast', { tag: '@nodata' }, () => {
  // exe: weapons/fire/follow-camera.md § The re-pick test, 0x4A0320 — under
  // 50 a frame (0x4A034C) with more than 300 hundredths since the follow
  // started (0x4A0360, `[0x537F94]` stamped by the arm 0x49F8FD).
  const at = { x: 0, y: 0, z: 0 }
  const pigs = [pig(1, { x: 3000, y: 0, z: 0 }, { awake: true, moved: 4, speed: 10 }), pig(2, { x: 0, y: 0, z: 3000 }, { awake: true, moved: 1 })]
  const view = viewAt(at, { followed: 1 })
  // 75 frames are 300 hundredths: not yet past.
  for (let k = 0; k < 75; k++) frame(view, pigs, deep)
  expect(view.followed).toBe(1)
  frame(view, pigs, deep)
  // The picker: pig 1 moved more, and is picked again — a slow pig still the
  // fastest flyer keeps the camera, and the wait starts over.
  expect(view.followed).toBe(1)
  expect(view.since).toBe(76 * CLOCK_TICK)
  // A faster one takes it at the next look.
  pigs[1].moved = 900
  for (let k = 0; k < 76; k++) frame(view, pigs, deep)
  expect(view.followed).toBe(2)
})

test('R3: a pig gone is let go at once, for the next fastest flyer', { tag: '@nodata' }, () => {
  // exe: 0x4A033A — state 8 re-picks, with no wait.
  const pigs = [pig(1, { x: 3000, y: 0, z: 0 }, { gone: true, awake: true }), pig(2, { x: 0, y: 0, z: 3000 }, { awake: true, moved: 9 })]
  const view = viewAt({ x: 0, y: 0, z: 0 }, { followed: 1 })
  frame(view, pigs, deep)
  expect(view.followed).toBe(2)
})

test('R3: with no flyer left the camera freezes where it is', { tag: '@nodata' }, () => {
  // exe: 0x4A0250 leaves `[cam+0xB0]` empty, and the turning then returns
  // with nothing written (0x4A19D3).
  const pigs = [pig(1, { x: 3000, y: 0, z: 0 }, { gone: true })]
  const view = viewAt({ x: 100, y: 900, z: -200 }, { yaw: 0x123, pitch: 0xf40, followed: 1, turning: true })
  for (let k = 0; k < 100; k++) frame(view, pigs)
  expect(view.followed).toBeNull()
  expect(view.camera).toEqual({ x: 100, y: 900, z: -200 })
  expect(view.yaw).toBe(0x123)
  expect(view.pitch).toBe(0xf40)
})

test('R4: the arrows turn and tilt the view 0x40 a frame, the tilt between level and 67.5° down', { tag: '@nodata' }, () => {
  // exe: weapons/fire/follow-camera.md § By hand — 0x49647C: UP tilts +0x40,
  // DOWN −0x40, LEFT turns −0x40, RIGHT +0x40; 0x49F430 takes it off the yaw,
  // 0x49F3B0 off `(pitch + 0x400)`, held within 0x100..0x400.
  const view = viewAt({ x: 0, y: 0, z: 0 })
  lookByHand(view, { ...NO_PAD, left: true }, true, STILL_STICK)
  expect(view.yaw).toBe(0x40)
  lookByHand(view, { ...NO_PAD, right: true }, true, STILL_STICK)
  lookByHand(view, { ...NO_PAD, right: true }, true, STILL_STICK)
  expect(view.yaw).toBe(turn(-0x40))
  // UP takes 0x40 off `(pitch + 0x400)`: down from level…
  lookByHand(view, { ...NO_PAD, up: true }, true, STILL_STICK)
  expect(turn(view.pitch + 0x400)).toBe(0x3c0)
  // …DOWN puts it back, and no higher than level.
  lookByHand(view, { ...NO_PAD, down: true }, true, STILL_STICK)
  lookByHand(view, { ...NO_PAD, down: true }, true, STILL_STICK)
  expect(turn(view.pitch + 0x400)).toBe(0x400)
  for (let k = 0; k < 20; k++) lookByHand(view, { ...NO_PAD, up: true }, true, STILL_STICK)
  expect(turn(view.pitch + 0x400)).toBe(0x100)
  // With no arrow down, the stick: X halved turns, Y halved and negated tilts
  // (0x4964BE..0x4964E0, 0x4956A6).
  const stick = viewAt({ x: 0, y: 0, z: 0 })
  lookByHand(stick, NO_PAD, false, [127, -100, 0, 0])
  expect(stick.yaw).toBe(turn(-63))
  expect(turn(stick.pitch + 0x400)).toBe(0x400 - 50)
  expect(stick.held).toBe(true)
})

test('R4: while the hand holds it the follow stops, and resumes 1.5 s after release', { tag: '@nodata' }, () => {
  // exe: 0x49F447..0x49F45A — the hand sets `[cam+0x9C]` and stamps
  // `[cam+0x98]`; the approach and the turning skip a held camera (0x4A1464,
  // 0x4A16E8); 150 hundredths after its last frame it lets go (0x4A163B).
  const pigs = [pig(1, { x: 9000, y: 0, z: 0 }, { awake: true, moved: 900, speed: 900 })]
  const view = viewAt({ x: 0, y: 0, z: 0 }, { followed: 1, turning: true })
  view.clock += CLOCK_TICK
  lookByHand(view, { ...NO_PAD, right: true }, true, STILL_STICK)
  stepBlastView(view, pigs, deep)
  const yaw = view.yaw
  expect(view.camera).toEqual({ x: 0, y: 0, z: 0 })
  // 38 frames, 152 hundredths: the hand lets go at the end of the 38th…
  for (let k = 0; k < 38; k++) frame(view, pigs, deep)
  expect(view.camera).toEqual({ x: 0, y: 0, z: 0 })
  expect(view.held).toBe(false)
  // …and the next glides and turns again.
  frame(view, pigs, deep)
  expect(view.camera.x).toBeGreaterThan(0)
  expect(view.yaw).not.toBe(yaw)
})

test('R4: the aim-view key turns the battle’s blast camera with the walk keys', { tag: '@nodata' }, () => {
  // exe: 0x495275 — the sights input runs while the aim-view key is held in
  // the wait; its mode-2 arm is 0x49647C.
  const game = new Game({ players: [{ name: 'A', pigNames: ['sapper'] }], spawns: [{ x: 0, z: 0, heading: 0 }] })
  const [sapper] = game.players[0].pigs
  const camera = createBlastCamera({
    pigs: () => [sapper],
    height: () => 0,
    surface: () => 0,
    aloft: () => false,
    lastMove: () => 0,
    motion: () => ({ vx: 0, vy: 0, vz: 0 }),
    walkingHome: () => false,
    inside: () => false,
    pressCut: () => null
  })
  camera.blast(sapper)
  const before = camera.pose()
  if (before === null) throw new Error('no view')
  // RIGHT without the key: nothing.
  camera.update(0.04, { sighting: false, walk: 0, turn: 1, walkKeys: true, stick: STILL_STICK })
  expect(camera.pose()).toEqual(before)
  camera.update(0.04, { sighting: true, walk: 0, turn: 1, walkKeys: true, stick: STILL_STICK })
  const after = camera.pose()
  if (after === null) throw new Error('no view')
  expect(after.yaw).toBe(turn(before.yaw - 0x40))
})

test('R5: the turning starts off two slots only a moving frame writes — a still camera never turns', { tag: '@nodata' }, () => {
  // exe: weapons/fire/follow-camera.md § A defect of the exe — the latch
  // 0x4A184B..0x4A1871 compares the look with `[esp+0x18]` / `[esp+0x1C]`,
  // which only 0x44E8E0 at 0x4A1578 writes, on a frame the approach moves.
  // Within 7000 that never happens: a pig far off to the side is not looked at.
  const pigs = [pig(1, { x: 0, y: 0, z: 5000 }, { awake: true, moved: 900, speed: 900 })]
  const view = viewAt({ x: 0, y: 0, z: 0 }, { followed: 1 })
  for (let k = 0; k < 100; k++) frame(view, pigs, deep)
  expect(view.turning).toBe(false)
  expect(view.yaw).toBe(0)
  // A frame that moves writes the bearing there; one that does not keeps it.
  const far = viewAt({ x: 0, y: 0, z: 0 }, { followed: 1 })
  frame(far, [pig(1, { x: 9000, y: 0, z: 0 })], deep)
  expect(far.leftover).toEqual({ yaw: 0, pitch: 0 })
  far.leftover = { yaw: 0x10, pitch: 0x20 }
  frame(far, [pig(1, { x: far.camera.x + 100, y: 0, z: 0 })], deep)
  expect(far.leftover).toEqual({ yaw: 0x10, pitch: 0x20 })
})

test('R5: the test skips the wrap, so a look just under a full turn starts the turning', { tag: '@nodata' }, () => {
  // exe: 0x4A1856 — `|slot − yaw| > 0x12C` with no `& 0xFFF`: 0xFF0 is 16
  // from 0 the short way, and 4080 by this test.
  const pigs = [pig(1, { x: 5000, y: 0, z: 0 }, { awake: true, moved: 900, speed: 900 })]
  const view = viewAt({ x: 0, y: 0, z: 0 }, { yaw: 0xff0, followed: 1 })
  frame(view, pigs, deep)
  expect(view.turning).toBe(true)
  // …and it then turns the 16 the short way, a sixth a frame.
  frame(view, pigs, deep)
  expect(view.yaw).toBe(turn(0xff0 + Math.trunc(16 * 0.166667)))
})

test('#430 R1 camera mode 2: the stick moves the view by X/2 and −Y/2, and not on a frame a walk key is down', { tag: '@nodata' }, () => {
  // exe: frontend/analog-input.md § The readers, axis by axis — 0x4964C7..
  // 0x4964E0: X halved to slot +0x20, Y halved and negated to slot +0x1C;
  // 0x4964BE: `test byte [game+0x440], 0xf; jne` past both, a pair of keys
  // that cancels included (no arrow moves then, the pad being empty here).
  const view = viewAt({ x: 0, y: 0, z: 0 })
  lookByHand(view, NO_PAD, false, [-64, -64, 0, 0])
  expect(view.yaw).toBe(32)
  expect(turn(view.pitch + 0x400)).toBe(0x400 - 32)
  const blocked = viewAt({ x: 0, y: 0, z: 0 })
  lookByHand(blocked, NO_PAD, true, [-64, -64, 0, 0])
  expect(blocked.yaw).toBe(0)
  expect(turn(blocked.pitch + 0x400)).toBe(0x400)
})
