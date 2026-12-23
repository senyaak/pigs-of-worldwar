// THE SMOKE OF A CHIMNEY: effect 0x3B, the dim grey puffs over a windmill's chimney
// (`effects/chimney-smoke.md` in the disasm repo).
//
// - Init lays ONE puff at the point, going up 40 a frame (0x489143..0x48916D);
// - every update rolls once, and on an even roll, or with fewer than three puffs up, lays
//   one more there (0x48BB01..0x48BB36). So it never runs out by itself;
// - then every puff up, the new one too, keeps fifteen sixteenths of its speed on every
//   axis and is pushed along the wind (0x48BB4E..0x48BBF6), and only then takes the pass
//   every effect's particles take (lib/game/motes.ts): three rolls of jitter, the move,
//   the age.
//
// Every division is a whole one, cut toward zero, so a puff climbs a little less each
// frame until it stops, and drifts a little faster until it is as fast as the wind lets it.
//
// Which props smoke, when and which way is lib/game/chimneys.ts.
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { cosWord, sinWord } from './effectTrig'
import type { MoteKind } from './motes'
import { layMote, particleAt, stepSlots } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import { exeRand } from './random'
import type { Random } from './random'

/** How many it has room for (the count table, 0x487DDE, 0x487FE6, 0x488064). */
export const CHIMNEY_ROOM = 40

/** Particle type 0x2D (setter 0x487183): size 1 growing 4, thirty-three frames, jitter 5,
 * no gravity, a dark grey at the usual brightness. */
export const CHIMNEY_PUFF: MoteKind = {
  type: 0x2d,
  size: 1,
  growth: 4,
  ageStep: 3,
  jitter: 5,
  gravity: 0,
  colour: [10, 10, 10],
  brightness: 0x10
}

/** How fast one sets off, up (0x489147, 0x48BB2A). */
export const CHIMNEY_RISE = 40

/** With fewer than this many up one is laid whatever the roll (0x48BB12..0x48BB18). */
const FEWEST = 3

/** What the wind's direction is divided by to push with (0x48BB75..0x48BB92, 0x48BBCE..0x48BBEB). */
const PUSH_DIVISOR = 40

/** How long the direction is (0x487A60..0x487A92). */
const DIRECTION_LENGTH = 128

const CIRCLE_MASK = 0xfff

/** A whole division, cut toward zero, a negative nought being nought. */
const cut = (a: number, b: number): number => Math.trunc(a / b) || 0

/** What of its speed a puff keeps from one frame to the next. */
const kept = (speed: number): number => cut(speed * 15, 16)

export interface ChimneySmoke {
  readonly array: ParticleArray
  /** What the wind adds to a puff's speed every frame. */
  readonly push: Pick<Point, 'x' | 'z'>
}

/**
 * The way a wind of heading `wind` blows, a word in 4096ths of a turn, 128 long: a quarter
 * turn from the heading, (−sin, 0, cos) (0x48E17A..0x48E196, 0x487955..0x487A92). The x and
 * the z are the game's.
 */
export function windDirection(wind: number): Pick<Point, 'x' | 'z'> {
  const angle = (-0x400 - wind) & CIRCLE_MASK
  const x = cosWord(-angle)
  const z = sinWord(-angle)
  const length = Math.trunc(Math.sqrt(x * x + z * z))
  return { x: cut(x * DIRECTION_LENGTH, length), z: cut(z * DIRECTION_LENGTH, length) }
}

/** Up-positive in the exe, so the sign turns on the way into game space. */
const lay = (array: ParticleArray, at: Point): void =>
  layMote(array, () => particleAt(CHIMNEY_PUFF, at, { x: 0, y: -CHIMNEY_RISE, z: 0 }))

/** The smoke as Init leaves it at `at`: one puff. */
export function beginChimneySmoke(at: Point, wind: number, array: ParticleArray): ChimneySmoke {
  const along = windDirection(wind)
  lay(array, at)
  return { array, push: { x: cut(along.x, PUSH_DIVISOR), z: cut(along.z, PUSH_DIVISOR) } }
}

/** One exe frame of the smoke made at `at`. The roll comes first and is drawn whether or
 * not it decides (0x48BB01). */
export function advanceChimneySmoke({ array, push }: ChimneySmoke, at: Point, random: Random): void {
  const roll = exeRand(random)()
  if (roll % 2 === 0 || array.live < FEWEST) lay(array, at)
  for (const one of array.slots) {
    one.dx = kept(one.dx) + push.x
    one.dy = kept(one.dy)
    one.dz = kept(one.dz) + push.z
  }
  stepSlots(array, random)
}
