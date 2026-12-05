// THE AMBIENT AIRSHIP — the one the battle sends over the map by itself, with
// no skill behind it and nothing aboard, a frame at a time.
//
// Read in `objects/airship.md` § "The ambient airship — 0x470630, sent by
// nobody" (the disasm repo): the gate in NORMAL MODE's arm of the battle's mode
// machine (0x491699..0x4916D5), the sender 0x470670, and the flight 0x49C850
// that every frame of an airship with no cargo runs (0x49ABB4). What the
// player sees:
//
// - on every map, while a pig is in hand and the fire gauge is not charging,
//   one frame in sixteen sends one — as long as no airship of any sort is
//   alive, the AIR STRIKE's and SPECIAL OPS's included — except in a network
//   game, which gets none;
// - it comes in at a random point on the edge of the ±12288 square, 4608
//   over the map's highest ground, heading for the middle give or take 45°;
// - it cruises for ever at 64 a frame, level, from one random point of a 512
//   grid over the map to the next, always turning the same way and banking
//   into its turns;
// - its drone fades in to 32 and stays there, at one pitch.
//
// Its heights are the exe's object units, whole, for the reason
// lib/game/airship.ts gives for the strike airship's: the hull is drawn at the
// exe's own size. x and z are the exe's own, whole units; angles 4096ths.
//
// Pure: one exe frame (`FRAME_SECONDS`) per `stepAmbient`. The exe's `rand()`
// (0x4AE3E0, 0..0x7FFF) is handed in as `Rand`, drawn in the exe's order.

import { DRONE_START, DRONE_STEP } from './airship'
import type { Random } from './random'
import { ANGLE_UNITS, bearingOf } from './targeting'
import { along } from './targetView'

/** The exe's `rand()`: a whole number in 0..0x7FFF. */
export type Rand = () => number

/** `rand()` off the battle's stream, in [0, 1). */
export const exeRand =
  (random: Random): Rand =>
  () =>
    Math.floor(random() * 0x8000)

/** NORMAL MODE's gate (0x4916AD): `(rand() & 0xF) == 0`, one pass in
 * sixteen. */
export const SEND_MASK = 0xf

/** It comes in on the edge of the square `±0x3000` (0x470693..0x4706C0). */
export const EDGE = 0x3000
/** …`0x1200` over the map's ceiling `[map+0x30]` (0x4706CF), the ceiling being
 * the highest ground (`TerrainQuery.peak`). */
export const AMBIENT_HEIGHT = 0x1200
/** …headed within `±0x200` of the map's centre: `(b + (rand & 0x3FF) −
 * 0x200) & 0xFFF` (0x470739..0x47074A). */
export const SPREAD_MASK = 0x3ff
export const SPREAD_BIAS = 0x200
/** Its speed, the constructor's second argument (0x470796), and never
 * changed by its flight. */
export const AMBIENT_SPEED = 0x40

/** A waypoint: `((rand % 0x30) − 0x18) << 9` on each axis, x first — the
 * constructor's first (0x499E53..0x499E80) and the flight's every next one
 * (0x49C9C9..0x49C9F8): a 512 grid over [−12288, 11776]. */
export const WAYPOINT_CELLS = 0x30
export const WAYPOINT_BIAS = 0x18
export const WAYPOINT_SHIFT = 9
/** Arrived: within 0x200 of the waypoint on x AND on z (0x49C98D, 0x49C9C2). */
export const WAYPOINT_NEAR = 0x200

/** Aligned: the heading within 0x20 of the bearing to the waypoint
 * (0x49CA14). */
export const ALIGNED = 0x20
/** The turn count goes back to 0 past 0x17A (0x49CA2C). */
export const COUNT_WRAP = 0x17a
/** The count is capped at 0x7F where it is used (0x49CA4B, 0x49CAA7). */
export const COUNT_CAP = 0x7f
/** The bank is held in [0, 0x80] (0x49CA8A..0x49CAA1). */
export const BANK_CAP = 0x80
/** The bank falls by 4 a frame when the count is 0 or the heading aligned
 * (0x49CA7B, 0x49CAF5). */
export const BANK_SETTLE = 4

/** The drone's ramp with no cargo, `[veh+0x176]` = 0x1E (0x499ECA): it steps
 * 4 a frame from 0 (0x499A20), starts the sound at 0x18 and stops at 0x38, so
 * the volume ends at 32 (0x49C85B..0x49C950). */
export const AMBIENT_DRONE_RAMP = 0x1e
/** The pitch the drone starts at, `min(speed/2 + 0x50, 0xA0)` (0x49C8FB..0x49C910);
 * this flight never sets it again. */
export const AMBIENT_PITCH = Math.min(Math.trunc(AMBIENT_SPEED / 2) + 0x50, 0xa0)

/** One ambient airship in the air. */
export interface AmbientAirship {
  x: number
  /** Game space, Y-down, and never written after it comes in (0x49CB28..0x49CBCE). */
  y: number
  z: number
  /** `[veh+0x154]`: the way it flies, 4096ths, forward `(cos a, sin a)`. */
  heading: number
  /** Where it is going, `[veh+0x160]` / `[veh+0x164]`. */
  waypoint: { x: number; z: number }
  /** `[veh+0x15C]`, the frames it has been turning. */
  count: number
  /** `[veh+0x158]`, the bank; the hull rolls by twice it (0x49CADA, 0x49CB19). */
  bank: number
  /** `[veh+0xB4]`. */
  speed: number
  /** The drone's ramp `[+0x174]`, whether the sound is on (`[+0x20]`), and its
   * volume and pitch, 100 nominal. */
  ramp: number
  playing: boolean
  volume: number
  pitch: number
}

const turn = (a: number): number => a & (ANGLE_UNITS - 1)

const waypointOf = (rand: Rand): number => ((rand() % WAYPOINT_CELLS) - WAYPOINT_BIAS) << WAYPOINT_SHIFT

/**
 * NORMAL MODE's gate (0x491699..0x4916D5), on a pass that reaches it: the fire
 * gauge not charging (`[game+0x4E4]`), not a network game (`[game+0x320]`,
 * 0x4916A3), then — and only then is `rand` drawn — one pass in sixteen, and
 * no AIRSHIP1 or PP1 alive (`[0x537F78]`, `[0x537F7C]`, counted by the
 * vehicle's constructor and destructor).
 *
 * `networkGame`: the battle is played between machines (docs/netplay.md).
 * `[game+0x320]` is set only in the battle's build when `[0x51ABC8]` is
 * (0x485E2F), and that only at GAME ENGINE's launch with a network session
 * held (0x42DCEF; `frontend/network-pause.md` § "Which game sets
 * `[0x51ABC8]`"). A game on one machine with several players is not one.
 */
export function sendsAmbient(
  charging: boolean,
  networkGame: boolean,
  airshipsAlive: number,
  rand: Rand
): boolean {
  if (charging) return false
  if (networkGame) return false
  if ((rand() & SEND_MASK) !== 0) return false
  return airshipsAlive === 0
}

/**
 * 0x470670 with kind 5 and cargo 0, and the constructor's first waypoint: a
 * random side, a random place along it, `AMBIENT_HEIGHT` over `ceiling` (the
 * map's highest ground, game Y-down), headed for the centre give or take
 * `SPREAD_BIAS`. The rolls in the exe's order: the side, the place, x's sign,
 * z's sign, the spread, then the waypoint's x and z.
 */
export function sendAmbient(ceiling: number, rand: Rand): AmbientAirship {
  let x: number
  let z: number
  if ((rand() & 1) === 0) {
    x = EDGE
    z = rand() % EDGE
  } else {
    x = rand() % EDGE
    z = EDGE
  }
  if ((rand() & 1) === 0) x = -x
  if ((rand() & 1) === 0) z = -z
  const y = ceiling - AMBIENT_HEIGHT
  const centre = bearingOf({ x, y, z }, { x: 0, y: 0, z: 0 }).yaw
  const heading = turn(centre + (rand() & SPREAD_MASK) - SPREAD_BIAS)
  const wx = waypointOf(rand)
  const wz = waypointOf(rand)
  return {
    x,
    y,
    z,
    heading,
    waypoint: { x: wx, z: wz },
    count: 0,
    bank: 0,
    speed: AMBIENT_SPEED,
    ramp: 0,
    playing: false,
    volume: 0,
    pitch: 0
  }
}

/** 0x49C760: the heading less the bearing to the waypoint, each taken to
 * ±0x800 first, the difference wrapped to ±0x800 (0x49C7F6..0x49C83C). */
export function headingError(ship: AmbientAirship): number {
  const bearing = bearingOf(
    { x: ship.x, y: ship.y, z: ship.z },
    { x: ship.waypoint.x, y: ship.y, z: ship.waypoint.z }
  ).yaw
  const half = (a: number): number => (a > 0x800 ? a - 0x1000 : a)
  const diff = half(ship.heading) - half(bearing)
  if (diff < -0x800) return diff + 0x1000
  return diff > 0x800 ? diff - 0x1000 : diff
}

/** The hull's turn as the flight hands it to the body, vtbl+0x4C =
 * 0x4A9660(−heading, 2·bank, 0): the yaw and the ROLL, 4096ths. */
export const ambientRoll = (ship: AmbientAirship): number => 2 * ship.bank

/**
 * One frame of 0x49C850 (0x49C850..0x49CBD7, whole): the drone, then the
 * waypoint, then the turn, then the move. Nothing else: it never climbs, never
 * leaves and never holds the turn.
 */
export function stepAmbient(ship: AmbientAirship, rand: Rand): void {
  // The drone (0x49C85B..0x49C950).
  if (ship.ramp < AMBIENT_DRONE_RAMP + DRONE_START) {
    ship.ramp += DRONE_STEP
    if (ship.ramp === DRONE_START) {
      ship.playing = true
      ship.volume = 0
      ship.pitch = AMBIENT_PITCH
    }
    if (ship.playing) ship.volume = ship.ramp - DRONE_START
  }
  // Arrived (0x49C955..0x49CA06): the next waypoint, and no move this frame.
  const x = Math.trunc(ship.x)
  const z = Math.trunc(ship.z)
  if (Math.abs(ship.waypoint.x - x) < WAYPOINT_NEAR && Math.abs(ship.waypoint.z - z) < WAYPOINT_NEAR) {
    ship.waypoint.x = waypointOf(rand)
    ship.count = 0
    ship.waypoint.z = waypointOf(rand)
    return
  }
  // The turn (0x49CA07..0x49CB25). The sign of the error is used nowhere: it
  // always turns the same way.
  if (Math.abs(headingError(ship)) > ALIGNED) {
    ship.count++
    if (ship.count > COUNT_WRAP) ship.count = 0
    if (ship.count > 0 || ship.bank > 0) {
      const toward = Math.min(ship.count, COUNT_CAP)
      if (ship.bank < toward) ship.bank++
      else if (ship.bank > toward) ship.bank -= ship.count > 0 ? 1 : BANK_SETTLE
      ship.bank = Math.max(0, Math.min(ship.bank, BANK_CAP))
    }
    ship.heading = turn(ship.heading + Math.trunc(Math.min(ship.count, COUNT_CAP) / 8))
  } else {
    ship.count = 0
    if (ship.bank > 0) ship.bank = Math.max(0, ship.bank - BANK_SETTLE)
  }
  // The move (0x49CB28..0x49CBCE): x and z only, whole.
  const step = along(ship.speed, ship.heading)
  ship.x = x + step.x
  ship.z = z + step.z
}
