// PHASE 002 (domain) — a thrown grenade against the ground: the friction stops
// the CONTACT POINT, not the slide, and the rest of the slip spins it. Pure.
//
// Every number is the disasm note's, worked by `static-contact-response.py`
// running the exe's own 0x414010 (`weapons/fire/static-contact-response.md`
// § Worked from the formula), for skill 19's grenade (kind 24, 0.30/0.80) on
// grass (tile 0, 0.40/0.40): μ = 0.12, e = 0.32. Speeds are the exe's units a
// frame, through `fromExeSpeed`.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { FIRE_BOMB, bounceLob, isPlanted, lobBounce, lobOf, lobSurface } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { groundLob, lobLift } from '../src/lib/game/lobFlight'
import { createLobs } from '../src/lib/game/lobs'
import { DROPLET_KIND } from '../src/lib/game/droplet'
import type { Lobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import { projectileCollider } from '../src/lib/game/projectileCollider'
import type { Velocity } from '../src/lib/game/ballistics'
import { UNTURNED } from '../src/lib/game/projectileBody'
import { terrain } from './fixture'

const GRENADE = 19
const ROW = lobOf(GRENADE)!
/** Grass, terrain type 0. */
const GRASS = 0
/** A grenade's sphere: radius 64 (the arm 0x4322AE of 0x432211). */
const RADIUS = 64

const perFrame = (perSecond: number): number => perSecond * FRAME_SECONDS

const at = (velocity: Velocity): Lobbed => ({
  id: 0,
  skill: GRENADE,
  x: 0,
  y: 0,
  z: 0,
  vx: fromExeSpeed(velocity.x),
  vy: fromExeSpeed(velocity.y),
  vz: fromExeSpeed(velocity.z),
  heading: 0,
  aim: 0,
  fuse: 5,
  age: 0,
  sinceClick: 0,
  weightless: false,
  gravityCount: 0,
  launchHold: 0,
  spin: { x: 0, y: 0, z: 0 },
  axes: UNTURNED,
  resting: false,
  unturned: false,
  doused: false,
  sink: null
})

const dot = (a: Velocity, b: Velocity): number => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (a: Velocity, b: Velocity): Velocity => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x
})

/** How fast the contact point still slips along the surface, units a frame:
 * `u = v + ω × r` less its part along the normal. */
const slipAfter = (shot: Lobbed, normal: Velocity, lever: Velocity): number => {
  const turn = cross(shot.spin, lever)
  const u = { x: shot.vx + turn.x, y: shot.vy + turn.y, z: shot.vz + turn.z }
  const off = dot(u, normal)
  return perFrame(Math.hypot(u.x - off * normal.x, u.y - off * normal.y, u.z - off * normal.z))
}

/** Flat ground: up is −y in game space, and the contact lies 63 straight
 * under the centre (`movement/heightfield-sphere.md` § On the flat and on a
 * slope: every flat contact is a lifted one). */
const UP = { x: 0, y: -1, z: 0 }
const FLAT = { normal: UP, lever: { x: 0, y: lobLift(RADIUS), z: 0 } }

/** A battle of lobs on flat grass with nothing else in it, and one grenade
 * in it at `place` with `velocity` (units a frame), as a frame begins. */
const battle = (place: Velocity, velocity: Velocity, tile = GRASS): { lobs: Lobs; shot: Lobbed } => {
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0, () => ({ type: tile })),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    },
    () => {}
  )
  expect(lobs.drop(GRENADE, place, 0, 0, 0)).not.toBeNull()
  const shot = lobs.all()[0]
  shot.vx = fromExeSpeed(velocity.x)
  shot.vy = fromExeSpeed(velocity.y)
  shot.vz = fromExeSpeed(velocity.z)
  return { lobs, shot }
}

/** Step the battle at the engine's own step through `frames` of the exe's,
 * calling `seen` once each has ended: a frame is 2.4 steps, so frame n has
 * ended by step ceil(2.4·n) and the next has not. */
const framesOf = (lobs: Lobs, frames: number, seen: (frame: number) => void): void => {
  let steps = 0
  for (let frame = 1; frame <= frames; frame++) {
    while (steps < Math.ceil((frame * FRAME_SECONDS) / STEP_SECONDS - 1e-9)) {
      lobs.update(STEP_SECONDS)
      steps++
    }
    seen(frame)
  }
}

test('every lob that bounces meets the ground as a sphere of 64, the droplet as one of 128', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md — the arms 0x4322AE and 0x432278 of
  // the switch at 0x432211 give the grenades' kinds a sphere of 64; a contact
  // round bursts and a laid charge rests, so neither bounces — and nor does
  // the MINE SHELL's mine-layer, kind 38, which stops dead where it first
  // touches (0x437FA5, 0x4384DF; weapons/laid-charge-rest.md) as the box of
  // 0x432226. The fire-rain droplet, kind 21, bounces too, as a sphere of
  // 128 (0x432232). 59's FIRE BOMB, kind 3, is the one timed lob with a box,
  // 64 × 128 × 64 (0x4322A2): it bursts in the air (lib/game/lobs.ts, `land`,
  // says what is not built of it meeting the ground).
  let bouncers = 0
  for (let skill = 0; skill < 0x200; skill++) {
    const row = lobOf(skill)
    if (!row || row.contact || row.lays === true || isPlanted(skill)) continue
    if (skill === FIRE_BOMB) {
      expect(projectileCollider(row.kind)).toEqual({ box: [64, 128, 64] })
      continue
    }
    bouncers++
    const radius = row.kind === DROPLET_KIND ? 128 : RADIUS
    expect(projectileCollider(row.kind), `skill ${skill}, kind ${row.kind}`).toEqual({ sphere: radius })
  }
  expect(bouncers).toBeGreaterThan(5)
})

test('R1: landing at 40 down it loses μ(1 + e) of that off its travel and bounces e of it', { tag: '@nodata' }, () => {
  const shot = at({ x: 100, y: 40, z: 0 })
  bounceLob(shot, FLAT, GRASS, lobBounce(ROW))
  // exe: static-contact-response.md § Worked from the formula, 0x410F70,
  // 0x414480 — the contact takes 6.3 off its travel and bounces it up at 12.8.
  expect(Math.abs(perFrame(shot.vx) - 93.7)).toBeLessThanOrEqual(0.051)
  expect(Math.abs(-perFrame(shot.vy) - 12.8)).toBeLessThanOrEqual(0.051)
  // …and sets it spinning, under the cap: its contact point still slips.
  expect(Math.hypot(shot.spin.x, shot.spin.y, shot.spin.z)).toBeGreaterThan(0)
  expect(slipAfter(shot, FLAT.normal, FLAT.lever)).toBeGreaterThan(1)
})

test('R1: landing at 80 down the friction stops the contact point, and it leaves rolling', { tag: '@nodata' }, () => {
  // Sitting on flat ground at 100 along and 80 down as a frame begins
  // (static-contact-response.py, `roll(100, -80, 63)`): the frame carries it
  // into the ground, the lift seats it, and it meets the ground with the
  // frame's gravity on top.
  const { lobs, shot } = battle({ x: 0, y: 0, z: 0 }, { x: 100, y: 80, z: 0 })
  framesOf(lobs, 1, () => {})
  // exe: static-contact-response.md § Worked from the formula, 0x4113CB..0x4113F6
  // — the cut is where the contact point stops, `1 + m·k·63²` = 7.48 of what
  // the travel loses: it keeps 86.6 of its 100.
  expect(Math.abs(perFrame(shot.vx) - 86.6)).toBeLessThanOrEqual(0.051)
  // Rolling: spin × 63 = travel, so the contact point no longer slips.
  expect(slipAfter(shot, FLAT.normal, FLAT.lever)).toBeLessThan(1e-6)
})

test('R2: a grenade rolling on flat grass slows by the spin drag, frame by frame', { tag: '@nodata' }, () => {
  // Let go with its centre 100 above flat ground — its place 63 under that,
  // so 37 up — at 100 along and nothing down (static-contact-response.py,
  // `roll(100, 0, 100)`).
  const { lobs, shot } = battle({ x: 0, y: -(100 - lobLift(RADIUS)), z: 0 }, { x: 100, y: 0, z: 0 })
  const along: number[] = []
  const up: number[] = []
  framesOf(lobs, 100, (frame) => {
    along[frame] = perFrame(shot.vx)
    up[frame] = -perFrame(shot.vy)
  })
  // exe: static-contact-response.md § Worked from the formula — it meets the
  // ground in its fourth frame at 40 down: 93.7 along, 12.8 up (0x410F70, 0x414480).
  expect(Math.abs(along[4] - 93.7)).toBeLessThanOrEqual(0.051)
  expect(Math.abs(up[4] - 12.8)).toBeLessThanOrEqual(0.051)
  // exe: the same § — 75 by frame 30, half by frame 95, 48 at frame 100,
  // the drag 0x4147E7, 0x41483C..0x414883 handing each frame's slip to the
  // next contact.
  expect(Math.abs(along[30] - 75)).toBeLessThanOrEqual(1)
  expect(Math.abs(along[95] - 50)).toBeLessThanOrEqual(1)
  expect(along[95]).toBeLessThanOrEqual(50)
  expect(Math.abs(along[100] - 48)).toBeLessThanOrEqual(1)
  // It never stops dead on a bounce: no frame takes a tenth of its travel.
  for (let frame = 2; frame <= 100; frame++) expect(along[frame]).toBeGreaterThan(along[frame - 1] * 0.9)
})

/** A plane at 30°, rising along +x: its normal out of the surface, the fall
 * line down it in the surface, and across it — game space, Y-down. */
const SLOPE = (30 * Math.PI) / 180
const SLOPE_UP = { x: -Math.sin(SLOPE), y: -Math.cos(SLOPE), z: 0 }
const FALL = { x: -Math.cos(SLOPE), y: Math.sin(SLOPE), z: 0 }
const ACROSS = { x: 0, y: 0, z: 1 }
/** How near the slope table's numbers are met: the note prints one decimal
 * of the exe's float32 response, and the slip is printed off its table square
 * root (`static-contact-response.py`). */
const SLOPE_PRINT = 0.1
/** A lifted centre's contact on it: along −n, `63·cos 30° = 54.56` away
 * (`movement/heightfield-sphere.md` § On the flat and on a slope). */
const ON_SLOPE = {
  normal: SLOPE_UP,
  lever: {
    x: -SLOPE_UP.x * lobLift(RADIUS) * Math.cos(SLOPE),
    y: -SLOPE_UP.y * lobLift(RADIUS) * Math.cos(SLOPE),
    z: 0
  }
}

/** A landing at 80 down and 100 along `heading`, on the slope. Units a frame,
 * along the fall line, across, and off the surface. */
const onSlope = (heading: Velocity): { down: number; across: number; off: number; slip: number } => {
  const shot = at({ x: 100 * heading.x, y: 80, z: 100 * heading.z })
  bounceLob(shot, ON_SLOPE, GRASS, lobBounce(ROW))
  const v = { x: perFrame(shot.vx), y: perFrame(shot.vy), z: perFrame(shot.vz) }
  return { down: dot(v, FALL), across: dot(v, ACROSS), off: dot(v, SLOPE_UP), slip: slipAfter(shot, ON_SLOPE.normal, ON_SLOPE.lever) }
}

test('R3: across a slope it keeps nine tenths of its slide and leaves along the normal', { tag: '@nodata' }, () => {
  const left = onSlope({ x: 0, y: 0, z: 1 })
  // exe: static-contact-response.md § A grenade on a slope (0x40C420, 0x414480):
  // arrives 40.0 down, 100.0 across, 69.3 in; leaves 35.9 down, 89.8 across,
  // 22.2 off, still slipping at 43.4.
  expect(Math.abs(left.down - 35.9)).toBeLessThanOrEqual(SLOPE_PRINT)
  expect(Math.abs(left.across - 89.8)).toBeLessThanOrEqual(SLOPE_PRINT)
  expect(Math.abs(left.off - 22.2)).toBeLessThanOrEqual(SLOPE_PRINT)
  expect(Math.abs(left.slip - 43.4)).toBeLessThanOrEqual(SLOPE_PRINT)
})

test('R3: down a slope it keeps 98% of its slide and leaves at 6.2 off', { tag: '@nodata' }, () => {
  const left = onSlope({ x: -1, y: 0, z: 0 })
  // exe: the same table — arrives 126.6 down, 19.3 in; leaves 123.5 down,
  // 6.2 off, still slipping at 108.7.
  expect(Math.abs(left.down - 123.5)).toBeLessThanOrEqual(SLOPE_PRINT)
  expect(Math.abs(left.across)).toBeLessThan(1e-9)
  expect(Math.abs(left.off - 6.2)).toBeLessThanOrEqual(SLOPE_PRINT)
  expect(Math.abs(left.slip - 108.7)).toBeLessThanOrEqual(SLOPE_PRINT)
})

test('R3: thrown up into a slope the friction reaches its cap and it rolls at once', { tag: '@nodata' }, () => {
  const left = onSlope({ x: 1, y: 0, z: 0 })
  // exe: the same table — arrives 46.6 up, 119.3 in; leaves 38.6 up the slope
  // (d = 54.56), 38.2 off, rolling: the cap is reached.
  expect(Math.abs(-left.down - 38.6)).toBeLessThanOrEqual(SLOPE_PRINT)
  expect(Math.abs(left.off - 38.2)).toBeLessThanOrEqual(SLOPE_PRINT)
  expect(left.slip).toBeLessThan(1e-6)
})

test('R3: on a slope the ground touches the sphere along the slope\'s normal, and a sunk one is put back straight up', { tag: '@nodata' }, () => {
  // A plane rising 296 a tile along +x, 30.03° (heightfield-sphere.py's).
  const rise = 296 / 512
  const query = terrain((x) => x * rise)
  const slope = Math.atan(rise)
  const normal = { x: -Math.sin(slope), y: -Math.cos(slope), z: 0 }
  // Sunk 300 into the hillside by the end of a frame.
  const shot = at({ x: 0, y: 0, z: 0 })
  shot.x = 1000
  shot.z = 700
  shot.y = query.height(1000, 700) + 300
  const touched = groundLob(shot, query, RADIUS)
  // exe: movement/heightfield-sphere.md, 0x40ABE9..0x40AC2B — lifted straight
  // up to the ground plus 63 under its centre, x and z untouched.
  expect(shot.x).toBe(1000)
  expect(shot.z).toBe(700)
  expect(shot.y).toBeCloseTo(query.height(1000, 700), 6)
  // exe: the same note, 0x40C420's face arm 0x40DBC8 — the nearest point of the
  // plane: the slope's own normal, the contact `63·cos θ` back along it.
  expect(touched).not.toBeNull()
  const { touch } = touched!
  expect(touch.normal.x).toBeCloseTo(normal.x, 6)
  expect(touch.normal.y).toBeCloseTo(normal.y, 6)
  expect(touch.normal.z).toBeCloseTo(0, 6)
  const d = lobLift(RADIUS) * Math.cos(slope)
  expect(touch.lever.x).toBeCloseTo(-d * normal.x, 4)
  expect(touch.lever.y).toBeCloseTo(-d * normal.y, 4)
  expect(touch.lever.z).toBeCloseTo(0, 4)
})

test('a centre farther than the radius from the ground is not touched', { tag: '@nodata' }, () => {
  // exe: movement/heightfield-sphere.md, 0x40AE4A..0x40AE56 — no contact when
  // nothing is nearer than the radius; on the flat a centre 64 up has none.
  const query = terrain(() => 0)
  const shot = at({ x: 0, y: 0, z: 0 })
  shot.y = -1.5
  expect(groundLob(shot, query, RADIUS)).toBeNull()
  expect(shot.y).toBe(-1.5)
})


/** The centre of a lob over flat ground at 0, Y-down (`lobCentre`). */
const centreUp = (shot: Lobbed): number => lobLift(RADIUS) - shot.y

/** A grenade of skill 19 let go at rest on flat ground of `tile`, its centre
 * `centre` over it and a fuse far longer than the run, stepped `frames` whole
 * frames, a frame a call so each is read on its end: its centre over the
 * ground and its speed up, a frame, at each. */
const lie = (tile: number, centre: number, frames: number): { shot: Lobbed; lobs: Lobs; heights: number[]; ups: number[] } => {
  const { lobs, shot } = battle({ x: 0, y: -(centre - lobLift(RADIUS)), z: 0 }, { x: 0, y: 0, z: 0 }, tile)
  shot.fuse = 60
  const heights: number[] = []
  const ups: number[] = []
  for (let frame = 0; frame < frames; frame++) {
    lobs.update(FRAME_SECONDS)
    heights.push(centreUp(shot))
    ups.push(-perFrame(shot.vy))
  }
  return { shot, lobs, heights, ups }
}

test('#569 R1: a grenade lying on flat ground is never stilled — it bobs, stepped every frame until its fuse', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-push-projectile.md § A grenade lying on the ground
  // — the rest rule 0x415460 never puts a projectile to sleep (`[body+0x46]
  // &= ~0x20` at 0x4322C7, read at 0x415477..0x415480;
  // weapons/laid-charge-rest.md), and the landing switch has no arm for the
  // grenade family (0x437F4B..0x437F57 → 0x43804B): it stays in the step and
  // settles into a bob of two or three frames, its centre over the ground
  // frame by frame. The note's table, kind 24's material on each tile, its
  // script letting it go at rest with its centre 300 over the ground
  // (blast-push-projectile.py § 6, `lie`):
  const bobs: Array<{ tile: number; bob: number[] }> = [
    // tiles 0, 1 (restitution 0.40): 63.00, 70.27, 67.54;
    { tile: GRASS, bob: [63, 70.27, 67.54] },
    // tiles 2, 3, 5, 6 (0.44): 63.00, 70.81, 68.62;
    { tile: 2, bob: [63, 70.81, 68.62] },
    // tiles 4, 7, 10, 11 (0.10): 63.00, 64.48.
    { tile: 10, bob: [63, 64.48] }
  ]
  for (const { tile, bob } of bobs) {
    const { lobs, shot, heights } = lie(tile, 300, 300)
    // Still in the list and never stilled…
    expect(lobs.all(), `tile ${tile}`).toContain(shot)
    expect(shot.resting, `tile ${tile}`).toBe(false)
    // …and its last frames are the bob, each of its heights in turn. The
    // note prints two decimals.
    const tail = heights.slice(-30)
    for (const height of tail) {
      expect(bob.some((one) => Math.abs(one - height) <= 0.01), `tile ${tile}: ${height}`).toBe(true)
    }
    for (const height of bob) {
      expect(tail.some((one) => Math.abs(one - height) <= 0.01), `tile ${tile}: ${height} seen`).toBe(true)
    }
  }
})

test('#569 R1: under 1 a frame it is still stepped — let go on the ground it is sent up every frame', { tag: '@nodata' }, () => {
  // The issue's repro: a grenade whose speed falls under 1 a frame used to be
  // frozen there. Let go at rest with its centre 63 over tile 10, every frame
  // takes it 10 down (0x410F12), the whole-number `y − 64` is under the ground
  // so the lift seats it at 63 (0x40ABFF..0x40AC2B), and the response sends
  // it back up at `e` of its fall (0x414010) — `e` the grenade's 0.80 times
  // the tile's 0.10 (weapons/fire/blast-push-projectile.md § A grenade lying
  // on the ground): from 0.8 up on the first touch to the `10e / (1 + e)` =
  // 0.74 a frame that each frame's touch gives back, never 0.
  const e = ROW.restitution * lobSurface(10).restitution
  const { lobs, shot, heights, ups } = lie(10, lobLift(RADIUS), 100)
  expect(lobs.all()).toContain(shot)
  expect(shot.resting).toBe(false)
  expect(Math.abs(ups[0] - 10 * e)).toBeLessThanOrEqual(0.001)
  for (let frame = 0; frame < heights.length; frame++) {
    expect(Math.abs(heights[frame] - 63), `frame ${frame}`).toBeLessThan(1e-6)
    expect(ups[frame], `frame ${frame}`).toBeGreaterThan(0.7)
  }
  expect(Math.abs(ups[ups.length - 1] - (10 * e) / (1 + e))).toBeLessThanOrEqual(0.001)
})
