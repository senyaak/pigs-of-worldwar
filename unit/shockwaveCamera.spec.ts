// PHASE 002 (domain) — 56 SHOCKWAVE'S CAMERA: mode 2 with the pig that used it
// for its subject. It stays where the press view left it and watches the user,
// swings onto the fastest flyer at a three-second look, and comes back to the
// user when nobody else moves. lib/game/blastCamera.ts (`stand`), lib/game/blastView.ts,
// lib/game/shockwave.ts.
//
// Read in the disasm repo's `weapons/fire/shockwave-camera.md`, on the handler
// of `weapons/fire/follow-camera.md` (0x4A1320..0x4A19DA). The view's frame is
// the exe's: x and z the ground, y height up; angles in 4096ths. SUICIDE's
// follow through the same handler is unit/blastView.spec.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { CLOCK_TICK, createBlastCamera } from '../src/lib/game/blastCamera'
import type { BlastCamera, BlastLook } from '../src/lib/game/blastCamera'
import { BURST_SLOTS, LATCH_PITCH, LATCH_YAW, ROW_REACH, SUICIDE_REACH, SubjectKind, openBlastView, stepBlastView } from '../src/lib/game/blastView'
import type { BlastPig, BlastView } from '../src/lib/game/blastView'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { TargetPose } from '../src/lib/game/homingAim'
import { PRESS_LOOK_RISE } from '../src/lib/game/pressCamera'
import type { GroundAt, Spot } from '../src/lib/game/pressCamera'
import { createLaunchHolds } from '../src/lib/game/launchHold'
import { createShockwave } from '../src/lib/game/shockwave'
import { SKILL } from '../src/lib/game/skills'
import { STILL_STICK } from '../src/lib/game/stick'
import { bearingPitch } from '../src/lib/game/targetView'
import { terrain, terrainBlocks } from './fixture'

const ACE = 16
const GRUNT = 0
const USER = 1
const NEAR = 2
const FAST = 3

const flat: GroundAt = () => 0

/** How high the user of the hill's test stands, and how far its flyer goes a
 * frame. */
const HILL = 700
const FLIGHT = 160

/** exe: weapons/fire/follow-camera.md, 0x4A0360 — `cmp ecx, 0x12C; jbe`: the
 * follow is looked at again only PAST three hundred hundredths. */
const RECHECK = 300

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

/** The one that used it: standing, asleep, not moving. */
const user = pig(USER, { x: 0, y: 160, z: 0 })
/** Two it threw, the second the faster. */
const near = pig(NEAR, { x: 600, y: 900, z: -1500 }, { awake: true, moved: 90 ** 2, speed: 90 })
const fast = pig(FAST, { x: -600, y: 900, z: 1900 }, { awake: true, moved: 160 ** 2, speed: 160 })
/** The same two before the push has moved them, and once they have landed. */
const still = (one: BlastPig): BlastPig => ({ ...one, awake: false, moved: 0, speed: 0 })

/** Where the press view leaves the camera, looking at the user. */
const EYE: Spot = { x: -1350, y: 768, z: -560 }

const open = (look: { yaw: number; pitch: number }, reach = ROW_REACH, ground = flat): BlastView =>
  openBlastView(EYE, look, { kind: SubjectKind.Pig, pig: USER }, [user, still(near), still(fast)], ground, reach, BURST_SLOTS)

const frame = (view: BlastView, pigs: BlastPig[], ground: GroundAt = flat): void => {
  view.clock += CLOCK_TICK
  stepBlastView(view, pigs, ground)
}

/** How far round the view is off a point, the short way. */
const off = (view: { camera: Spot; yaw: number }, at: Spot): number =>
  Math.abs(((((view.yaw - bearingPitch(view.camera, at).yaw) % 4096) + 6144) % 4096) - 2048)

test('R1 WHEN SHOCKWAVE takes the camera THEN the camera watches the user, and looks for a fast pig every 3 s', { tag: '@nodata' }, () => {
  const view = open(bearingPitch(EYE, user.at))
  // exe: 0x4A184B..0x4A1871 — the opening pass inside `SetMode` (0x49FDC7)
  // raises the latch off what the burst's constructor left in its two slots
  // (0x487CA8, 0x487CAD), and picks nobody (0x4A02CE).
  expect(view.turning).toBe(true)
  expect(view.followed).toBeNull()
  const opened = { camera: view.camera, yaw: view.yaw, pitch: view.pitch }

  // exe: weapons/fire/follow-camera.md § When a thrown pig can first be picked,
  // point 3 — nobody has moved at the blast's own camera update, so the turning
  // takes the subject, a pig (0x4A1668..0x4A1682).
  frame(view, [user, still(near), still(fast)])
  expect(view.followed).toBe(USER)

  // exe: 0x4A034C, 0x4A0360 — the user is slower than 50, but it is kept until
  // MORE than 300 hundredths after the stamp of 0x49F900, whoever flies.
  while (view.clock < RECHECK) {
    frame(view, [user, near, fast])
    expect(view.followed).toBe(USER)
  }
  // exe: shockwave-camera.md § Step 6 — inside 7000 on the flat and 3072 in
  // height nothing moves the camera, and it looks at the user already.
  expect({ camera: view.camera, yaw: view.yaw, pitch: view.pitch }).toEqual(opened)

  // …then the picker takes the pig moving fastest at that moment (0x4A02CE),
  // and from the next frame, the first to load its position (0x4A14FC), the
  // view swings onto it a sixth of the gap a frame (0x4A17DB).
  const before = off(view, fast.at)
  frame(view, [user, near, fast])
  expect(view.followed).toBe(FAST)
  frame(view, [user, near, fast])
  expect(Math.abs(off(view, fast.at) - (before * 5) / 6)).toBeLessThan(2)
})

test('R1 WHEN nobody flies at the 3 s look THEN the camera stays on the user, and looks again 3 s on', { tag: '@nodata' }, () => {
  const view = open(bearingPitch(EYE, user.at))
  const field = [user, still(near), still(fast)]
  while (view.clock <= RECHECK) frame(view, field)
  // exe: 0x4A0368 — the look restamps; nobody is picked, and step 6 takes the
  // user back in the same pass (0x4A1682).
  expect(view.since).toBe(view.clock)
  expect(view.followed).toBe(USER)
  const again = view.since
  while (view.clock - again <= RECHECK) {
    expect(view.followed).toBe(USER)
    frame(view, [user, near, fast])
  }
  expect(view.followed).toBe(FAST)
})

for (const { how, after } of [
  { how: 'has landed and slowed', after: still(fast) },
  { how: 'is gone', after: { ...still(fast), gone: true } }
]) {
  test(`R2 WHEN the pig followed ${how} and nothing else moves THEN the camera turns back to the user`, { tag: '@nodata' }, () => {
    const view = open(bearingPitch(EYE, user.at))
    // On the flyer, as a look three seconds on gets there.
    view.followed = FAST
    for (let k = 0; k < 40; k++) frame(view, [user, near, fast])
    expect(view.followed).toBe(FAST)
    expect(off(view, fast.at)).toBeLessThan(10)
    expect(off(view, user.at)).toBeGreaterThan(300)
    // exe: 0x4A033A at once for a dead pig, 0x4A034C with 0x4A0360 for a slow
    // one; the picker finds nobody and the subject, still the user (0x4A1459),
    // is followed again (0x4A1668..0x4A1682).
    for (let k = 0; k < 80; k++) frame(view, [user, still(near), after])
    expect(view.followed).toBe(USER)
    expect(view.subject).toEqual({ kind: SubjectKind.Pig, pig: USER })
    expect(off(view, user.at)).toBeLessThan(10)
  })
}

test('R3 WHEN ground 5000 to 7000 from the followed pig would block the view THEN the camera climbs, which SUICIDE\'s reach of 4000 does not', { tag: '@nodata' }, () => {
  // exe: weapons/fire/shockwave-camera.md § The probe reaches 7500, not 4000 —
  // row 2's 7500 (0x4D9534) with `[cam+0x7A]` 0; 0x47CC77 is the suicide's.
  expect(ROW_REACH).toBe(7500)
  expect(SUICIDE_REACH).toBe(4000)
  const ridge: GroundAt = (x, z) => (Math.hypot(x, z) > 5000 && Math.hypot(x, z) < 7000 ? 4000 : 0)
  const look = bearingPitch(EYE, user.at)
  const far = open(look, ROW_REACH, ridge)
  const short = open(look, SUICIDE_REACH, ridge)
  for (let k = 0; k < 60; k++) {
    frame(far, [user], ridge)
    frame(short, [user], ridge)
  }
  expect(short.camera).toEqual(EYE)
  // It swings up round the pig, keeping its distance but for what each frame's
  // whole numbers lose (0x4A1916, 0x44E800).
  expect(far.camera.y).toBeGreaterThan(EYE.y + 100)
  const range = (at: Spot): number => Math.hypot(at.x, at.y - user.at.y, at.z)
  expect(Math.abs(range(far.camera) - range(EYE))).toBeLessThan(100)
})

test('the arm asks for the camera once, on the pig that used it, after the burst', { tag: '@nodata' }, () => {
  // exe: 0x47CCA0..0x47CD2B — the burst (0x47CD0C), then `SetMode(2, 0)`
  // (0x47CD26), with no `SetSubject` between them.
  const game = new Game({ players: [{ name: 'A', pigNames: ['ace'] }], spawns: [{ x: 0, z: 0, heading: 0, pigClass: ACE }] })
  const [ace] = game.players[0].pigs
  const order: string[] = []
  const wave = createShockwave(
    {
      pigs: () => [ace],
      targets: [],
      present: () => true,
      training: false,
      fling: () => {},
      clips: [],
      camera: { stand: (one) => order.push(`stand ${one.name}`) },
      holds: createLaunchHolds()
    },
    (event) => {
      if (event.kind === 'blasted') order.push(event.kind)
    }
  )
  expect(wave.begin(ace)).toBe(true)
  wave.update(10)
  expect(order).toEqual(['blasted', 'stand ace'])
})

test('R3 the battle\'s SHOCKWAVE camera has the long reach', { tag: '@nodata' }, () => {
  const ridge = (x: number, z: number): number => (Math.hypot(x, z) > 5000 && Math.hypot(x, z) < 7000 ? -4000 : 0)
  const game = new Game({ players: [{ name: 'A', pigNames: ['ace'] }], spawns: [{ x: 0, z: 0, heading: 0, pigClass: ACE }] })
  const [ace] = game.players[0].pigs
  const camera: BlastCamera = createBlastCamera({
    pigs: () => [ace],
    height: ridge,
    surface: ridge,
    aloft: () => false,
    lastMove: () => 0,
    motion: () => ({ vx: 0, vy: 0, vz: 0 }),
    walkingHome: () => false,
    inside: () => false,
    pressCut: () => null
  })
  camera.stand(ace)
  const opened = camera.pose()
  if (opened === null) throw new Error('mode 2 did not open')
  const idle: BlastLook = { sighting: false, walk: 0, turn: 0, walkKeys: false, stick: STILL_STICK }
  camera.update(2, idle)
  const climbed = camera.pose()
  if (climbed === null) throw new Error('mode 2 let go')
  // exe: 0x4A0079 with 0x4D9534 — the ridge is past the suicide's 4000.
  expect(climbed.camera.y).toBeGreaterThan(opened.camera.y + 100)
})

test('R1 WHEN the press view looks within 300 and 150 of 0 THEN the user is watched for the 3 s all the same, whoever flies', { tag: '@nodata' }, () => {
  // The user on a hill, its camera over the low ground behind, and twice as far
  // off as for a pig on foot (`inside`, 0x4A0991..0x4A09C9): the glide ends a
  // few units over level, which at that distance is a pitch of 0. On foot it is
  // the 4095 under it, which the test, taking no wrap, reads as far off.
  const hill = (x: number, z: number): number => (Math.hypot(x, z) < 400 ? -HILL : 0)
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['ace'] },
      { name: 'B', pigNames: ['grunt'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: ACE },
      { x: 700, z: 0, heading: 0, pigClass: GRUNT }
    ]
  })
  const [ace, grunt] = game.players.flatMap((player) => player.pigs)
  ace.position.y = -HILL
  let flying = false
  const camera: BlastCamera = createBlastCamera({
    pigs: () => [ace, grunt],
    height: hill,
    surface: hill,
    aloft: (one) => flying && one === grunt,
    lastMove: (one) => (flying && one === grunt ? FLIGHT ** 2 : 0),
    motion: (one) => ({ vx: flying && one === grunt ? FLIGHT / FRAME_SECONDS : 0, vy: 0, vz: 0 }),
    walkingHome: () => false,
    inside: () => true,
    pressCut: () => null
  })
  const idle: BlastLook = { sighting: false, walk: 0, turn: 0, walkKeys: false, stick: STILL_STICK }
  const look = (): TargetPose => {
    const pose = camera.pose()
    if (pose === null) throw new Error('mode 2 is not up')
    return pose
  }
  camera.update(FRAME_SECONDS, idle)
  camera.stand(ace)
  const opened = look()
  // exe: 0x4A1856, 0x4A186C — the case itself: a look the turning latch's test
  // would take for the slots' own, were they 0.
  expect(opened.yaw).toBeLessThan(LATCH_YAW)
  expect(opened.pitch).toBeLessThan(LATCH_PITCH)

  // exe: weapons/fire/follow-camera.md § A defect of the exe — after the burst
  // the slots hold its constructor's leftovers (0x487CA8, 0x487CAD), so the
  // latch is up from the opening pass and the user is the one followed
  // (0x4A1668..0x4A1682) until past 300 hundredths (0x4A0360): a flyer that
  // goes past 7000, where a camera following it would glide, moves nothing.
  flying = true
  const frames = Math.floor(RECHECK / CLOCK_TICK)
  for (let k = 0; k < frames; k++) {
    grunt.position.x += FLIGHT
    camera.update(FRAME_SECONDS, idle)
    expect(look()).toEqual(opened)
  }
  expect(grunt.position.x - opened.camera.x, 'the flyer is past the 7000').toBeGreaterThan(7000)
  // …and the look then takes the flyer (0x4A161E).
  for (let k = 0; k < 40; k++) {
    grunt.position.x += FLIGHT
    camera.update(FRAME_SECONDS, idle)
  }
  expect(look().camera.x).toBeGreaterThan(opened.camera.x + 100)
})

/** An ACE at the origin with 56 in hand, its turn running, on flat open ground,
 * and a grunt of the other side near enough for the burst to throw. */
const battle = () => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['ace'] },
      { name: 'B', pigNames: ['grunt'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: ACE },
      { x: 700, z: 0, heading: 0, pigClass: GRUNT }
    ]
  })
  game.cutTurnStart()
  const [ace, grunt] = game.players.flatMap((player) => player.pigs)
  const bus = createBus()
  const heard: BattleEvent['kind'][] = []
  bus.on((event) => heard.push(event.kind))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(() => 0),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 90 }, () => ({ frameCount: 53, rotations: new Float32Array() })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(() => 0)
  })
  const step = (): void => {
    expect(engine.update(STEP_SECONDS)).toBe(1)
  }
  const until = (what: string, done: () => boolean, seconds: number): void => {
    for (let left = seconds / STEP_SECONDS; !done(); left--) {
      if (left <= 0) throw new Error(`never: ${what}`)
      step()
    }
  }
  ace.holding = SKILL.SHOCKWAVE
  until('the pig may act', () => engine.battle.view().mayAct, 10)
  engine.battle.setFiring(true, true)
  step()
  engine.battle.setFiring(false, false)
  until('the burst', () => heard.includes('blasted'), 5)
  const pose = (): TargetPose | null => engine.snapshot().blast
  return { game, ace, grunt, engine, step, until, pose }
}

test('R1 in the battle the view stays where the press view left it and on the user while the thrown pig flies', { tag: '@nodata' }, () => {
  const { grunt, step, pose } = battle()
  const opened = pose()
  if (opened === null) throw new Error('SHOCKWAVE did not take the camera')
  // exe: weapons/fire/press-camera.md § Where it settles — 1472 out on the flat
  // and 768 up, looking at the middle of the pig, 160 over its feet.
  const out = Math.hypot(opened.camera.x, opened.camera.z)
  expect(Math.abs(out - 1472)).toBeLessThan(40)
  expect(Math.abs(opened.camera.y - 768)).toBeLessThan(25)
  // Within a 4096th: the look is taken before the camera is held 768 up.
  const toMiddle = bearingPitch(opened.camera, { x: 0, y: PRESS_LOOK_RISE, z: 0 })
  expect(Math.abs(opened.yaw - toMiddle.yaw)).toBeLessThan(2)
  expect(Math.abs(opened.pitch - toMiddle.pitch)).toBeLessThan(2)
  // exe: 0x4A0360 — for three seconds no flyer takes it.
  let highest = 0
  for (let t = 0; t < 2.9; t += STEP_SECONDS) {
    step()
    highest = Math.max(highest, -grunt.position.y)
    expect(pose()).toEqual(opened)
  }
  expect(highest, 'the grunt was thrown').toBeGreaterThan(300)
})

test('UNCHANGED: once everything has stopped the turn goes on and lets the camera go', { tag: '@nodata' }, () => {
  const { game, ace, grunt, until, pose } = battle()
  until('the next turn', () => game.currentPig !== ace, 60)
  // exe: weapons/fire/follow-camera.md § What the player sees, the last point.
  expect(game.currentPig).toBe(grunt)
  expect(pose()).toBeNull()
})
