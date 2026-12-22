// THE TARGETING VIEW of 34 HOMING MISSILE: the camera that goes up over the
// pig, the cursor the pad moves under it, and the ground point the placing
// press puts the target on (lib/game/targeting.ts).
//
// Camera mode 9, read whole in `weapons/fire/targeting-camera.md` (the
// handler 0x4A27B0, its approach 0x4A2AF4..0x4A2D74 and its settled branch
// 0x4A2D79) and `weapons/targeting.md` (the pad's arm 0x49620A, the cursor
// slots 0x49EF50 / 0x49F130 and the ground point 0x4A0380). What the player
// sees:
//
// - the camera pulls back and up from wherever it was, closing a third of
//   the distance gap and a sixth of the climb a frame, and comes to rest in 15
//   to 17 frames about 15000 from the pig, looking down at 83–84°, on the
//   side the old camera was — it never swings round;
// - until it has arrived the pad does nothing; after, the pad moves a cursor
//   over the ground, 16 on the first frame and faster the longer it is held,
//   up to 512 a frame, and the camera slides flat after it a third of the gap
//   a frame; with no walk key down a joystick's stick moves it too, in
//   proportion to the push, up to 189 a frame (0x49643F..0x49646B);
// - the placing press takes the point the view looks at: a walk down the
//   camera's line of sight from the cursor, bisected onto the ground.
//
// The exe's own arithmetic throughout, because the frame the camera settles
// on and where it settles hang on it: positions are signed words, every float
// going back to an integer is TRUNCATED (`ftol` 0x4AE390), angles are 4096ths
// read off the exe's cos/sin tables. Stepped one exe frame per call.
//
// Its own frame, the press view's (lib/game/pressCamera.ts): x and z are the
// game's ground plane, **y is HEIGHT, up-positive**, the exe's sense. Yaw is
// the exe's, forward `(cos a, sin a)` (lib/game/targeting.ts `headingOfYaw`
// maps it to this engine's heading). Pure: numbers in, numbers out.
//
// The battle opens it when 34 comes into the trotters and routes the walk
// keys to its pad while it is up (lib/game/homingAim.ts); the renderer puts
// its camera where this one is (three/chase.ts, `target`).

import type { GroundAt, Spot } from './pressCamera'
import type { StickBytes } from './stick'

/** The double at 0x4BC710 the tables are filled with (0x44E131, multiplied
 * in at 0x44E14B): 0x401921FB60000000, 2π rounded to a float and widened —
 * a hair OVER 2π. */
export const TWO_PI_EXE = 6.2831854820251465
/** The double at 0x4BC720, radians to 4096ths in 0x44E8A0: 0x40845F306446F9B4,
 * 4096 over the same rounded 2π, so a half turn comes out 0x7FF, not 0x800. */
export const TO_UNITS = 651.8986287636712

/** The exe's tables at `[0x51C4F8]`: cos at +0, sin at +0x8000. */
export const COS = Array.from({ length: 4096 }, (_, i) => Math.cos((i * TWO_PI_EXE) / 4096))
export const SIN = Array.from({ length: 4096 }, (_, i) => Math.sin((i * TWO_PI_EXE) / 4096))

/** `ftol` 0x4AE390: the rounding field set to 11, so toward zero. */
export const ftol = (v: number): number => Math.trunc(v)
/** A position kept in a signed word. */
export const word = (v: number): number => (((v + 0x8000) & 0xffff) - 0x8000)
/** An angle kept to one turn. */
export const turn = (a: number): number => a & 0xfff

/** Row 9 of the mode table, 0x4D955E, column 0: the distance the camera is
 * pulled to — `[cam+0x7A]` adds nothing, it is 0 when 34 comes into the hand
 * (`weapons/fire/targeting-camera.md`). */
export const TARGET_RANGE = 15000
/** …column 1: the elevation it climbs to, 50 short of straight down. */
export const TARGET_ELEVATION = 50
/** The distance spring's dead zone: an error of 5 or less moves nothing
 * (0x4A09EB). */
export const SPRING_SLACK = 5
/** The spring's share, the float 0x3EAA7EFA pushed at 0x4A2B73 — 0.333 as
 * a float, a hair over 0.333. */
export const SPRING_SHARE = 0.3330000042915344
/** The climb's share, the double 0x4BD6C0 (0x4A2BB9). */
export const CLIMB_SHARE = 0.166667
/** The look-above's share and the settled slide's, the double 0x4BD6C8
 * (0x4A2CA0, 0x4A2D8A). */
export const SLIDE_SHARE = 0.333
/** It has arrived when the climb's step is under 5 (0x4A2BF3). */
export const SETTLE_STEP = 5
/** The look above the pig stops easing within 3 (0x4A2C35). */
export const TILT_STILL = 3
/** The cursor's bounds, `[cam+0x80]` / `[cam+0x82]` = 0xD000 / 0x3000
 * (0x49F77A, 0x49F783): ±12288 for 34. */
export const CURSOR_BOUND = 0x3000
/** The pad's ramp: a fresh press moves one step, every held frame one more,
 * at most 0x20 (0x496216, 0x49623C)… */
export const PAD_RAMP = 0x20
/** …and a step is 16 (`shl edx, 4`, 0x496294, 0x496332). */
export const PAD_STEP = 16

/** The camera of mode 9. */
export interface TargetView {
  /** Where the camera stands, whole units. */
  camera: Spot
  /** Its yaw and pitch, 4096ths (`[cam+0x8C]`, `[cam+0x88]`). The pitch is
   * the exe's: 0x400 added to it, 0 looks straight down and 0x400 level. */
  yaw: number
  pitch: number
  /** How far above the subject it still looks, 4096ths, easing toward none
   * until 3 are left, from where the view aims at the subject itself
   * (`[cam+0x6C]`, 0x4A2D18). */
  tilt: number
  /** Whether it has arrived (`[cam+0x5C]`). */
  settled: boolean
  /** The cursor on the ground plane (`[cam+0x64]`, `[cam+0x68]`). */
  cursor: { x: number; z: number }
  /** The pad's two ramps, left–right and up–down (`[game+0x304]`,
   * `[game+0x300]`), and which bits were down last frame (`[game+0x448]`). */
  across: number
  along: number
  held: Pad
}

/** The pad as the view reads it, this frame. */
export interface Pad {
  left: boolean
  right: boolean
  up: boolean
  down: boolean
}

const NO_PAD: Pad = { left: false, right: false, up: false, down: false }

/** 0x44E8A0: atan2 in 4096ths, truncated, 0 when both are. */
const angleOf = (b: number, a: number): number => (a === 0 && b === 0 ? 0 : turn(ftol(Math.atan2(b, a) * TO_UNITS)))

/** 0x44E8E0: the bearing and the pitch of `to` seen from `from`. */
export const bearingPitch = (from: Spot, to: Spot): { yaw: number; pitch: number } => {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dz = to.z - from.z
  const yaw = dx === 0 && dz === 0 ? 0 : angleOf(dz, dx)
  const flat = Math.sqrt(dx * dx + dz * dz)
  if (flat === 0 && dy === 0) return { yaw, pitch: 0 }
  return { yaw, pitch: angleOf(ftol(dy), ftol(flat)) }
}

/** 0x44E850: the distance, truncated. */
export const distance = (a: Spot, b: Spot): number => ftol(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))

/** 0x44E620: `d` along an angle, each axis truncated — off the exe's own
 * tables. Also what moves an airship (lib/game/airship.ts). */
export const along = (d: number, angle: number): { x: number; z: number } => ({
  x: ftol(d * COS[turn(angle)]),
  z: ftol(d * SIN[turn(angle)])
})

/** 0x44E660: turn `p` about `about` by `angle` in one plane — 1 the ground's
 * x–z, 2 the vertical x–y. */
export const rotate = (p: Spot, about: Spot, angle: number, plane: 1 | 2): Spot => {
  const a = turn(angle)
  let x = p.x - about.x
  let y = p.y - about.y
  let z = p.z - about.z
  if (plane === 2) [x, y] = [ftol(ftol(x * COS[a]) - y * SIN[a]), ftol(y * COS[a] + ftol(x * SIN[a]))]
  else [x, z] = [ftol(ftol(x * COS[a]) - z * SIN[a]), ftol(z * COS[a] + ftol(x * SIN[a]))]
  return { x: word(x + about.x), y: word(y + about.y), z: word(z + about.z) }
}

/** 0x44E800: swing `p` about `about` by `amount` in the vertical plane that
 * runs along `yaw` — into the ground plane's frame, round, and back. */
export const swing = (p: Spot, about: Spot, yaw: number, amount: number): Spot =>
  rotate(rotate(rotate(p, about, -yaw, 1), about, amount, 2), about, yaw, 1)

/** 0x4A0960, the distance spring of every mode that has one: `share` of the
 * error against `range` along the bearing to the subject, twice its share of
 * the pitch in height. */
export const spring = (camera: Spot, subject: Spot, range: number, share: number): Spot => {
  const { yaw, pitch } = bearingPitch(camera, subject)
  const error = word(distance(camera, subject) - range)
  if (Math.abs(error) <= SPRING_SLACK) return camera
  const step = ftol(error * share)
  return {
    x: word(camera.x + ftol(step * COS[yaw])),
    y: word(ftol(2 * step * SIN[pitch] + camera.y)),
    z: word(camera.z + ftol(step * SIN[yaw]))
  }
}

/** A camera at rest in the mode the pig stood in when 34 reached the hand —
 * mode 4 on one of its two rows, the only camera a pig stands in when it can
 * be moved (`weapons/fire/empty-hand-camera.md`): the row's distance, its
 * elevation column, and the look above the pig the mode sets (`[cam+0x7C]`),
 * which mode 9 takes over and fades. */
export interface RestingView {
  distance: number
  column: number
  tilt: number
}

/** Mode 4 with a thrown weapon in hand: `0x49F6F0(1)` stamps 3500 and 692
 * (0x49F71D), and mode 4 looks 0xAC above (0x49FCED) — the replay's second
 * start. */
export const THROWN_REST: RestingView = { distance: 3500, column: 692, tilt: 0xac }
/** …and with a blade, 51, 52 or 54: `0x49F6F0(0)` stamps 1500 and 800
 * (0x49F6FE), the same mode 4 look-above — and so does every turn's start
 * (0x48FB2E) and putting any drawn skill but 62 away (0x493D2A, 0x493D0F),
 * which a player's menu does before the choice (0x492A6E,
 * `weapons/fire/weapon-in-hand-stamp.md`). */
export const BLADE_REST: RestingView = { distance: 1500, column: 800, tilt: 0xac }

/**
 * Where a resting camera stands, built the way the replay builds it
 * (`weapons/fire/targeting-camera.py`, `run`): `distance` back from the
 * subject along the reverse of `yaw` at the row's elevation — 1024 less the
 * column, in 4096ths — aimed at the subject (0x44E8E0) with the mode's look
 * above added to the pitch (the old mode's tail, 0x4A0E22).
 */
export function restingCamera(
  subject: Spot,
  yaw: number,
  row: RestingView
): { camera: Spot; look: { yaw: number; pitch: number }; tilt: number } {
  const dep = ((1024 - row.column) * 2 * Math.PI) / 4096
  const back = row.distance * Math.cos(dep)
  const camera = {
    x: ftol(subject.x - back * COS[turn(yaw)]),
    y: ftol(subject.y + row.distance * Math.sin(dep)),
    z: ftol(subject.z - back * SIN[turn(yaw)])
  }
  const aim = bearingPitch(camera, { x: ftol(subject.x), y: ftol(subject.y), z: ftol(subject.z) })
  return { camera, look: { yaw: aim.yaw, pitch: turn(aim.pitch + row.tilt) }, tilt: row.tilt }
}

/**
 * `Camera::SetMode(9, 0)` (0x49F740, mode 9's arm 0x49FC22): the view opens
 * from the camera as it stands — its position, yaw and pitch — and the look
 * above the pig the old mode had (`[cam+0x6C]` takes the old `[cam+0x7C]`,
 * 0x49F78C). The cursor's first value is the subject's x and z (0x49FC5C,
 * 0x49FCAA), which the arrival overwrites. Then the handler runs once inside
 * `SetMode` (0x49FDC7): the first frame of the approach is the opening's own.
 */
export function openTargetView(
  camera: Spot,
  look: { yaw: number; pitch: number },
  tilt: number,
  subject: Spot
): TargetView {
  const view: TargetView = {
    camera: { x: ftol(camera.x), y: ftol(camera.y), z: ftol(camera.z) },
    yaw: turn(look.yaw),
    pitch: turn(look.pitch),
    tilt,
    settled: false,
    cursor: { x: ftol(subject.x), z: ftol(subject.z) },
    across: 0,
    along: 0,
    held: NO_PAD
  }
  stepTargetView(view, subject)
  return view
}

/**
 * One frame of the handler 0x4A27B0 on its `[cam+0x60] == 0` path.
 *
 * Arriving (0x4A2AF4): the distance spring, then the climb — a sixth of the
 * gap between the look and `TARGET_ELEVATION`, swung round the pig in the
 * vertical plane through both (0x4A2BB9, 0x4A2BE7) — and the frame its step
 * is under 5 the view has arrived and the cursor is put where the CAMERA
 * stands (0x4A2C04..0x4A2C16). Then the look above the pig eases a third of
 * the way toward none, until 3 of it are left, and the camera is aimed
 * (0x4A2C1A..0x4A2D32).
 *
 * Arrived (0x4A2D79): height, pitch and yaw stay; x and z close a third of
 * the gap to the cursor.
 */
export function stepTargetView(view: TargetView, subject: Spot): void {
  const s = { x: ftol(subject.x), y: ftol(subject.y), z: ftol(subject.z) }
  if (view.settled) {
    view.camera = {
      x: word(view.camera.x + ftol((view.cursor.x - view.camera.x) * SLIDE_SHARE)),
      y: view.camera.y,
      z: word(view.camera.z + ftol((view.cursor.z - view.camera.z) * SLIDE_SHARE))
    }
    return
  }
  let c = spring(view.camera, s, TARGET_RANGE, SPRING_SHARE)
  const step = ftol((turn(view.pitch + 0x400) - TARGET_ELEVATION) * CLIMB_SHARE)
  if (step !== 0) c = swing(c, s, view.yaw, -step)
  if (Math.abs(step) < SETTLE_STEP) {
    view.settled = true
    view.cursor = { x: c.x, z: c.z }
  }
  let look = s
  const gap = 0 - view.tilt
  if (Math.abs(gap) > TILT_STILL) {
    view.tilt = word(view.tilt + ftol(gap * SLIDE_SHARE))
    look = swing(s, c, bearingPitch(c, s).yaw, view.tilt)
  }
  const aim = bearingPitch(c, look)
  view.yaw = aim.yaw
  view.pitch = aim.pitch
  view.camera = c
}

/**
 * 0x4A0380, the point the view looks at: the camera's sight line walked from
 * its own height down to 0, starting over the CURSOR, and bisected onto the
 * ground — `t` from 100 (per cent of the way down) by 75, halving, until the
 * step is under 5. At each `t` the line's height is `h − t·h·0.01` and it is
 * `t·reach·0.01` out along the yaw, `reach` being `h·sin(pitch + 0x400)`; a
 * line still above the ground goes on, one under it comes back.
 */
export function groundPoint(view: TargetView, ground: GroundAt): Spot {
  const hundredth = Math.fround(0.01)
  const h = word(ftol(view.camera.y))
  const reach = ftol(h * SIN[turn(view.pitch + 0x400)])
  let t = 100
  let step = 75
  for (;;) {
    const y = ftol(h - t * h * hundredth)
    const out = along(ftol(t * reach * hundredth), view.yaw)
    const x = word(out.x + view.cursor.x)
    const z = word(out.z + view.cursor.z)
    const at = word(ftol(ground(x, z)))
    if (step < 5) return { x, y: at, z }
    t = Math.fround(y > at ? t + step : t - step)
    step = Math.fround(step * 0.5)
  }
}

/**
 * One cursor slot, 0x49EF50 (across, the yaw less 0x400) and 0x49F130
 * (along, the yaw): nothing unless `d` is not 0 and the view has arrived;
 * else `d` along the angle is added to the cursor, each axis held so the
 * ground point less the camera plus the cursor stays inside ±`CURSOR_BOUND`.
 */
const slot = (view: TargetView, d: number, angle: number, ground: GroundAt): void => {
  if (d === 0 || !view.settled) return
  const g = groundPoint(view, ground)
  const by = along(d, angle)
  const offX = g.x - view.camera.x
  const offZ = g.z - view.camera.z
  const hold = (by: number, off: number, cursor: number): number => {
    const bound = by > 0 ? CURSOR_BOUND : -CURSOR_BOUND
    const past = by > 0 ? off + by + cursor >= bound : off + by + cursor <= bound
    return word(past ? bound - off : cursor + by)
  }
  view.cursor = { x: hold(by.x, offX, view.cursor.x), z: hold(by.z, offZ, view.cursor.z) }
}

/** A pair's ramp: 1 on a fresh press, one more each frame it stays down, at
 * most `PAD_RAMP` (0x49621D..0x496240). */
const ramp = (now: number, fresh: boolean): number => (fresh ? 1 : Math.min(now + 1, PAD_RAMP))

/**
 * The pad, one frame — the targeting input arm 0x49620A. LEFT before RIGHT
 * and UP before DOWN, one of each pair a frame: left and down step by minus
 * the ramp times `PAD_STEP`, right and up by plus. Left–right goes to the
 * across slot, up–down to the along one.
 */
export function padTargetView(view: TargetView, pad: Pad, ground: GroundAt): void {
  const was = view.held
  if (pad.left || pad.right) {
    const left = pad.left
    view.across = ramp(view.across, left ? !was.left : !was.right)
    slot(view, (left ? -view.across : view.across) * PAD_STEP, view.yaw - 0x400, ground)
  }
  if (pad.up || pad.down) {
    const up = pad.up
    view.along = ramp(view.along, up ? !was.up : !was.down)
    slot(view, (up ? view.along : -view.along) * PAD_STEP, view.yaw, ground)
  }
  view.held = { ...pad }
}

/** The stick's share of a cursor slot: three times the half
 * (`lea eax, [eax + eax*2]`, 0x496453, 0x496465). */
export const STICK_SHARE = 3

/**
 * The stick, one frame — the end of the same arm, on a frame no walk key is
 * down (0x49643F): X halved, times 3, to the across slot (0x49644C..
 * 0x496457), and Y halved and negated, times 3, to the along one
 * (0x49645A..0x49646B). Proportional and with no ramp, at most 189 a frame
 * (3 × 63): right goes right and forward goes along the yaw, as the keys do.
 * The caller asks only with no walk key down.
 */
export function stickTargetView(view: TargetView, stick: StickBytes, ground: GroundAt): void {
  slot(view, STICK_SHARE * Math.trunc(stick[0] / 2), view.yaw - 0x400, ground)
  slot(view, STICK_SHARE * -Math.trunc(stick[1] / 2), view.yaw, ground)
}
