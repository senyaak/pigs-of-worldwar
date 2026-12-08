// The frontend's SPARKLES — single bright glints that swell and shrink in
// eight ticks. Pure: no DOM, no canvas, the random numbers handed in, so a
// unit spec holds it to the exe's numbers (unit/sparkles.spec.ts).
//
// Read whole in `frontend/particles.md` (disasm repo, the 2026-12-08 re-read),
// class vtable 0x4BC3A0: the ctor 0x419580, the update 0x419620, the draw
// 0x419650; its spawners the coin's update 0x419800 and the pump's ambient
// arm 0x419320.
//
// What the player sees: a grey glint, ADDED to the screen under it, that grows
// from 4 px across to 16 and back to nothing while its grey rises from 40 to
// 150 and falls again. One glints now and then at a fixed point of the
// screen's brasswork — one tick in 90 on the machine and SELECT TEAM, one in
// 105 on the name entry and the squad, never while the screen is leaving —
// and every flying coin leaves one behind it every tick. A sparkle does not
// care whether the screen is settled: once born it lives its life out.

import { FrontendKind } from './kinds'
import type { Rand } from './steam'

/** Where a sparkle is born, in the frontend's half-height space: x across
 * 640, y down 240 — only y is doubled at the draw. */
export interface SparkleSpawn {
  x: number
  y: number
}

export interface Sparkle {
  /** Its point, never moved (+0x0C, +0x10). */
  x: number
  y: number
  /** Ticks since it was born — the base's `+0x08`, stepped by 0x419310. */
  age: number
  /** Found at its last age: the list drops it (0x419626, 0x41929A). */
  dead: boolean
}

/** The update that finds a sparkle at 8 kills it (0x419620): so it is drawn
 * at ages 0..8, the last of them 0 px across. */
export const SPARKLE_LIFE = 8

/** Its width, edge to edge, by age — the table 0x4C0958, written once into
 * the record's width and height (0x419676, 0x41968F, 0x419693). */
export const SPARKLE_WIDTH: readonly number[] = [4, 8, 12, 16, 16, 12, 8, 4, 0]
/** Its grey, by age — the table 0x4C0998, the diffuse's three channels
 * (0x419682..0x4196BF). The -800 at age 8 is drawn 0 px across. */
export const SPARKLE_GREY: readonly number[] = [40, 80, 120, 150, 150, 120, 80, 40, -800]

export function sparkle(spawn: SparkleSpawn): Sparkle {
  // The ctor also draws one more number for a field nothing reads
  // (+0x18, 0x4195BC..0x4195DA): the frontend's rand is not replayed, so it
  // is not drawn here.
  return { x: spawn.x, y: spawn.y, age: 0, dead: false }
}

/** ONE frontend tick of a sparkle (0x419620): found at 8 it dies, and its age
 * steps either way. No settled test. */
export function tickSparkle(one: Sparkle): void {
  if (one.age === SPARKLE_LIFE) one.dead = true
  one.age += 1
}

/**
 * One tick of the list's sparkles: those already on it are ticked and the dead
 * dropped (0x419280 deletes an object right after its update), and those born
 * since the last tick join it UNTICKED — the exe pushes a newborn at the
 * list's head, behind the pump's walk (0x419540), so it is first drawn at age
 * 0 and first updated on the next pump.
 */
export function tickSparkles(live: readonly Sparkle[], born: readonly Sparkle[]): Sparkle[] {
  for (const one of live) tickSparkle(one)
  return [...live.filter((one) => !one.dead), ...born]
}

/** How a sparkle is drawn, in SCREEN pixels: the `sparkle` texture on a
 * square `width` across, centred on (x, y), multiplied by `grey` out of 255
 * and ADDED (flags 0x51, 0x4196AE). */
export interface SparkleLook {
  x: number
  y: number
  width: number
  grey: number
}

export function sparkleLook(one: Sparkle): SparkleLook {
  const age = Math.min(one.age, SPARKLE_LIFE)
  return {
    // x as it stands, y doubled into the 480-line screen (0x419653..0x419688).
    x: one.x,
    y: one.y * 2,
    width: SPARKLE_WIDTH[age],
    grey: SPARKLE_GREY[age]
  }
}

/** `rand() % n - k`, the exe's jitter: C's remainder of a non-negative
 * number, so 0..n-1 before the shift. */
const jitter = (rand: Rand, n: number, k: number): number => (rand() % n) - k

/** The TRAIL: every tick of a flying coin, after its motion and its landing
 * test, one sparkle 5 either way round its point — the y's number drawn first,
 * then the x's (0x4198FD..0x419928). */
export function coinSparkle(x: number, y: number, rand: Rand): SparkleSpawn {
  const dy = jitter(rand, 11, 5)
  const dx = jitter(rand, 11, 5)
  return { x: x + dx, y: y + dy }
}

/** The ambient glints, by kind (0x419320), each a period and the points one
 * is born at. The tables' entries are (x, y) dwords. */
export const SPARKLE_SITES = {
  /** Kind 0, the name entry: one tick in 105, table 0x4C0798 (0x4193A9). */
  nameEntry: { period: 105, sites: [{ x: 388, y: 61 }, { x: 276, y: 31 }, { x: 405, y: 182 }] },
  /** Kind 1, the machine: one tick in 90, table 0x4C0740 (0x419391). */
  machine: {
    period: 90,
    sites: [{ x: 22, y: 173 }, { x: 100, y: 76 }, { x: 189, y: 112 }, { x: 345, y: 85 }, { x: 510, y: 114 }]
  },
  /** Kind 2, the team: one tick in 90, table 0x4C0768 (0x41939D). */
  team: {
    period: 90,
    sites: [
      { x: 546, y: 206 },
      { x: 593, y: 90 },
      { x: 447, y: 82 },
      { x: 394, y: 75 },
      { x: 301, y: 207 },
      { x: 96, y: 19 }
    ]
  },
  /** Kind 5, the squad, one team in play: one tick in 105, table 0x4C07B0. */
  squad: {
    period: 105,
    sites: [{ x: 436, y: 227 }, { x: 435, y: 197 }, { x: 351, y: 157 }, { x: 37, y: 33 }, { x: 185, y: 23 }]
  },
  /** Kind 5 with more teams than one: one tick in 105, table 0x4C07D8 (0x4193CA). */
  squads: {
    period: 105,
    sites: [
      { x: 37, y: 33 },
      { x: 185, y: 23 },
      { x: 356, y: 157 },
      { x: 436, y: 133 },
      { x: 436, y: 106 },
      { x: 436, y: 77 }
    ]
  }
} as const

/** Any other kind's period: 10000 times three (0x419357, 0x41935C) — the
 * number is drawn, and no table follows it. */
const NO_SPARKLES_PERIOD = 30000

/** Which table a kind glints from, and its period (the jump tables 0x4194AC
 * and 0x4194C4). `teams` is the exe's `[0x51C568]`, the count of teams in
 * play, which picks between the squad's two (0x4193B5). */
function sparkleTable(kind: FrontendKind, teams: number): { period: number; sites: readonly SparkleSpawn[] } | null {
  switch (kind) {
    case FrontendKind.NameEntry:
      return SPARKLE_SITES.nameEntry
    case FrontendKind.Machine:
      return SPARKLE_SITES.machine
    case FrontendKind.Team:
      return SPARKLE_SITES.team
    case FrontendKind.Player:
      return teams === 1 ? SPARKLE_SITES.squad : SPARKLE_SITES.squads
    default:
      return null
  }
}

/**
 * The ambient spawner's sparkle arm (0x419320, the tail of the pump, ahead of
 * the steam's): on a tick the screen is settled — the caller's gate, 0x419630
 * — one in the kind's period a sparkle is born at one of its sites. `rand` is
 * asked for the period, then for the site, as the exe asks it.
 */
export function ambientSparkle(kind: FrontendKind, teams: number, rand: Rand): SparkleSpawn | null {
  const table = sparkleTable(kind, teams)
  if (rand() % (table ? table.period : NO_SPARKLES_PERIOD) !== 0) return null
  if (!table) return null
  return table.sites[rand() % table.sites.length]
}
