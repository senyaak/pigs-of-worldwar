// PHASE 002 (domain) — 34 HOMING MISSILE's targeting view: camera mode 9,
// its cursor and the point it looks at. Pure.
//
// Read in `weapons/fire/targeting-camera.md` (the handler 0x4A27B0 and its
// replay, `weapons/fire/targeting-camera.py`) and `weapons/targeting.md` (the
// pad's arm 0x49620A, the cursor slots 0x49EF50 / 0x49F130, the ground point
// 0x4A0380), the disasm repo. The frame-by-frame numbers below are the
// replay's printed table, which runs the exe's own arithmetic.

import { test, expect } from '@playwright/test'

import {
  BLADE_REST,
  CURSOR_BOUND,
  PAD_RAMP,
  PAD_STEP,
  groundPoint,
  openTargetView,
  padTargetView,
  restingCamera,
  SPRING_SHARE,
  stepTargetView,
  stickTargetView,
  STICK_SHARE,
  THROWN_REST,
  bearingPitch,
  TWO_PI_EXE
} from '../src/lib/game/targetView'
import type { Pad, TargetView } from '../src/lib/game/targetView'
import type { Spot } from '../src/lib/game/pressCamera'

/** The pig the replay stands at the origin. */
const PIG: Spot = { x: 0, y: 0, z: 0 }
const FLAT = (): number => 0
const NONE: Pad = { left: false, right: false, up: false, down: false }
const UP: Pad = { ...NONE, up: true }

/** The replay's starting pose (`targeting-camera.py`, `run`): the old camera
 * `distance` behind the pig on the −x side at the mode row's elevation
 * column, aimed at the pig with the old mode's look-above added to its
 * pitch — built by the engine's own `restingCamera`, facing +x (yaw 0). */
const oldCamera = (distance: number, column: number, tilt: number): ReturnType<typeof restingCamera> =>
  restingCamera(PIG, 0, { distance, column, tilt })

/** Open the view and step it until it arrives; the frames it took, counting
 * the one `SetMode` runs itself (0x49FDC7). */
const arrive = (from: ReturnType<typeof oldCamera>): { view: TargetView; frames: number; yaws: number[] } => {
  const view = openTargetView(from.camera, from.look, from.tilt, PIG)
  let frames = 1
  const yaws = [view.camera.z]
  while (!view.settled) {
    stepTargetView(view, PIG)
    frames += 1
    yaws.push(view.camera.z)
  }
  return { view, frames, yaws }
}

test.describe('#578 — the exe\'s two constants, bit for bit', () => {
  test('R1: the distance spring\'s share is the float 0x3EAA7EFA', { tag: '@nodata' }, () => {
    // exe: weapons/fire/targeting-camera.md § The approach step 2 — `push
    // 0x3eaa7efa` at 0x4A2B73, the scale 0x4A0960 multiplies the error by.
    expect(new Uint32Array(new Float32Array([SPRING_SHARE]).buffer)[0]).toBe(0x3eaa7efa)
    // …and stored as a float it widens back to itself: nothing was rounded on
    // the way in.
    expect(Math.fround(SPRING_SHARE)).toBe(SPRING_SHARE)
  })

  test('R3: the tables\' 2π is the double at 0x4BC710, float 2π widened', { tag: '@nodata' }, () => {
    // exe: 0x44E14B `fmul qword ptr [0x4bc710]` — the bytes there are
    // 00 00 00 60 fb 21 19 40, the double 0x401921FB60000000.
    const bytes = new DataView(new Float64Array([TWO_PI_EXE]).buffer)
    expect(bytes.getUint32(4, true)).toBe(0x401921fb)
    expect(bytes.getUint32(0, true)).toBe(0x60000000)
    // That is 2π rounded to a float: a hair OVER 2π, not under.
    expect(TWO_PI_EXE).toBe(Math.fround(2 * Math.PI))
    expect(TWO_PI_EXE).toBeGreaterThan(2 * Math.PI)
  })
})

test.describe('the approach — where camera mode 9 comes to rest', () => {
  test('from the chase it arrives on frame 17, 14904 over the pig and 1645 back', { tag: '@nodata' }, () => {
    // exe: weapons/fire/targeting-camera.md § Where it settles — the replay
    // from mode 0 (3072 at column 768, look-above 0x46): frame 1 at
    // (-5833, 5477), settled on frame 17 at (-1645, 14904), look-above 3.
    const from = oldCamera(3072, 768, 0x46)
    const first = openTargetView(from.camera, from.look, from.tilt, PIG)
    expect(first.camera).toEqual({ x: -5833, y: 5477, z: 0 })
    const { view, frames, yaws } = arrive(from)
    expect(frames).toBe(17)
    expect(view.camera).toEqual({ x: -1645, y: 14904, z: 0 })
    expect(view.tilt).toBe(3)
    // exe: 0x4A2C04..0x4A2C16 — the cursor is put where the CAMERA stands.
    expect(view.cursor).toEqual({ x: -1645, z: 0 })
    // It never swings round: the bearing stays the old camera's (yaw 0 all
    // the way, `targeting-camera.md`).
    expect(yaws.every((z) => z === 0)).toBe(true)
    expect(view.yaw).toBe(0)
  })

  test('from a thrown weapon in hand it arrives on frame 15, 14903 over and 1650 back', { tag: '@nodata' }, () => {
    // exe: the replay from mode 4 (3500 at column 692, look-above 0xAC).
    const { view, frames } = arrive(oldCamera(3500, 692, 0xac))
    expect(frames).toBe(15)
    expect(view.camera).toEqual({ x: -1650, y: 14903, z: 0 })
    expect(view.cursor).toEqual({ x: -1650, z: 0 })
  })

  test('it rests about 15000 from the pig, looking down at 83–84°', { tag: '@nodata' }, () => {
    // exe: 0x4A0960 with row 9's 15000 (0x4D955E); 0x4A2BF3 stops the climb
    // short of the row's 85.6°.
    const { view } = arrive(oldCamera(3072, 768, 0x46))
    const away = Math.hypot(view.camera.x, view.camera.y, view.camera.z)
    expect(Math.abs(away - 15000)).toBeLessThan(10)
    const down = 90 - (((view.pitch + 0x400) & 0xfff) * 360) / 4096
    expect(down).toBeGreaterThanOrEqual(83)
    expect(down).toBeLessThan(84)
  })
})

test.describe('the cursor — the pad under the view', () => {
  test('the pad does nothing until the view has arrived', { tag: '@nodata' }, () => {
    // exe: 0x49EF6A — the slot returns while `[cam+0x5C]` is clear.
    const view = openTargetView(oldCamera(3072, 768, 0x46).camera, oldCamera(3072, 768, 0x46).look, 0x46, PIG)
    const before = { ...view.cursor }
    padTargetView(view, UP, FLAT)
    expect(view.cursor).toEqual(before)
  })

  test('a fresh press moves 16, each held frame 16 more, up to 512 a frame', { tag: '@nodata' }, () => {
    // exe: 0x49621D..0x496240 — 1 on a fresh press, +1 each held frame,
    // capped at 0x20; `shl edx, 4` (0x496332): 16 a step. UP goes along the
    // yaw (0x49F130), which is 0 here: +x.
    const { view } = arrive(oldCamera(3072, 768, 0x46))
    const moves: number[] = []
    for (let frame = 0; frame < PAD_RAMP + 2; frame++) {
      const was = view.cursor.x
      padTargetView(view, UP, FLAT)
      moves.push(view.cursor.x - was)
      // …and the frame's camera after it (0x4A2D79), whose place the slot's
      // bound reads.
      stepTargetView(view, PIG)
    }
    expect(moves[0]).toBe(16)
    expect(moves[1]).toBe(32)
    expect(moves[PAD_RAMP - 1]).toBe(PAD_RAMP * PAD_STEP)
    expect(moves[PAD_RAMP]).toBe(512)
    expect(moves[PAD_RAMP + 1]).toBe(512)
    expect(view.cursor.z).toBe(0)
    // Let go and press again: fresh, so 16 again.
    padTargetView(view, NONE, FLAT)
    const was = view.cursor.x
    padTargetView(view, UP, FLAT)
    expect(view.cursor.x - was).toBe(16)
  })

  test('the camera slides flat after the cursor, a third of the gap a frame', { tag: '@nodata' }, () => {
    // exe: 0x4A2D79 — x and z close a third (0.333, 0x4BD6C8) of the gap,
    // truncated; height, pitch and yaw stay.
    const { view } = arrive(oldCamera(3072, 768, 0x46))
    for (let frame = 0; frame < 10; frame++) padTargetView(view, UP, FLAT)
    const { x, y } = view.camera
    const { pitch, yaw } = view
    stepTargetView(view, PIG)
    expect(view.camera.x).toBe(x + Math.trunc((view.cursor.x - x) * 0.333))
    expect(view.camera.y).toBe(y)
    expect(view.pitch).toBe(pitch)
    expect(view.yaw).toBe(yaw)
  })

  test('the cursor cannot take the view past the world’s edge', { tag: '@nodata' }, () => {
    // exe: 0x49F011..0x49F057 — a step that would take the ground point less
    // the camera plus the cursor to ±0x3000 (0x49F77A, 0x49F783) puts the
    // cursor at the bound less that offset instead. With the camera caught
    // up the offset is the look's own reach, so the point the view looks at
    // stops at the world's edge (`weapons/targeting.md`: "The cursor cannot
    // leave the world").
    const { view } = arrive(oldCamera(3072, 768, 0x46))
    for (let frame = 0; frame < 200; frame++) {
      padTargetView(view, UP, FLAT)
      stepTargetView(view, PIG)
    }
    const held = { ...view.cursor }
    padTargetView(view, UP, FLAT)
    stepTargetView(view, PIG)
    expect(view.cursor).toEqual(held)
    expect(Math.abs(groundPoint(view, FLAT).x - CURSOR_BOUND)).toBeLessThan(20)
  })
})

test.describe('the ground point — where the placing press puts the target', () => {
  test('on arrival the view looks at the pig, within the snap’s reach of it', { tag: '@nodata' }, () => {
    // exe: `targeting-camera.md` § Where it settles — "the ground point is
    // about 1650 ahead of it: on the pig"; the snap reaches 1024 (0x497B59).
    const { view } = arrive(oldCamera(3072, 768, 0x46))
    const g = groundPoint(view, FLAT)
    expect(g.y).toBe(0)
    expect(g.z).toBe(0)
    expect(Math.abs(g.x - PIG.x)).toBeLessThan(1024)
    // …and it is ahead of the cursor, along the camera's yaw.
    expect(g.x).toBeGreaterThan(view.cursor.x)
  })

  test('the bisection stops at a step under 5: 90.625 per cent of the way on flat ground', { tag: '@nodata' }, () => {
    // exe: 0x4A0389 (t = 100, step = 75), 0x4A04B2 (step halves), 0x4A047C
    // (done under 5.0, 0x4BD664): 100 → 25 → 62.5 → 81.25 → 90.625 on ground
    // at 0, where the line is never under the ground before t = 100.
    const { view } = arrive(oldCamera(3072, 768, 0x46))
    const reach = Math.trunc(view.camera.y * Math.sin((((view.pitch + 0x400) & 0xfff) * TWO_PI_EXE) / 4096))
    const g = groundPoint(view, FLAT)
    expect(g.x - view.cursor.x).toBe(Math.trunc(Math.trunc(90.625 * reach * Math.fround(0.01))))
  })

  test('raised ground meets the line sooner', { tag: '@nodata' }, () => {
    // exe: 0x4A049A — a line under the ground comes back.
    const { view } = arrive(oldCamera(3072, 768, 0x46))
    const high = groundPoint(view, () => 7000)
    const low = groundPoint(view, FLAT)
    expect(high.y).toBe(7000)
    expect(high.x - view.cursor.x).toBeLessThan(low.x - view.cursor.x)
  })
})

test.describe('the camera it opens from — mode 4 on its row', () => {
  test('the rows are the mode table’s and the stamps’', { tag: '@nodata' }, () => {
    // exe: weapons/fire/targeting-camera.md § Where it settles — mode 4 is
    // what 0x49F6F0 stamps, 3500/692 for a thrown weapon (0x49F71D) and
    // 1500/800 for a blade (0x49F6FE), with the look-above 0xAC (0x49FCED).
    expect(THROWN_REST).toEqual({ distance: 3500, column: 692, tilt: 0xac })
    expect(BLADE_REST).toEqual({ distance: 1500, column: 800, tilt: 0xac })
  })

  test('it stands behind the pig along its facing, whichever way it faces', { tag: '@nodata' }, () => {
    // exe: targeting-camera.md — "the bearing stays the old camera's": the
    // replay's pig faces +x with the camera on −x; turned a quarter, the same
    // camera turns with it, and the view still arrives in 15 to 17 frames
    // (§ What the player sees) above it.
    const quarter = 0x400
    const from = restingCamera(PIG, quarter, THROWN_REST)
    expect(Math.abs(from.camera.x)).toBeLessThanOrEqual(1)
    expect(from.camera.z).toBeLessThan(-2800)
    // …aimed back along it: one 4096th under the quarter, which is what
    // 0x44E8A0 makes of one (0x4BC720).
    expect(from.look.yaw).toBe(quarter - 1)
    const view = openTargetView(from.camera, from.look, from.tilt, PIG)
    let frames = 1
    while (!view.settled) {
      stepTargetView(view, PIG)
      frames += 1
    }
    expect(frames).toBeGreaterThanOrEqual(15)
    expect(frames).toBeLessThanOrEqual(17)
    expect(view.camera.y).toBeGreaterThan(14800)
    expect(view.camera.z).toBeLessThan(-1600)
  })
})

test('a bearing is cut to the 4096th under it: a quarter, a half and three quarters of a turn each come one short', { tag: '@nodata' }, () => {
  // exe: 0x44E8BF — the arc tangent times the double at 0x4BC720,
  // 0x40845F306446F9B4, which is 4096 over 2π rounded up to a float, then
  // truncated (`ftol`, 0x44E8C5): just under the whole number each time.
  const from = { x: 0, y: 0, z: 0 }
  const yaw = (x: number, z: number): number => bearingPitch(from, { x, y: 0, z }).yaw
  expect(yaw(1000, 0)).toBe(0)
  expect(yaw(0, 1000)).toBe(0x3ff)
  expect(yaw(-1000, 0)).toBe(0x7ff)
  // Below nought it is cut toward it, so up: -1023.99 to -1023.
  expect(yaw(0, -1000)).toBe(0xc01)
})

test.describe('#430 R1 the stick moves the cursor — the end of the pad\'s arm', () => {
  test('WHEN pushed fully THEN the cursor moves 189 a frame, in proportion to the push', { tag: '@nodata' }, () => {
    // exe: 0x49644C..0x49646B — X halved, `lea eax, [eax + eax*2]`, to the
    // across slot 0x49EF50; Y halved and negated, times 3, to the along slot
    // 0x49F130. A full push is 127, halved 63, times 3: 189. Yaw 0 here, so
    // along is +x and across is z.
    expect(STICK_SHARE).toBe(3)
    const { view } = arrive(oldCamera(3072, 768, 0x46))
    const was = { ...view.cursor }
    stickTargetView(view, [0, -127, 0, 0], FLAT)
    expect(view.cursor.x - was.x).toBe(189)
    expect(view.cursor.z).toBe(was.z)
    // Half a push, half the move, and no ramp: the same again next frame.
    stickTargetView(view, [0, -64, 0, 0], FLAT)
    expect(view.cursor.x - was.x).toBe(189 + 96)
    stickTargetView(view, [0, -64, 0, 0], FLAT)
    expect(view.cursor.x - was.x).toBe(189 + 96 + 96)
  })

  test('right on the stick goes where RIGHT goes, back where BACK goes', { tag: '@nodata' }, () => {
    // exe: the keys' RIGHT hands slot +0x10 plus the ramp (0x496286..0x496298),
    // the stick plus 3·X/2 (0x49644C..0x496457), the same slot.
    const keyed = arrive(oldCamera(3072, 768, 0x46)).view
    const sticked = arrive(oldCamera(3072, 768, 0x46)).view
    const from = { ...keyed.cursor }
    expect(sticked.cursor).toEqual(from)
    padTargetView(keyed, { ...NONE, right: true }, FLAT)
    stickTargetView(sticked, [127, 0, 0, 0], FLAT)
    expect(Math.sign(sticked.cursor.z - from.z)).toBe(Math.sign(keyed.cursor.z - from.z))
    // Across is the yaw less 0x400, whose sine off the exe's table (a hair
    // over 2π, 0x4BC710) is a hair under 1: 189 of it truncates to 188.
    expect(Math.abs(sticked.cursor.z - from.z)).toBe(188)
    padTargetView(keyed, { ...NONE, down: true }, FLAT)
    stickTargetView(sticked, [0, 127, 0, 0], FLAT)
    expect(Math.sign(sticked.cursor.x - from.x)).toBe(Math.sign(keyed.cursor.x - from.x))
    expect(sticked.cursor.x - from.x).toBe(-189)
  })

  test('the stick does nothing until the view has arrived', { tag: '@nodata' }, () => {
    // exe: 0x49EF6A — the slots return while `[cam+0x5C]` is clear.
    const from = oldCamera(3072, 768, 0x46)
    const view = openTargetView(from.camera, from.look, from.tilt, PIG)
    const before = { ...view.cursor }
    stickTargetView(view, [127, -127, 0, 0], FLAT)
    expect(view.cursor).toEqual(before)
  })
})
