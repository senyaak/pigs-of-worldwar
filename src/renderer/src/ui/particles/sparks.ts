// The frontend's SPARKS — a burst of hot specks thrown off the machinery as it
// slams into place. Pure: no DOM, no canvas, the random numbers handed in, so
// a unit spec holds it to the exe's numbers (unit/machinerySparks.spec.ts).
//
// Read whole in `frontend/particles.md` (disasm repo), class vtable 0x4BC400:
// the ctor 0x419FA0, the update 0x41A0B0 over the emitter base's 0x419AC0,
// one spark's step 0x41A140, its colour 0x41A1D0 and size 0x41A280, the draw
// 0x419B20 and the emit 0x419C20 it shares with the steam, into a fixed array
// of 32 slots.
//
// What the player sees: a burst is born where it is spawned and for seven
// ticks throws out four sparks a tick, each scattered a few pixels round that
// point and a few units off the burst's own velocity. A spark flies on, jitters
// a pixel or two, and FALLS — one more unit down every tick — while it cools
// from hot yellow (127, 120, 50) towards dark red and shrinks from 8 px across
// to 4; it is ADDED to the screen under it. The burst dies on its eighth tick,
// and every spark with it — and at once, the same way, on any tick the screen
// in front is not standing (the exe's `[0x512E48]` clear).

import type { Rand } from './steam'

/** Where a burst is thrown from and how it flies, in the frontend's
 * half-height space: x across 640, y down 240, doubled at the draw. */
export interface SparksSpawn {
  x: number
  y: number
  vx: number
  vy: number
}

/** One spark — the exe's 12-byte slot: x, y, vx, vy and an age. */
export interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  age: number
}

export interface SparksBurst {
  /** The point it throws from, never moved (+0x0C, +0x10). */
  x: number
  y: number
  /** The velocity every spark is seeded off (+0x20, +0x24). */
  vx: number
  vy: number
  /** Ticks since it was born — the base's `+0x08`, stepped by 0x419310. */
  age: number
  /** The 32 slots, null where free (the exe's age -1). */
  slots: (Spark | null)[]
  /** Past its life, or caught by a screen not standing: the list drops it,
   * and its sparks with it (0x41A12E, 0x41929A). */
  dead: boolean
}

/** The sound a burst is born with — FESounds 24 (0x419FFB). */
export const SPARKS_SOUND = 'SPARKS02'
/** At volume 30 of 100 (0x419FF9). */
export const SPARKS_GAIN = 0.3

/** The slots a burst holds — 32 (0x41A017), each built free (0x419A40). */
export const SPARKS_SLOTS = 32
/** A burst dies once its age, just stepped, reaches 8 (0x41A0B9). */
export const BURST_LIFE = 8
/** Four sparks a tick (0x41A0C8). */
export const SPARKS_PER_TICK = 4
/** A spark is freed at 8 (0x41A16B) — never reached, as its burst dies first. */
const SPARK_LIFE = 8
/** What an unsettled tick adds to a spark's age on top of its own one
 * (0x41A152..0x41A158). */
const UNSETTLED_AGEING = 2

export function sparksBurst(spawn: SparksSpawn): SparksBurst {
  return {
    x: spawn.x,
    y: spawn.y,
    vx: spawn.vx,
    vy: spawn.vy,
    age: 0,
    slots: Array.from({ length: SPARKS_SLOTS }, () => null),
    dead: false
  }
}

/** `rand() % n - k`, the exe's jitter: C's remainder of a non-negative
 * number, so 0..n-1 before the shift. */
const jitter = (rand: Rand, n: number, k: number): number => (rand() % n) - k

/**
 * ONE frontend tick of a burst (0x41A0B0). `settled` is the exe's
 * `[0x512E48]` as the particle pump reads it: the screen in front is not
 * leaving.
 */
export function tickSparks(burst: SparksBurst, settled: boolean, rand: Rand): void {
  // Every live spark: move, age, then its own step (0x419AC0's loop).
  for (let i = 0; i < burst.slots.length; i++) {
    const spark = burst.slots[i]
    if (!spark) continue
    spark.x += spark.vx
    spark.y += spark.vy
    spark.age += 1
    if (!settled) spark.age += UNSETTLED_AGEING
    if (spark.age >= SPARK_LIFE) {
      burst.slots[i] = null
      continue
    }
    // -2..+1 on each axis, x first (0x41A188, 0x41A1A6) …
    spark.x += jitter(rand, 4, 2)
    spark.y += jitter(rand, 4, 2)
    // … and it falls: one more unit down every tick (0x41A1C0).
    spark.vy += 1
  }
  burst.age += 1
  // Dead at 8, and dead at once on a tick the screen is not standing — the
  // same exit (0x41A0BD, 0x41A0C6 → 0x41A12E).
  if (burst.age >= BURST_LIFE || !settled) {
    burst.dead = true
    return
  }
  for (let n = 0; n < SPARKS_PER_TICK; n++) {
    // `rand % 9 - 4` on each of the four, drawn vy, vx, y, x (0x41A0CD,
    // 0x41A0E2, 0x41A0F7, 0x41A10C).
    const vy = burst.vy + jitter(rand, 9, 4)
    const vx = burst.vx + jitter(rand, 9, 4)
    const y = burst.y + jitter(rand, 9, 4)
    const x = burst.x + jitter(rand, 9, 4)
    const free = burst.slots.indexOf(null)
    // A full burst would drop the spark (0x419C3E); 28 never fill 32.
    if (free < 0) continue
    burst.slots[free] = { x, y, vx, vy, age: 0 }
  }
}

/** How a spark is drawn, in SCREEN pixels: centred on (x, y), `width` across
 * and as tall, and the colour the `steam` texture is multiplied by before it
 * is ADDED (the diffuse 0x7F RR GG BB, flags 0x51 — 0x419BD3..0x419BE6). */
export interface SparkLook {
  x: number
  y: number
  width: number
  colour: [number, number, number]
}

/** The exe's `(age << 10) / 8`, its fixed-point share of a spark's life
 * (0x41A1D4..0x41A1E1, and the same in 0x41A289). */
const lived = (age: number): number => Math.trunc((age * 1024) / 8)

export function sparkLook(spark: Spark): SparkLook {
  const share = lived(spark.age)
  // The half-size 4 - age/4, truncated (0x41A284..0x41A2A8) …
  const half = Math.trunc(((2048 - share) * 2) / 1024)
  return {
    // … y doubled into the 480-line screen, and the record's width and
    // height both TWICE it (0x419B95..0x419BAB): edge to edge, centred.
    x: spark.x,
    y: spark.y * 2,
    width: half * 2,
    // Hot yellow to dark red: 127 → 80, 120 → 10, 50 → 0 over eight ticks
    // (0x41A1E4..0x41A203, 0x41A215..0x41A239, 0x41A24A..0x41A26C).
    colour: [
      Math.trunc((127 * 1024 - 47 * share) / 1024),
      Math.trunc((120 * 1024 - 110 * share) / 1024),
      Math.trunc(((1024 - share) * 50) / 1024)
    ]
  }
}

/** The MAIN MENU's three, off the machine as it drops (0x423FC0..0x42402A):
 * one from the left rack flying right, two from the right flying left. */
export const MENU_SPARKS: readonly SparksSpawn[] = [
  { x: 21, y: 125, vx: 10, vy: 0 },
  { x: 631, y: 104, vx: -10, vy: 0 },
  { x: 631, y: 158, vx: -10, vy: 0 }
]

/** SELECT TEAM's two, off the right of the console as it rises
 * (0x424264..0x4242A4). */
export const TEAM_SPARKS: readonly SparksSpawn[] = [
  { x: 600, y: 110, vx: -5, vy: 0 },
  { x: 600, y: 189, vx: -5, vy: 0 }
]

/** What the MAIN MENU's update throws this tick: a new three on every tick
 * its drop is falling faster than 2 (`[0x512C54] > 2`, 0x423F9D). `velocity`
 * is that spring's velocity cell. */
export function menuSparks(velocity: number): readonly SparksSpawn[] {
  return velocity > 2 ? MENU_SPARKS : []
}

/** What SELECT TEAM's update throws this tick: a new two on every tick its
 * console rises faster than 2 (`[0x512C34] < -2`, 0x424241). */
export function teamSparks(velocity: number): readonly SparksSpawn[] {
  return velocity < -2 ? TEAM_SPARKS : []
}
