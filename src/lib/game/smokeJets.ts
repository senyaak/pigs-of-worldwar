// The SMOKE JETS — stages D and E of a parameter row, through `0x48C410`.
//
// A fan of child effects round one circle, each throwing three long-lived
// particles of smoke along one velocity: hard out, half to fully as hard up,
// pulled back down, and fifty frames before they are gone. Row 1, the
// bazooka's blast, throws five of them on its third frame (`effects/rows.md`,
// § Row 1; `effects/smoke-jets.md`).
//
// Pure, and in the remake's game space (Y-DOWN): the launch is upward, so its
// sign flips once, here, the way `cloud.ts` flips its own.

import { SPRITE_FOCAL, fixed } from './cloud'
import type { Random } from './random'

/** One stage's worth: what `0x48C410` reads off the row (`effects/smoke-jets.md`,
 * § The spawner, the table of `param(b + n)`). Exe units and exe frames. */
export interface JetStage {
  /** The frame of the parent's life it goes off on, `param(when) + 1`. */
  at: number
  /** How many jets — `param(b+0)`, and the gate: nothing at all under 1
   * (0x48c43a, 0x48c454). */
  count: number
  /** `param(b+1)`: a jet climbs at `up × (64 + rand % 64) / 128`, so half to
   * all of it (0x48c5c7..0x48c5ec). */
  up: number
  /** `param(b+2)`: how fast a jet leaves sideways, `out × cos >> 8` and
   * `out × sin >> 8` round the fan (0x48c53d..0x48c5ba). */
  out: number
  /** `param(b+3)`, taken off the climb every frame (0x48c638, 0x48a73e). */
  gravity: number
  /** `param(b+4..6)`, five bits each, onto the child at `[+0xD2]` — the
   * particles keep the 0x4210 sentinel, so the draw takes this one
   * (0x48c4c8..0x48c4fb; `effects/particle-setter.md`). */
  colour: [number, number, number]
  /** `param(b+7)`: a particle's size at birth… */
  size: number
  /** …plus `rand % param(b+8)` of it, rolled per particle (0x48c64e..0x48c66e). */
  roll: number
}

/** One of a jet's particles: the 40-byte record, game space and exe units. */
export interface JetPuff {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  /** 0..100, stepped `JET_STEP` a frame. */
  age: number
  /** The setter's a1, `[+0x14]`: the size at birth, with no growth after. */
  size: number
  gravity: number
  colour: [number, number, number]
}

/** A full turn of the fan, in the raw count: the accumulator steps a whole 0x648
 * a jet and is divided by the count (0x48c698, 0x48c525). */
const TURN = 0x648

/** Particles per jet: the inner loop runs `edi` 0, 0x28, 0x50 (0x48c682). */
export const JET_PUFFS = 3

/** The age step every jet particle is given, so fifty frames a life (0x48c647,
 * `push 2`, the setter's a3). */
export const JET_STEP = 2

/** …the jitter amplitude, `push 0xA` (0x48c645, the setter's a4). */
export const JET_JITTER = 0x0a

/** …and its brightness, `push 0x10` (0x48c62b, the setter's a10). */
export const JET_BRIGHTNESS = 0x10

/** The age a particle dies at (0x48a783). */
export const JET_DEAD = 100

/** The angle of jet `n` of `count`, in radians: the accumulator over the count,
 * as a short, times 5 and halved (0x48c525..0x48c532), then a 4096th of a turn
 * (0x48c543..0x48c549, `2π / 4096`). */
const angleOfJet = (n: number, count: number): number => {
  const raw = Math.trunc((n * TURN) / count)
  return (((raw * 5) >> 1) / 4096) * 2 * Math.PI
}

/** `rand() % n` the way `0x487290` takes it: nothing for a modulus of 0. */
const roll = (random: Random, n: number): number => (n > 0 ? Math.floor(random() * n) : 0)

/**
 * Let a fan go: `count` jets round the circle, three particles each, all at the
 * effect's own position (0x48c603..0x48c622).
 *
 * The climb is rolled once a jet and shared by its three; the size is rolled
 * once a particle. Upward is negative here, the remake being Y-down.
 */
export function spawnJets(
  stage: JetStage,
  at: { x: number; y: number; z: number },
  random: Random
): JetPuff[] {
  const puffs: JetPuff[] = []
  if (stage.count <= 0) return puffs
  for (let n = 0; n < stage.count; n++) {
    const angle = angleOfJet(n, stage.count)
    // `cdq; and edx, 0xff; add; sar 8` is a division by 256 toward zero.
    const dx = Math.trunc((stage.out * fixed(Math.cos(angle))) / 256)
    const dz = Math.trunc((stage.out * fixed(Math.sin(angle))) / 256)
    const climb = Math.trunc((stage.up * (roll(random, 0x40) + 0x40)) / 128)
    for (let p = 0; p < JET_PUFFS; p++) {
      puffs.push({
        x: at.x,
        y: at.y,
        z: at.z,
        dx,
        dy: -climb,
        dz,
        age: 0,
        size: stage.size + roll(random, stage.roll),
        gravity: stage.gravity,
        colour: stage.colour
      })
    }
  }
  return puffs
}

/**
 * One frame of a particle, in the engine's order (0x48a6d1..0x48a77f): the
 * jitter onto the POSITION first, `rand % 1024 × g >> 9 − g` on each axis, so
 * anywhere in ±g; gravity onto the climb; the velocity on; the age last.
 *
 * Not built: the retirement of a particle that falls past y −5000 (0x48a75a), an
 * absolute height in the exe's world the remake's game space has no figure for.
 */
export function advanceJet(one: JetPuff, random: Random): void {
  const jitter = (): number => ((roll(random, 0x400) * JET_JITTER) >> 9) - JET_JITTER
  one.x += jitter()
  // The exe's y is up: its nudge, taken Y-down.
  one.y -= jitter()
  one.z += jitter()
  // +y is up in the exe, so `dy -= g` is a fall; Y-down, it adds.
  one.dy += one.gravity
  one.x += one.dx
  one.y += one.dy
  one.z += one.dz
  one.age += JET_STEP
}

/** Whether it has gone (0x48a783). */
export const jetSpent = (one: Pick<JetPuff, 'age'>): boolean => one.age >= JET_DEAD

/**
 * How wide a jet particle is drawn, world units, edge to edge: `(a1·10 +
 * a2·age/10) × 6000` (0x489CCB..0x489D16) with no growth, a2 being 0 (0x48c649),
 * in the size unit every effect sprite shares, a 480th of a world unit
 * (`library/notes.md`, § The SIZE unit).
 */
export const jetWidth = (one: Pick<JetPuff, 'size'>): number => (one.size * 10 * 6000) / SPRITE_FOCAL

/**
 * A colour channel as the draw makes it, 0..255: `c × a10 × (100 − age) / 256`
 * (0x489CD7..0x489D90 — the brightness times what is left of the life, over 16,
 * then each five-bit channel times that, over 16). So it fades linearly to
 * nothing over the hundred ticks.
 */
export const jetChannel = (c: number, age: number): number =>
  Math.trunc((c * Math.trunc((JET_BRIGHTNESS * (JET_DEAD - age)) / 16)) / 16)
