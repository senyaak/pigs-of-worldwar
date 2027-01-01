// The CLOUD — the bulk of an explosion, and the biggest thing the effect
// system had left unopened.
//
// A parameter row's twelve stages spawn children through five different
// spawners (`effects.ts`). Two of them, `0x48bff0` and `0x48c160`, were never
// read, and row 0 — which is what a grenade going off resolves to, and what a
// thing breaking resolves to as well — turns on FOUR stages through them. So
// the remake was drawing one stage of five: six grey puffs, which is why a
// blast looked like a crate and neither looked like anything.
//
// `0x48bff0(base)` is the big one. It reads eight parameters and builds a
// CHILD effect that is not a normal particle effect at all (effects/cloud.md):
// the first parameter is both its gate and its count (0x48c010); the child,
// effect id 0x1a at the parent's own position, gets ONE ordinary particle
// (0x48c022, 0x48c059) but also an array of its own, that many records of
// twenty bytes each (0x48c08b, 0x48c0a0), filled from parameters 4..6 and a
// colour made of parameters 1..3 (0x48c10b); its age steps by 5, so it lives
// TWENTY frames (0x48c118); and parameter 7 scales the sprite (0x48c12b).
//
// A twenty-byte record is a light particle — position at `+0`/`+2`/`+4`,
// velocity at `+8`/`+0xa`/`+0xc`, a colour word at `+0x10` and one byte of
// gravity at `+0x12` — stepped by `0x48a7e0` and drawn by `0x489fa0`, both
// hung off `[+0x70]` being non-null (0x48a637, 0x489c74). `0x489740` fills
// them and `0x489890` aims each one.
//
// Row 0 asks for **seventy of them, twice**: an orange cloud on frame 1 and a
// near-black one on frame 2, both fired up and out and pulled back down.
//
// Pure, and in the remake's game space (Y-DOWN) — see the note on the launch.
// `effects/notes.md`.

import { wrapped } from './wrapped'

/** A full turn in the raw count the trig takes: the engine multiplies the
 * count by 5/2 and closes at 4096, so 1638.4 of it is a whole turn and 0x648
 * is one less a whisker. A particle's bearing is `rand() % 0x648` (0x489895),
 * so none is ever thrown into that whisker. */
const TURN = 0x648

/**
 * How wide the cone is: `rand() % 0xc9` of that turn (0x4898b3), which is
 * 200·5/8192 = **44°** about the vertical.
 *
 * The spawner's last argument picks between this and `rand() % 0x324` — a
 * half turn, so a whole sphere (0x4898ac). Row 0 passes 0, so a blast is a
 * cone and not a ball.
 */
const CONE = 0xc9

/** Each one's speed is scaled by `rand() % 0x80 + 0x80` over 128 (0x4898c2,
 * 0x489962) — so between once and twice the row's own figure. */
const SPREAD = 0x80

/** What the age steps a frame, `[child+0x76]`, as the stage spawner sets it
 * (0x48c118) and as Init sets it for a projectile's trail (0x4892aa). The hoof's
 * puff takes 20 instead (lib/game/hoofPuff.ts), so the step is the record
 * array's own and not this file's. */
export const CLOUD_STEP = 5

/** …and the age it dies at, the same 100 as everything else in the system. */
export const CLOUD_DEAD = 100

/**
 * What the sprite's size is measured against: `(200 - age) * [+0x7e] * 12.5`
 * (0x489fe1..0x48a013, the `*2500/200`). So it starts at twice what it ends
 * at and SHRINKS the whole way — the fireball collapses rather than billows.
 */
export const cloudSize = (cloud: Pick<CloudRecords, 'age' | 'size'>): number =>
  (200 - cloud.age) * cloud.size * 12.5

/**
 * How wide a cloud's sprite is in the world, edge to edge, on a screen `height` pixels
 * tall: the quad is centred on the record and the size is its whole width
 * (`library/notes.md`, 0x1000F292). The library multiplies a position by the focal
 * length, which is that height, and divides by the depth, and divides a size by the
 * depth alone (§ The SIZE unit: `_d3d.dll` 0x1000F1B4, 0x100076B1). So a world length
 * is this many of the size's, and a taller screen draws the same record smaller.
 */
export const cloudWidth = (cloud: Pick<CloudRecords, 'age' | 'size'>, height: number): number =>
  cloudSize(cloud) / height

/**
 * A colour component as the draw packs it: `c * 400 >> 6`, so 0..31 becomes
 * 0..194 rather than 0..255 (0x48a04a..0x48a086). Nothing divides by the age
 * the way a ring does — a cloud does not flash.
 */
export const cloudChannel = (c: number): number => (c * 400) >> 6

/** A colour, five bits a channel. */
export type CloudColour = [number, number, number]

/**
 * The one colour the array filler does not lay as it is asked: packed it is 0x4000
 * (0x48974E). A fuse asks for it by that word (0x4892C8), and row 0's first cloud comes
 * to it by being authored (16,0,0) (0x48C0B9..0x48C0E8).
 */
export const FLAME: CloudColour = [16, 0, 0]

/** What a record asked for `FLAME` wears instead: this red, and a green of its own, under
 * `FLAME_GREENS` (0x489843..0x489855). */
const FLAME_RED = 15
const FLAME_GREENS = 15

/**
 * The colour one record wears, of the one asked for: that colour, and nothing rolled,
 * but for `FLAME`, which rolls twice a record: one thrown away (0x489839) and the green.
 */
export function recordColour(asked: CloudColour, random: () => number): CloudColour {
  if (!asked.every((c, i) => c === FLAME[i])) return asked
  random()
  return [FLAME_RED, Math.floor(random() * FLAME_GREENS), 0]
}

/** One stage's worth: what `0x48bff0` reads off the row, in order. */
export interface CloudStage {
  /** The frame of the parent's life it is born on, `param(when) + 1`. */
  at: number
  /** How many sprites — `param(base+0)`, and zero means the stage is off. */
  count: number
  /** `param(base+1..3)`: what its records are asked to wear (`recordColour`). */
  colour: CloudColour
  /** How fast one leaves along the cone's axis — `param(base+4)`, through
   * `0x489890`'s third argument (0x48997b). */
  up: number
  /** …and how fast it leaves sideways — `param(base+5)`, the second
   * argument, which scales both x and z (0x489905). */
  out: number
  /** What is taken off the vertical velocity every frame — `param(base+6)`,
   * parked in the record's own byte at `+0x12` (0x489861) and subtracted by
   * `0x48a801`. */
  gravity: number
  /** What scales the sprite — `param(base+7)`, `[child+0x7e]`. */
  size: number
}

/** One sprite. Game space, Y-DOWN, and exe units a frame. */
export interface Blob {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
}

/** The records themselves: one age for the lot, which is how the engine has it
 * — the array belongs to a single effect and the size comes off that effect's
 * own age, not off each sprite's. A blast's cloud and a fuse (`fuse.ts`) are both
 * this, stepped and sized by the same laws. */
export interface CloudRecords {
  age: number
  /** What `age` steps a frame, `[+0x76]`: the array lives `100 / step` frames. */
  step: number
  gravity: number
  size: number
  blobs: Blob[]
}

/** An array in flight: the records and what each wears. */
export interface Cloud extends CloudRecords {
  /** Index-aligned with `blobs`, `[rec+0x10]`: laid once, as the array is filled. */
  colours: CloudColour[]
}

/** The angle a raw count means, in radians: the engine takes `n * 5 / 2` and
 * treats 4096 as a turn. */
const angleOf = (n: number): number => ((n * 5) / 8192) * 2 * Math.PI

/** A sine or cosine in 256ths, truncated exactly where the engine truncates
 * it — `ftol(f * 4096)` then `sar 4`. The smoke jets take theirs the same way
 * (`smokeJets.ts`, 0x48c557..0x48c55c). */
export const fixed =(f: number): number => Math.trunc(f * 4096) >> 4

/**
 * Aim one record: `0x489890`, a yaw round the whole turn, a pitch inside the
 * cone and a speed of once to twice the figures given. The launch is upward; the
 * note on `spawnCloud` has why the sign is what it is.
 */
export function aimBlob(
  speeds: { up: number; out: number },
  random: () => number
): Pick<Blob, 'dx' | 'dy' | 'dz'> {
  const yaw = angleOf(Math.floor(random() * TURN))
  const pitch = angleOf(Math.floor(random() * CONE))
  const spread = Math.floor(random() * SPREAD) + SPREAD
  const sinPitch = fixed(Math.sin(pitch))
  // The vertical loses three more bits than the pair round it (0x489985).
  const up = (((fixed(Math.cos(pitch)) >> 3) * speeds.up * spread) >> 7) * -1
  const out = (trig: number): number => (((trig * sinPitch) >> 11) * speeds.out * spread) >> 7
  return { dx: out(fixed(Math.cos(yaw))), dy: up, dz: out(fixed(Math.sin(yaw))) }
}

/**
 * Let one go.
 *
 * **The launch is UPWARD, and this is where a long-standing sign error in the
 * notes gets corrected.** The engine's world has +y UP: its three force
 * generators all point `(0,-1,0)` and gravity is one of them
 * (`movement/notes.md`), so falling is y going DOWN. The
 * effect table agrees from four directions — every burst's vertical launch is
 * `rand()%100 * p * 3/100`, which can only be positive; row 15 stacks three
 * shockwave rings at +100, +300 and +600; a damage number lays its trail at
 * `y + 100` (0x48b973) and a damage number floats up. So the byte the engine
 * SUBTRACTS from the vertical is **gravity**, not buoyancy, and the notes'
 * "y is DOWN, so the byte the code calls gravity is buoyancy" had it exactly
 * backwards.
 *
 * The remake works Y-down, so both signs flip here, once, and nowhere else.
 *
 * Each record is aimed and then given its colour (0x48979C, 0x489839), so a flame's two
 * rolls come after its aim's three.
 */
export function spawnCloud(
  stage: CloudStage,
  at: { x: number; y: number; z: number },
  random: () => number = Math.random
): Cloud {
  const blobs: Blob[] = []
  const colours: CloudColour[] = []
  for (let n = 0; n < stage.count; n++) {
    blobs.push({ x: at.x, y: at.y, z: at.z, ...aimBlob(stage, random) })
    colours.push(recordColour(stage.colour, random))
  }
  return {
    age: 0,
    step: CLOUD_STEP,
    gravity: stage.gravity,
    size: stage.size,
    blobs,
    colours
  }
}

/**
 * One frame of it, in the engine's own order: gravity onto the vertical
 * first, then the whole velocity onto the position (0x48a801..0x48a818), and
 * the age last (0x48a829).
 */
export function advanceCloud(cloud: CloudRecords): void {
  for (const blob of cloud.blobs) {
    blob.dy += cloud.gravity
    blob.x = wrapped(blob.x + blob.dx)
    blob.y = wrapped(blob.y + blob.dy)
    blob.z = wrapped(blob.z + blob.dz)
  }
  cloud.age += cloud.step
}

/** Whether it is done — the draw and the step share this gate (0x489fb5,
 * 0x48a7ea). */
export const cloudSpent = (cloud: Pick<CloudRecords, 'age'>): boolean => cloud.age >= CLOUD_DEAD
