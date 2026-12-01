// THE COMPUTER'S WALK — the exe's 0x444920 steering a pig along the path its
// search found, one logic frame at a time (`ai/walk.md` § The walk: 0x444920,
// § The request).
//
// Each frame it looks at the waypoint it is making for. Within the radius +
// 15 it takes the next; past the last it is THERE. Far off its facing it
// turns on the spot; nearly on it, it walks with a small correction, at full
// speed until the last step's length before the waypoint and slower inside
// it. A frame that walks and gains nothing on the waypoint counts towards
// five, and five end the walk where the pig stands.
//
// What it answers is the analogue word the computer writes into
// `[game+0x444]`, already unpacked the way the battle input handler unpacks it
// (0x492829..0x492865, 0x492D70..0x492DA1): a walk request for `Pig::Walk`,
// 0..64 where the player's key asks 64 (lib/game/movement.ts,
// `WALK_REQUEST`), and a turn for `Pig::Turn` in 4096ths of a circle a
// frame, at most 32 — the keys' own ramp (lib/game/locomotion.ts,
// `TURN_SPEED`). The hands (lib/game/actuator.ts) hand both to the same
// verbs the keys drive.
//
// Pure: the state is the caller's, stepped once per exe frame.

/** A point in world units. */
export interface WalkPoint {
  x: number
  z: number
}

/** The walk's own state — `[ai+0x43C]`, `[ai+0x518]`, `[0x51BCCC]`. */
export interface WalkState {
  /** The waypoints, start first, goal last (lib/game/pathSearch.ts). */
  points: WalkPoint[]
  /** The one being made for; past the last is "there". */
  next: number
  /** The best distance to it so far, `[ai+0x518]`. */
  best: number
  /** Frames that walked and gained nothing, `[0x51BCCC]`. */
  stuck: number
}

/** One frame's answer: there, or the request word unpacked. */
export type WalkStep = { there: true } | { there: false; walk: number; turn: number }

/** `[ai+0x518]` reset: the next frame always counts as nearer. */
const FAR = 0x7fffffff

/** Within this of the radius a waypoint is reached (`cmp edi, 0xF`,
 * 0x444B3E). */
export const ARRIVE = 15

/** The frames without headway that end a walk (`cmp [0x51BCCC], 5`,
 * 0x444C5B). */
export const STUCK_FRAMES = 5

/** A circle in the exe's angle units. */
const CIRCLE = 4096

export const startWalk = (points: WalkPoint[]): WalkState => ({ points, next: 0, best: FAR, stuck: 0 })

/** An angle in radians as the exe's 4096ths, 0..4095. */
const units = (radians: number): number =>
  ((Math.trunc((radians / (2 * Math.PI)) * CIRCLE) % CIRCLE) + CIRCLE) % CIRCLE

/** A byte as the signed byte `movsx` reads. */
const signedByte = (value: number): number => {
  const byte = value & 0xff
  return byte > 0x7f ? byte - 0x100 : byte
}

/** The handler's halving: `cdq; sub eax, edx; sar eax, 1`, toward zero. */
const half = (value: number): number => Math.trunc(value / 2)

/**
 * **One frame of the walk** (0x444AEE..0x444CCF). `heading` is the pig's,
 * radians in the engine's frame (0 along +z, positive toward +x); `radius` is
 * the record's `+0xC`; `step` is `[ai+0x118]`, the pig's walk step
 * (`walkStep`).
 */
export function stepWalk(
  state: WalkState,
  pig: { x: number; z: number; heading: number },
  radius: number,
  step: number
): WalkStep {
  if (state.next >= state.points.length) return { there: true }
  const target = state.points[state.next]
  // 0x44E850: the distance, whole units, the root truncated.
  const dx = Math.trunc(target.x) - Math.trunc(pig.x)
  const dz = Math.trunc(target.z) - Math.trunc(pig.z)
  const distance = Math.trunc(Math.sqrt(dx * dx + dz * dz))
  const e = distance - radius
  if (e <= ARRIVE) {
    // The next waypoint, the best and the count reset; past the last, there
    // (0x444B43..0x444B6C). This frame still steers on the one just reached.
    state.best = FAR
    state.stuck = 0
    state.next++
    if (state.next >= state.points.length) return { there: true }
  }
  // 0x444B71..0x444BB1: the bearing to the waypoint against the yaw.
  const d = units(pig.heading) - units(Math.atan2(dx, dz))
  const off = Math.abs(d)
  let byte0 = 0
  const turnOnly = (): WalkStep => ({ there: false, walk: 0, turn: half(half(signedByte(byte0))) })
  if (off > 0x80) {
    // The most, either way round (0x444BBD..0x444BF5).
    byte0 = d < 0 ? (d < -0x800 ? 0x7f : 0x80) : d <= 0x800 ? 0x7f : 0x80
    return turnOnly()
  }
  if (off > 4) {
    byte0 = d & 0xff
    if (off > 0x40) return turnOnly()
  }
  // Within 64 of the waypoint, radius off, only a small error is walked on
  // (0x444C14..0x444C1C).
  if (e < 0x40 && off > 0x20) return turnOnly()
  // Walk: byte 1 = 0xFF − e·127 / step, e capped at the step
  // (0x444C22..0x444C53) — full speed until the last step's length before
  // the waypoint.
  const capped = e > step ? step : e
  const k = Math.trunc((capped * 127) / step)
  const walk = -half(signedByte(0xff - k))
  // The count, on a frame that walks (0x444C51..0x444C8A).
  if (distance < state.best) state.best = distance
  else {
    if (state.stuck >= STUCK_FRAMES) {
      state.stuck = 0
      return { there: true }
    }
    state.best = FAR
    state.stuck++
  }
  return { there: false, walk, turn: half(half(signedByte(byte0))) }
}

/**
 * **The walk step `[ai+0x118]`: 0x46A9B0.** The pig's walk request at the
 * keys' 64 times its record's grant over 16 — its stride in a frame — two
 * thirds of it at 25 points or less, a third at 10 or less; at least 1
 * (0x4446C2..0x4446DE).
 */
export function walkStep(grant: number, health: number): number {
  const stride = Math.trunc((grant * 64) / 16)
  const h = health * 128
  let step = stride
  if (stride > 0) {
    if (h <= 0x500) step = Math.trunc(stride / 3)
    else if (h <= 0xc80) step = Math.trunc((2 * stride) / 3)
  }
  return Math.max(1, step)
}
