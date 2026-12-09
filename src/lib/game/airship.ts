// THE STRIKE AIRSHIP's flight — one airship sent by 58 AIR STRIKE, 59 CLUSTER
// AIR STRIKE or 57 SPECIAL OPS, from where it comes in to where it leaves the map, a frame at a
// time.
//
// Read in `objects/airship.md` (the disasm repo): the sender 0x470430, the
// flight controller 0x49CBE0 that every frame of an airship with cargo runs,
// and the over-the-target routine 0x49B000 it calls while it hovers, whose arm
// for cargo 1 (0x49B48E) lets the bombs go, whose arm for cargo 2 (0x49B286)
// lets the fire bombs go, and whose arm for cargo 4 (0x49B05F) lets the pig
// go. What the player sees:
//
// - it appears 16384 units back from the target along the strike's bearing,
//   2048 over the highest ground of the map, and flies straight at the
//   target at 128 a frame, slowing to 16 over the last 2560;
// - it stops dead over the target and lets go five bombs, one every five
//   frames, fanned fore and aft along its course — three fire bombs, for 59,
//   at the middle three of those pitches — or, carrying a pig, lets
//   the pig fall on the fifth frame; then it speeds up again, flying on the
//   way it came, up to 256 a frame;
// - once past ±15871 it climbs, and thirty-five frames later it leaves,
//   climbing faster, and is gone past ±31230;
// - its engine drone fades in as it appears, follows its speed, drops to a
//   murmur while it hovers, and fades away as it leaves.
//
// The exe's own arithmetic, because where the bombs land hangs on it: x and z
// whole units, every distance and every step truncated, angles in 4096ths
// (`along` and `bearingOf`). x and z are the exe's own (lib/formats/pog.ts
// says why the map is not mirrored); y is game space, Y-down.
//
// **Its heights are the exe's object units, whole.** The remake keeps the
// ground at the PMG's own height where the exe doubles it (lib/game/terrain.ts,
// `HEIGHT_SCALE`), and a height against the ground normally goes through
// `fromExeY`. Not here: the airship's art reaches 1017 under its centre and its
// box 1024 (`objects/vehicle-art.md`, `HULL_SHAPES`), both in object units the
// remake draws whole, and 0x800 halved would hang that hull 7 units over the
// highest ground. So the 2048 over the ceiling, the climbs and the drop under
// the hull are taken as they are, in the units of the thing they move.
//
// Pure: one exe frame (`FRAME_SECONDS`) per `stepAirship`.

import { HULL_SHAPES } from './vehicles'
import { PIG_RADIUS } from './obstacles'
import type { Point } from './pose'
import { ANGLE_UNITS, bearingOf } from './targeting'
import { along } from './targetView'

/** The airship's vehicle kind, AIRSHIP1 (lib/game/vehicles.ts). */
export const AIRSHIP_KIND = 5

/** How far back from the target it comes in: 0x4000 along the strike's
 * bearing turned round, `(−0x400 − bearing) & 0xFFF` (0x470472). */
export const STRIKE_BACK = 0x4000
/** …at the map's ceiling `[map+0x30]` plus 0x800 for kind 5 (0x4704A8) — the
 * ceiling being the highest ground (`TerrainQuery.peak`). */
export const STRIKE_HEIGHT = 0x800
/** Its speed, `[veh+0xB4]`, as it is sent (0x47050E). */
export const STRIKE_SPEED = 0x80

/** Inbound, the hull is turned onto the target while it is further than this,
 * flat (0x49CDF0). */
export const TURN_FROM = 0x200
/** Under 0xA00 and over 0x80 of the target the speed falls by a 32nd a frame,
 * to no less than 16 (0x49D35B..0x49D395). */
export const SLOW_FROM = 0xa00
export const SLOW_TO = 0x80
export const SLOW_FLOOR = 0x10
/** It has arrived inside `max(speed + 8, 0x88)` (0x49D304..0x49D314). */
export const ARRIVE_SLACK = 8
export const ARRIVE_FLOOR = 0x88
/** Hover frames: the cargo arm is run while the count is under 35
 * (0x49D2D6). */
export const HOVER_FRAMES = 0x23
/** Leaving, the speed grows by a 31st a frame up to 256 (0x49D3C2..0x49D3E0). */
export const LEAVE_CAP = 0x100

/** Once outside ±15871 on x or z (0x49D0E8..0x49D157) it climbs 32 a frame
 * (0x49D18D) and counts; past 35 frames (with cargo) it leaves (0x49D1B6). */
export const KEEP_WITHIN = 0x3dff
export const OUT_CLIMB = 0x20
export const OUT_FRAMES = 0x23
/** Leaving, it climbs 64 a frame (0x49CC60) and is gone past ±31230
 * (0x49CC9E..0x49CD0B). */
export const LEAVE_CLIMB = 0x40
export const GONE_PAST = 0x79fe
/** x is moved only while inside ±31742, and z only with it (0x49CF1D..0x49CF51). */
export const MOVE_WITHIN = 0x7bfe

/** The drone's ramp, `[veh+0x176]` = 0x50 with cargo (0x499ED8): it steps 4 a
 * frame from 0 (0x499A20), starts the sound at 0x18 and fades it in to 0x50
 * (0x49CF99..0x49D021). */
export const DRONE_RAMP = 0x50
export const DRONE_START = 0x18
export const DRONE_STEP = 4

/** The bombs: one each fifth hover frame (`count % 5`, 0x49B4B3 and
 * 0x49B2AB) while fewer than the load are away. */
export const BOMB_EVERY = 5
/** The bomb's charge, half the gauge (0x49B514..0x49B525; cargo 2's
 * 0x49B30E..0x49B31F the same). */
export const BOMB_CHARGE = 0x800
/** It leaves `y − radius − 0x20` under the airship (0x49B597..0x49B599), the
 * radius being its collider's `[shape+0x24]` (0x49B01E..0x49B040) — 1024 for
 * kind 5 (`HULL_SHAPES`). */
export const DROP_GAP = 0x20
export const AIRSHIP_RADIUS = HULL_SHAPES[AIRSHIP_KIND].up

/** What it carries, `[veh+0x138]` — the sender's second argument: 1 for 58
 * AIR STRIKE (0x47CD33), 2 for 59 CLUSTER AIR STRIKE (0x47CD5F), 4 for 57
 * SPECIAL OPS (0x469B58). */
export enum Cargo {
  Bombs = 1,
  FireBombs = 2,
  Pig = 4
}

/** The cargoes that are bombs. */
export type BombCargo = Cargo.Bombs | Cargo.FireBombs

/**
 * What each bomb cargo's arm of 0x49B000 lets go. The two arms are the same
 * code with four numbers apart (`objects/airship.md` § Over the target):
 * cargo 1, 0x49B48E, and cargo 2, 0x49B286 — the same pushes, the same charge
 * and yaw, the same drop under the hull and the same `L_MORT` tail
 * (0x49B489 → 0x49B693).
 */
export interface BombLoad {
  /** How many go, counted on the airship: 5 (0x49B4C3) or 3 (0x49B2BB). */
  count: number
  /** The hover count at which the hover is cut short and the speed given back:
   * 25 (0x49B48E) or 15 (0x49B286). */
  last: number
  /** The aim is `((n − back) << 9) & 0xFFF` for the n-th: 4 (0x49B568) or 3
   * (0x49B362). */
  back: number
  /** Which one is handed the camera, if the camera is still on the airship:
   * the one made with 2 already away (0x49B5E1) or 1 (0x49B3DB). */
  followed: number
}

export const BOMB_LOADS: Record<BombCargo, BombLoad> = {
  [Cargo.Bombs]: { count: 5, last: 0x19, back: 4, followed: 2 },
  [Cargo.FireBombs]: { count: 3, last: 0x0f, back: 3, followed: 1 }
}

/** Cargo 4 (0x49B05F): the pig goes on hover count 5, while it is still
 * aboard (0x49B07E..0x49B093), and at count 15 the hover is cut short and the
 * speed given back (0x49B05F..0x49B078) — ten frames after the drop. */
export const PIG_DROP = 5
export const PIG_LAST = 0x0f
/**
 * The pig's own half-height, its collider's `[shape+0x24]`, which the drop
 * takes off under the airship's too (0x49B0AF..0x49B0D7, 0x49B142): the pig's
 * box is 170 (0x4A8F02, `movement/sweep.md`), a half-extent of 85 on every
 * axis (`movement/collision-box.md`) — the number lib/game/obstacles.ts reads
 * as the pig's radius.
 */
export const PIG_HALF = PIG_RADIUS
/** `Pig::DropFromAirship` SETS the pig's velocity to ten a frame at pitch
 * 0xC00, straight down (0x471685..0x471696). */
export const PIG_DROP_SPEED = 10

/** One airship in the air. */
export interface Airship {
  x: number
  /** Game space, Y-down. */
  y: number
  z: number
  /** Which way the hull points, 4096ths, forward `(cos a, sin a)` — what it
   * flies along (0x49CE66). */
  heading: number
  /** `[veh+0x148]`, `(0x400 − bearing) & 0xFFF` (0x49996C): the yaw every
   * bomb leaves on. */
  yaw: number
  /** Where it is going, `[veh+0x168..0x16C]`. */
  target: { x: number; z: number }
  /** What it carries, `[+0x138]`, and — cargo 4 — whether the pig is still
   * aboard, `[+0x13C]` (written by 0x469B61, cleared by the drop at
   * 0x49B1CD). */
  cargo: Cargo
  aboard: boolean
  /** `[veh+0xB4]`, and `[veh+0xB8]` where it is parked while it hovers. */
  speed: number
  parked: number
  /** `[+0x178]` ARRIVED, `[+0x140]` HOVERING, `[+0x144]` the hover count,
   * `[+0x14C]` the bombs away, `[+0x17C]` the frames outside. */
  arrived: boolean
  hovering: boolean
  count: number
  dropped: number
  outside: number
  /** `[+0x170]` 2, LEAVING; and gone (`[+0x31]`). */
  leaving: boolean
  gone: boolean
  /** The drone's ramp `[+0x174]`, whether the sound is on (`[+0x20]`), and
   * its volume and pitch, 100 nominal. */
  ramp: number
  playing: boolean
  volume: number
  pitch: number
}

/** A bomb let go: where, the aim (the exe's 4096ths pitch, 0 level, 0x400
 * up), the yaw (4096ths, forward `(cos a, sin a)`) and the charge — and
 * whether it is the one the arm hands the camera (`BombLoad.followed`). */
export interface BombDrop {
  cargo: BombCargo
  at: Point
  aim: number
  yaw: number
  charge: number
  followed: boolean
}

/** The pig let go: where its SOLES start (game space, Y-down, the quantity
 * `Pig.position` carries) and its yaw — the exe's `[pig+0x174]`, the field
 * the press's turn to face writes (0x4940FD), in the same 4096ths. */
export interface PigDrop {
  cargo: Cargo.Pig
  at: Point
  yaw: number
}

/** Whatever it let go this frame. */
export type CargoDrop = BombDrop | PigDrop

const turn = (a: number): number => a & (ANGLE_UNITS - 1)

/** 0x44E850 between the airship and its target, the target at the airship's
 * own height: flat, over whole units, truncated. */
const flat = (ship: Airship): number => {
  const dx = ship.target.x - Math.trunc(ship.x)
  const dz = ship.target.z - Math.trunc(ship.z)
  return Math.trunc(Math.sqrt(dx * dx + dz * dz))
}

/**
 * 0x470430 with kind 5 and `cargo`: the airship `STRIKE_BACK` back from the
 * target along the bearing turned round, `STRIKE_HEIGHT` over `ceiling` (the
 * map's highest ground, game Y-down), headed `(0x400 − bearing)`, which is
 * straight at the target. Cargo 4 has the pig aboard from the start (0x469B61).
 */
export function launchAirship(target: Point, bearing: number, ceiling: number, cargo: Cargo): Airship {
  const to = { x: Math.trunc(target.x), z: Math.trunc(target.z) }
  const back = along(STRIKE_BACK, turn(-0x400 - bearing))
  const yaw = turn(0x400 - bearing)
  return {
    x: to.x + back.x,
    y: ceiling - STRIKE_HEIGHT,
    z: to.z + back.z,
    heading: yaw,
    yaw,
    target: to,
    cargo,
    aboard: cargo === Cargo.Pig,
    speed: STRIKE_SPEED,
    parked: STRIKE_SPEED,
    arrived: false,
    hovering: false,
    count: 0,
    dropped: 0,
    outside: 0,
    leaving: false,
    gone: false,
    ramp: 0,
    playing: false,
    volume: 0,
    pitch: 0
  }
}

/** Whether it holds the turn: `[0x537FC0] = 1` while it is inbound
 * (0x49CBFD) and while it hovers (0x49D2C9) — the flag the post-blow wait
 * tests first (`turns/aftermath.md`). */
export const holdsTurn = (ship: Airship): boolean => !ship.gone && (!ship.arrived || ship.hovering)

/** The cargo arm for 58, 0x49B48E, or for 59, 0x49B286, on hover count
 * `ship.count`. */
const bombs = (ship: Airship, cargo: BombCargo): BombDrop | null => {
  const load = BOMB_LOADS[cargo]
  if (ship.count === load.last) {
    ship.count = HOVER_FRAMES
    ship.speed = ship.parked
  }
  if (ship.count % BOMB_EVERY !== 0 || ship.dropped >= load.count) return null
  const drop: BombDrop = {
    cargo,
    at: { x: Math.trunc(ship.x), y: Math.trunc(ship.y) + AIRSHIP_RADIUS + DROP_GAP, z: Math.trunc(ship.z) },
    aim: turn((ship.dropped - load.back) << 9),
    yaw: ship.yaw,
    charge: BOMB_CHARGE,
    followed: ship.dropped === load.followed
  }
  ship.dropped++
  return drop
}

/**
 * The cargo arm for 57, 0x49B05F, on hover count `ship.count`.
 *
 * The pig's box goes at the airship's x and z, its own half-height plus the
 * airship's radius plus 0x20 under the airship's centre (0x49B140..0x49B144)
 * — so its bottom, which is where its soles are, is `PIG_HALF` lower again.
 * Its yaw is the hull's own angle as the airship reads it back (0x49B0AC) and
 * hands it to the pig (0x49B190..0x49B1A6); the flight set the hull to its
 * heading NEGATED (0x49CE1C), so that is `(−heading) & 0xFFF`.
 */
const pig = (ship: Airship): PigDrop | null => {
  if (ship.count === PIG_LAST) {
    ship.count = HOVER_FRAMES
    ship.speed = ship.parked
  }
  if (ship.count !== PIG_DROP || !ship.aboard) return null
  ship.aboard = false
  return {
    cargo: Cargo.Pig,
    at: {
      x: Math.trunc(ship.x),
      y: Math.trunc(ship.y) + AIRSHIP_RADIUS + PIG_HALF + DROP_GAP + PIG_HALF,
      z: Math.trunc(ship.z)
    },
    yaw: turn(-ship.heading)
  }
}

/** 0x49B000: the arm for what it carries. */
const cargoArm = (ship: Airship): CargoDrop | null =>
  ship.cargo === Cargo.Pig ? pig(ship) : bombs(ship, ship.cargo)

/**
 * One frame of 0x49CBE0 for an airship with cargo. Answers what it let go
 * this frame, if anything.
 */
export function stepAirship(ship: Airship): CargoDrop | null {
  if (ship.gone) return null
  if (ship.leaving) {
    // 0x49CC11..0x49CC36: the drone fades a step a frame.
    if (ship.ramp > 4) {
      ship.ramp--
      if (ship.playing) ship.volume = ship.ramp
    }
    ship.y -= LEAVE_CLIMB
    const x = Math.trunc(ship.x)
    const z = Math.trunc(ship.z)
    if (x < -GONE_PAST || x > GONE_PAST || z < -GONE_PAST || z > GONE_PAST) {
      ship.gone = true
      ship.playing = false
      return null
    }
  }
  // Inbound: turned onto the target every frame it is further than 0x200.
  if (!ship.arrived && flat(ship) > TURN_FROM) {
    ship.heading = bearingOf({ x: ship.x, y: 0, z: ship.z }, { x: ship.target.x, y: 0, z: ship.target.z }).yaw
  }
  const step = along(ship.speed, ship.heading)
  const x = Math.trunc(ship.x) + step.x
  if (x > -MOVE_WITHIN && x < MOVE_WITHIN) {
    ship.x = x
    ship.z = Math.trunc(ship.z) + step.z
  }
  // The drone: the ramp, then the steady volume and the pitch.
  if (ship.ramp < DRONE_RAMP + DRONE_START && !ship.leaving) {
    ship.ramp += DRONE_STEP
    if (ship.ramp === DRONE_START) {
      ship.playing = true
      ship.volume = 0
      ship.pitch = Math.min(Math.trunc(ship.speed / 2) + 0x50, 0xa0)
    }
    if (ship.playing) ship.volume = ship.ramp - DRONE_START
  }
  if (ship.playing) {
    if (ship.ramp >= DRONE_RAMP + DRONE_START && !ship.leaving) ship.volume = Math.min(DRONE_RAMP, ship.speed + 10)
    ship.pitch = Math.min(Math.trunc(ship.speed / 2) + 0x50, 0x8c)
  }
  // Off again: outside ±15871 it climbs and counts, then leaves.
  if (ship.arrived && !ship.leaving) {
    const ox = Math.trunc(ship.x)
    const oz = Math.trunc(ship.z)
    if (ox < -KEEP_WITHIN || ox > KEEP_WITHIN || oz < -KEEP_WITHIN || oz > KEEP_WITHIN) {
      ship.outside++
      ship.y -= OUT_CLIMB
      if (ship.outside > OUT_FRAMES) {
        ship.leaving = true
        ship.ramp = DRONE_RAMP + DRONE_START
      }
    }
  }
  const away = flat(ship)
  if (ship.hovering) {
    if (ship.count >= HOVER_FRAMES) {
      ship.hovering = false
      return null
    }
    const drop = cargoArm(ship)
    ship.count++
    return drop
  }
  if (away < Math.max(ship.speed + ARRIVE_SLACK, ARRIVE_FLOOR) && !ship.arrived) {
    ship.arrived = true
    ship.outside = 0
    ship.hovering = true
    ship.parked = ship.speed
    ship.speed = 0
    return null
  }
  if (away < SLOW_FROM && away > SLOW_TO && !ship.arrived) {
    ship.speed = Math.max(Math.trunc((ship.speed * 31) / 32), SLOW_FLOOR)
    return null
  }
  if (ship.arrived) ship.speed = Math.min(Math.trunc((ship.speed * 32) / 31), LEAVE_CAP)
  return null
}
