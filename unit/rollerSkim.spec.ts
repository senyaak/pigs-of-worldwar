// PHASE 002 (domain) — the ROLLER GRENADE's gravity: off at every landing, back
// nine physics steps after the last. First the skim off water, then the roll on dry
// ground. Pure, no Electron.
//
// Read out of the exe (`weapons/fire/weightless-skim-rows.md` § The ROLLER,
// `weapons/fire/water-skip.md` in the disasm repo): the skim adds a fifth of
// the contact's speed straight up (0x437ED6..0x437F0B); a roller is never in
// state 2, so it runs on past 0x437F10 into the landing code, whose first kind
// switch sends kind 31 to 0x437F6C — gravity off (0x437F6E) and the count
// `[proj+0xB0]` zeroed (0x437F73). Kind 31's own arm of the update adds 1 to
// the count each frame (0x43632E) and gives gravity back when it is exactly 10
// (0x436334, 0x43633F). The step comes before the contacts and the updates
// after them (0x4A8945, 0x4A8955, 0x4A895A).
//
// `lib/game/lobs.ts`, `lib/game/lobFlight.ts` and `lib/game/rollerGravity.ts`
// are on trial.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, PLAIN_GRAVITY, fromExeSpeed } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { bounceLob, lob, lobBounce, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { framesFlown } from '../src/lib/game/frameClock'
import { lobLift } from '../src/lib/game/lobFlight'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { GRAVITY_BACK_AT, countGravityFrame, landingDropsGravity } from '../src/lib/game/rollerGravity'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'

/** 22 ROLLER GRENADE: kind 31 (lib/game/grenade.ts, id 419). */
const ROLLER = 22
/** 19 GRENADE: kind 24, which skims and arcs (gravity from birth, never taken
 * off: weightless-skim-rows.md § Row by row). */
const GRENADE = 19
/** Gravity over one of the exe's frames, units a second (`endLobFrame`). */
const FRAME_FALL = PLAIN_GRAVITY * FRAME_SECONDS
/** The water's surface met straight below a sphere of 64, as the battle meets
 * it (`levelTouch` in lib/game/lobs.ts). */
const FLAT = { normal: { x: 0, y: -1, z: 0 }, lever: { x: 0, y: lobLift(64), z: 0 } }

interface Rig {
  lobs: Lobs
  shot: Lobbed
  heard: BattleEvent[]
}

/** Flat water of type 4 at height 0. */
const water = (): TerrainQuery =>
  terrain(
    () => 0,
    () => ({ type: TILE_WATER | 4 })
  )

/** A battle of lobs over `query`, with one lob of `skill` at `place` moving at
 * `velocity` exe units a frame. */
function rig(
  skill: number,
  place: { x: number; y: number; z: number },
  velocity: { x: number; y: number },
  query: TerrainQuery = water()
): Rig {
  const heard: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query,
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    },
    (event) => heard.push(event)
  )
  expect(lobs.drop(skill, place, 0, 0, 0)).not.toBeNull()
  const shot = lobs.all()[0]
  shot.vx = fromExeSpeed(velocity.x)
  shot.vy = fromExeSpeed(velocity.y)
  shot.vz = 0
  return { lobs, shot, heard }
}

/** Step the battle at the engine's own step until `shot` has flown `frames`
 * of the exe's frames. Its velocity changes only at a frame's end. */
const flyTo = (lobs: Lobs, shot: Lobbed, frames: number): void => {
  while (framesFlown(shot.age) < frames) lobs.update(STEP_SECONDS)
}

/** Its upward speed at the end of each of frames 1..`frames`, units a second
 * (Y-down, so up is negative). */
const climbs = (lobs: Lobs, shot: Lobbed, frames: number): number[] => {
  const out: number[] = []
  for (let frame = 1; frame <= frames; frame++) {
    flyTo(lobs, shot, frame)
    out.push(shot.vy)
  }
  return out
}

/** What the skim at 200 along and 60 down leaves a lob of `skill`: the tile's
 * response with the row's pair times water's (0x414010, before the handler),
 * then the kick of 41 up — 208.8 in all, `ftol` 208, a fifth as integers
 * (water-skip.md, 0x437ED6..0x437F0B). */
const afterSkim = (skill: number): number => {
  const row = lobOf(skill)!
  const responded = lob(skill, { x: 0, y: 0, z: 0 }, 0, 0, 0, () => 0)!
  responded.vx = fromExeSpeed(200)
  responded.vy = fromExeSpeed(60)
  bounceLob(responded, FLAT, 4, lobBounce(row))
  return responded.vy - fromExeSpeed(41)
}

test('R1: a ROLLER that skims climbs at the kick for the nine steps after, with no gravity', { tag: '@nodata' }, () => {
  // 50 down a frame and the frame's gravity of 10 before the contact: it meets
  // the water at 200 along and 60 down at the end of frame 1, and skims.
  const { lobs, shot, heard } = rig(ROLLER, { x: 0, y: -1, z: 0 }, { x: 200, y: 50 })
  const vy = climbs(lobs, shot, 10)
  expect(heard.filter((one) => one.kind === 'skimmed')).toHaveLength(1)
  // exe: weapons/fire/water-skip.md, 0x437ED6..0x437F0B — a fifth of the
  // arrival's 208 up; the roller's 4/4096 pair leaves almost nothing of the
  // fall (weightless-skim-rows.md § What the contact leaves).
  const kick = afterSkim(ROLLER)
  expect(kick).toBeCloseTo(-fromExeSpeed(41), 0)
  expect(vy[0]).toBeCloseTo(kick, 6)
  // exe: weightless-skim-rows.md § The ROLLER, 0x437F6E (gravity off at the
  // skim) and 0x436334 (back only on the count of 10): the steps of frames
  // 2..10, the nine after the skim's, add no gravity.
  for (let frame = 2; frame <= 10; frame++) expect(vy[frame - 1], `frame ${frame}`).toBeCloseTo(kick, 6)
  // …so it has risen straight at the kick from the surface it skimmed at the
  // end of frame 1 (frame 11's own gravity comes only at that frame's end).
  expect(shot.y).toBeCloseTo(kick * (shot.age - FRAME_SECONDS), 3)
  expect(shot.vx).toBeGreaterThan(fromExeSpeed(199))
})

test('R2: on the tenth update gravity is back, and the ROLLER arcs', { tag: '@nodata' }, () => {
  const { lobs, shot } = rig(ROLLER, { x: 0, y: -1, z: 0 }, { x: 200, y: 50 })
  const vy = climbs(lobs, shot, 13)
  const kick = afterSkim(ROLLER)
  // exe: weightless-skim-rows.md § The ROLLER, 0x43632E..0x43633F — the skim's
  // own update leaves the count at 1, the update of frame 10 makes it 10 and
  // gives gravity back, so the step of frame 11 is the first with it: 10 a
  // frame squared again (0x410F12), every frame after.
  expect(vy[10]).toBeCloseTo(kick + FRAME_FALL, 6)
  expect(vy[11]).toBeCloseTo(kick + 2 * FRAME_FALL, 6)
  expect(vy[12]).toBeCloseTo(kick + 3 * FRAME_FALL, 6)
})

test('UNCHANGED: a GRENADE that skims the same way has gravity at once and arcs', { tag: '@nodata' }, () => {
  // exe: weightless-skim-rows.md § What decides it — the landing code's first
  // switch sends every kind but 31 (and the stilled ones) to 0x43804B, which
  // does nothing to gravity.
  const { lobs, shot } = rig(GRENADE, { x: 0, y: -1, z: 0 }, { x: 200, y: 50 })
  const vy = climbs(lobs, shot, 3)
  const kick = afterSkim(GRENADE)
  expect(vy[0]).toBeCloseTo(kick, 6)
  expect(vy[1]).toBeCloseTo(kick + FRAME_FALL, 6)
  expect(vy[2]).toBeCloseTo(kick + 2 * FRAME_FALL, 6)
})

test('R1: a ROLLER meeting water RISING gets no kick, but loses its gravity all the same', { tag: '@nodata' }, () => {
  // exe: water-skip.md § Which rows skip — a rising contact jumps straight to
  // 0x437F10 (0x437E70), and any state but 2 falls on into the landing code at
  // 0x437F1D, whose switch takes kind 31 to 0x437F6C (weightless-skim-rows.md).
  // Under the surface and climbing 50 a frame at 400 along, it meets the water
  // at the end of frame 1 at 400 along and 40 up.
  const { lobs, shot, heard } = rig(ROLLER, { x: 0, y: 200, z: 0 }, { x: 400, y: -50 })
  const vy = climbs(lobs, shot, 11)
  expect(heard.filter((one) => one.kind === 'skimmed')).toHaveLength(0)
  const rise = fromExeSpeed(-50) + FRAME_FALL
  for (let frame = 1; frame <= 10; frame++) expect(vy[frame - 1], `frame ${frame}`).toBeCloseTo(rise, 6)
  expect(vy[10]).toBeCloseTo(rise + FRAME_FALL, 6)
})

test('the count: back on exactly 10, restarted by a landing, and nothing for another kind', { tag: '@nodata' }, () => {
  const roller = lob(ROLLER, { x: 0, y: 0, z: 0 }, 0, 0, 0, () => 0)!
  const rollerRow = lobOf(ROLLER)!
  // exe: weightless-skim-rows.md § What decides it — row +0x24 = 1, gravity
  // from birth; the constructor zeroes the count (0x432134).
  expect(roller.weightless).toBe(false)
  expect(roller.gravityCount).toBe(0)
  landingDropsGravity(roller, rollerRow)
  expect(roller.weightless).toBe(true)
  // exe: 0x436334 — the call only when the count equals 10.
  expect(GRAVITY_BACK_AT).toBe(10)
  for (let update = 1; update < 10; update++) countGravityFrame(roller, rollerRow)
  expect(roller.weightless).toBe(true)
  // A second landing in the weightless steps zeroes the count again (0x437F73).
  landingDropsGravity(roller, rollerRow)
  expect(roller.gravityCount).toBe(0)
  for (let update = 1; update < 10; update++) countGravityFrame(roller, rollerRow)
  expect(roller.weightless).toBe(true)
  countGravityFrame(roller, rollerRow)
  expect(roller.weightless).toBe(false)
  // Past 10 the count runs on and gives nothing back twice.
  countGravityFrame(roller, rollerRow)
  expect(roller.gravityCount).toBe(11)
  // exe: 0x437F4B — every other kind's arm leaves gravity alone, and only
  // kind 31's update counts (0x436316).
  const grenade = lob(GRENADE, { x: 0, y: 0, z: 0 }, 0, 0, 0, () => 0)!
  landingDropsGravity(grenade, lobOf(GRENADE)!)
  countGravityFrame(grenade, lobOf(GRENADE)!)
  expect(grenade.weightless).toBe(false)
  expect(grenade.gravityCount).toBe(0)
})

// THE SAME RULE ON DRY GROUND (#934, `weapons/fire/roller-dry-ground.md` in the
// disasm repo). Every ground touch goes through the landing code, one that is not
// closing among them (0x4076E9, 0x437F1D), so a ROLLER that rolls never has
// gravity: 0x437F6C takes it off and 0x437F73 zeroes the count on every frame.
// Where the ground falls away the last touch's nine weightless steps carry it
// straight on. The numbers are the note's own, measured on the exe's sphere slot
// 0x40AB10 and response 0x414010 over ground that changes along x only, grass.

/** One of the exe's frames of a roller, its speeds units a frame, up positive. */
interface Rolled {
  x: number
  /** Its centre over the ground under it, and over height 0. */
  over: number
  height: number
  along: number
  climb: number
  speed: number
  /** Whether the ground touched it: the count zeroed, then the frame's own one. */
  touched: boolean
}

type Profile = (x: number) => number

/** A roller put down rolling on `ground` at `x`, or `up` over it, as it arrives
 * from its throw: gravity on and the count past 10. */
function roller(ground: Profile, x: number, speed: number, up = 0, down = 0): Rig {
  const made = rig(ROLLER, { x, y: -ground(x) - up, z: 100 }, { x: speed, y: down }, terrain(ground))
  made.shot.gravityCount = 11
  return made
}

/** Its next `frames` frames. */
function roll({ lobs, shot }: Rig, ground: Profile, frames: number): Rolled[] {
  const out: Rolled[] = []
  const began = framesFlown(shot.age)
  for (let frame = 1; frame <= frames; frame++) {
    flyTo(lobs, shot, began + frame)
    // The step that ends a frame flies a piece of the next one: taken back out.
    const since = shot.age - (began + frame) * FRAME_SECONDS
    const x = shot.x - shot.vx * since
    const height = lobLift(64) - (shot.y - shot.vy * since)
    const along = shot.vx * FRAME_SECONDS
    const climb = -shot.vy * FRAME_SECONDS
    out.push({ x, height, over: height - ground(x), along, climb, speed: Math.hypot(along, climb), touched: shot.gravityCount === 1 })
  }
  return out
}

const FLAT_GROUND: Profile = () => 0
/** Flat to x = 0, then `rise` a tile of 512 up (or down, negative). */
const bend = (rise: number): Profile => (x) => (Math.max(0, x) / 512) * rise
/** What a slope rises over a tile, for the note's four slopes: 5.1, 10.4, 20.0
 * and 30.0 degrees (roller-dry-ground.py: 2 · 23, 47, 93 and 148 over 512). */
const SLOPES = { 5.1: 46, 10.4: 94, 20: 186, 30: 296 }
const angle = (rise: number): number => Math.atan(rise / 512)
/** Where the note puts one down before a brink (roller-dry-ground.py). */
const before = (speed: number): number => Math.max(3 * speed, 60)

test('dry R1: a ROLLER rolls straight on at its landing speed until its fuse', { tag: '@nodata' }, () => {
  // exe: roller-dry-ground.md § On the flat — a touch on every frame, the centre at
  // 63, 24.996 and 149.996 a frame after 100 frames.
  for (const speed of [25, 150]) {
    const rows = roll(roller(FLAT_GROUND, -14000, speed), FLAT_GROUND, 100)
    expect(rows.every((row) => row.touched)).toBe(true)
    for (const row of rows) expect(row.over).toBeCloseTo(63, 2)
    expect(rows[99].along).toBeCloseTo(speed - 0.004, 3)
  }
  // exe: § The fuse and the sound — it goes off on frame 156 at the earliest (a roll
  // of 0), having rolled at 100 all the way.
  const made = roller(FLAT_GROUND, -8000, 100)
  while (made.lobs.live() > 0) made.lobs.update(STEP_SECONDS)
  const burst = made.heard.find((one) => one.kind === 'detonated')
  if (burst?.kind !== 'detonated') throw new Error('the roller never went off')
  const frames = (burst.at.x + 8000) / 100
  expect(frames).toBeGreaterThan(154.9)
  expect(frames).toBeLessThan(163)
})

test('dry R2: at rest on a slope a ROLLER creeps down at 10 sin(theta), never faster', { tag: '@nodata' }, () => {
  // exe: roller-dry-ground.md § At rest on a slope — the one frame of gravity before
  // the first touch is all it ever gets.
  for (const [rise, creep, moved] of [[46, 0.891, 88], [94, 1.802, 176], [186, 3.411, 318]]) {
    const slope: Profile = (x) => (x / 512) * rise
    const rows = roll(roller(slope, 4000, 0), slope, 100)
    expect(creep).toBeCloseTo(10 * Math.sin(angle(rise)), 1)
    expect(rows.every((row) => row.touched)).toBe(true)
    for (const row of rows.slice(10)) expect(row.speed, `rise ${rise}`).toBeCloseTo(creep, 2)
    expect(Math.abs(4000 - rows[99].x - moved), `rise ${rise}`).toBeLessThan(1)
  }
})

test('dry R2: up a slope a ROLLER climbs at cos(theta) of its speed and never rolls back', { tag: '@nodata' }, () => {
  // exe: roller-dry-ground.md § Up a slope — 50 a frame becomes 49.17 on 10.4
  // degrees and 46.99 on 20.0, and stays it.
  for (const [rise, climbs] of [[94, 49.17], [186, 46.99]]) {
    const rows = roll(roller(bend(rise), -1000, 50), bend(rise), 120)
    expect(climbs).toBeCloseTo(50 * Math.cos(angle(rise)), 1)
    expect(rows.every((row) => row.touched)).toBe(true)
    for (const row of rows.slice(-90)) expect(row.speed, `rise ${rise}`).toBeCloseTo(climbs, 1)
    expect(rows[119].climb).toBeGreaterThan(0)
  }
})

test('dry R2 R3: over a crest it sails level for nine frames, falls, then keeps its speed down the slope', { tag: '@nodata' }, () => {
  // exe: roller-dry-ground.md § Over a crest onto a downhill slope — the slope, the
  // speed, the frames off the ground, the highest over the slope, and its speed down
  // the slope once back on.
  const table: [keyof typeof SLOPES, number, number, number, number][] = [
    [5.1, 25, 11, 86, 27.6],
    [5.1, 100, 14, 153, 104.9],
    [10.4, 25, 12, 109, 31.8],
    [10.4, 50, 14, 155, 60.0],
    [10.4, 100, 17, 255, 114.6],
    [20, 25, 14, 154, 44.0],
    [20, 50, 17, 253, 77.7],
    [20, 100, 22, 475, 141.8],
    [30, 25, 16, 212, 61.7],
    [30, 100, 27, 780, 181.6]
  ]
  for (const [degrees, speed, off, highest, after] of table) {
    const what = `${degrees} at ${speed}`
    const ground = bend(-SLOPES[degrees])
    const rows = roll(roller(ground, -before(speed), speed), ground, speed < 50 ? 90 : 40)
    const left = rows.findIndex((row) => !row.touched)
    const back = rows.findIndex((row, at) => at > left && row.touched)
    expect(back - left, what).toBe(off)
    for (const row of rows.slice(left, left + 9)) expect(row.climb, what).toBeCloseTo(0, 1)
    expect(Math.abs(Math.max(...rows.map((row) => row.over)) - highest), what).toBeLessThan(1)
    // …and from there on it touches every frame and runs no faster.
    expect(rows.slice(back).every((row) => row.touched), what).toBe(true)
    for (const row of rows.slice(back + 1)) expect(Math.abs(row.speed - after), what).toBeLessThan(0.1)
  }
})

test('dry R3 R4: off a ledge it flies level for nine frames, falls at 10 a frame squared, and does not bounce', { tag: '@nodata' }, () => {
  // exe: roller-dry-ground.md § Off a ledge — a plateau to x = 1024, its face down to
  // the floor at 1536: the drop, the speed, where the nine level frames end, the
  // frames with gravity, where it comes down, and its speed after that landing.
  const table: [number, number, number, number, number, number][] = [
    [512, 10, 1124, 6, 1184, 49.5],
    [512, 25, 1249, 10, 1499, 88.4],
    [512, 50, 1474, 11, 2024, 50.0],
    [512, 100, 1924, 11, 3024, 100.0],
    [512, 200, 2824, 11, 5024, 200.0],
    [1024, 25, 1249, 15, 1624, 24.9],
    [1024, 100, 1924, 15, 3424, 99.9],
    [256, 25, 1249, 7, 1424, 53.6]
  ]
  for (const [drop, speed, level, falling, down, after] of table) {
    const what = `${drop} at ${speed}`
    const ledge: Profile = (x) => drop * Math.min(1, Math.max(0, (1536 - x) / 512))
    const rows = roll(roller(ledge, 1024 - before(speed), speed), ledge, 45)
    const left = rows.findIndex((row) => !row.touched)
    const back = rows.findIndex((row, at) => at > left && row.touched)
    const flight = rows.slice(left, left + 9)
    for (const row of flight) expect(Math.abs(row.height - rows[left - 1].height), what).toBeLessThan(0.1)
    expect(Math.abs(flight[8].x - level), what).toBeLessThan(1)
    expect(back - (left + 8), what).toBe(falling)
    // exe: 0x43633F on the count of 10 — every step from the tenth adds 10 down
    // (0x410F12).
    for (let at = left + 9; at < back; at++) {
      expect(rows[at].climb - rows[at - 1].climb, what).toBeCloseTo(-10, 6)
    }
    expect(Math.abs(rows[back].x - down), what).toBeLessThan(1)
    expect(Math.abs(rows[back].speed - after), what).toBeLessThan(0.1)
  }
})

test('dry R3: off a ramp it rises along its line for nine frames, then arcs over', { tag: '@nodata' }, () => {
  // exe: roller-dry-ground.md § Off the top of a ramp — at 50 up four tiles to a flat
  // top at x = 2048: the climb it leaves at, the nine frames' rise, the highest over
  // the top, where it lands and what it rolls on at.
  for (const [rise, climb, rises, highest, lands, after] of [
    [94, 8.88, 80, 148, 2757, 48.3],
    [186, 16.05, 144, 222, 2782, 44.1]
  ]) {
    const what = `rise ${rise}`
    const ramp: Profile = (x) => (Math.min(2048, Math.max(0, x)) / 512) * rise
    const rows = roll(roller(ramp, -300, 50), ramp, 90)
    const left = rows.findIndex((row) => !row.touched)
    const back = rows.findIndex((row, at) => at > left && row.touched)
    for (const row of rows.slice(left, left + 8)) expect(row.climb, what).toBeCloseTo(climb, 1)
    expect(Math.abs(rows[left + 8].height - rows[left - 1].height - rises), what).toBeLessThan(1)
    // Within 2: the exe's lift works in whole numbers and leaves the centre up to 2
    // lower on a slope than the remake's (the note's run: 61.1 over the ramp, not 63).
    expect(Math.abs(Math.max(...rows.slice(left).map((row) => row.over)) - highest), what).toBeLessThan(2)
    expect(Math.abs(rows[back].x - lands), what).toBeLessThan(1)
    for (const row of rows.slice(back)) expect(Math.abs(row.along - after), what).toBeLessThan(0.1)
  }
})

test('dry R4: a ROLLER landing from the air loses only the speed into the ground', { tag: '@nodata' }, () => {
  // exe: roller-dry-ground.md § On the flat — 100 along and 80 down from 400 over the
  // ground, the first touch leaves (99.949, +0.051), and it never leaves the ground again.
  const rows = roll(roller(FLAT_GROUND, -14000, 100, 400, 80), FLAT_GROUND, 40)
  const landed = rows.findIndex((row) => row.touched)
  expect(rows[landed].along).toBeCloseTo(99.949, 3)
  expect(rows[landed].climb).toBeCloseTo(0.051, 3)
  expect(rows.slice(landed).every((row) => row.touched)).toBe(true)
  expect(rows[39].along).toBeCloseTo(99.949, 2)
})

test('dry R5: it clicks every fourth frame as it rolls, and not while it floats', { tag: '@nodata' }, () => {
  // exe: roller-dry-ground.md § The fuse and the sound, 0x438103, 0x438107 — over 10 a
  // frame, and four updates at least since the last click.
  const ledge: Profile = (x) => 512 * Math.min(1, Math.max(0, (1536 - x) / 512))
  const made = roller(ledge, 1024 - 40 * 25, 25)
  const clicked: number[] = []
  const floated: number[] = []
  for (let frame = 1; frame <= 60; frame++) {
    made.heard.length = 0
    const [row] = roll(made, ledge, 1)
    if (made.heard.some((one) => one.kind === 'lobBounced')) clicked.push(frame)
    if (!row.touched) floated.push(frame)
  }
  const rolling = clicked.filter((frame) => frame < floated[0])
  expect(rolling.length).toBeGreaterThanOrEqual(9)
  for (let at = 1; at < rolling.length; at++) expect(rolling[at] - rolling[at - 1]).toBe(4)
  expect(floated.length).toBeGreaterThan(9)
  expect(clicked.filter((frame) => floated.includes(frame))).toEqual([])
})

test('dry UNCHANGED: a GRENADE keeps its gravity on the ground', { tag: '@nodata' }, () => {
  // exe: roller-dry-ground.md § The rule, per touch, 0x437F4B — only kind 31 is sent
  // to the arm that takes gravity off.
  const { lobs, shot } = rig(GRENADE, { x: 0, y: 0, z: 100 }, { x: 50, y: 0 }, terrain(FLAT_GROUND))
  flyTo(lobs, shot, 5)
  expect(shot.weightless).toBe(false)
})
