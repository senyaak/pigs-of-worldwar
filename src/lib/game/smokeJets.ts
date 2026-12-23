// The SMOKE JETS — stages D and E of a parameter row, through `0x48C410`.
//
// A fan of child effects round one circle. Each child is an id-0x02 STREAMER
// (lib/game/streamers.ts, `effects/streamers.md`), re-headed by the spawner: its
// head is three grey particles thrown along one velocity, hard out, half to
// fully as hard up, pulled back down and fifty frames before they are gone, and
// behind the head the streamer's arm lays its trail in the ROW's colour. Row 1,
// the bazooka's blast, throws five of them on its third frame (`effects/rows.md`,
// § Row 1; `effects/smoke-jets.md`).
//
// Pure, and in the remake's game space (Y-down), the streamers' own: the launch
// is upward, so its sign flips once, here.

import { fixed } from './cloud'
import type { MoteKind } from './motes'
import { layMote, particleAt, retire } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Random } from './random'
import { GREY_4210, STREAMER_HEADS, STREAMER_TRAIL, throwStreamer } from './streamers'
import type { Streamer } from './streamers'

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
  /** `param(b+4..6)`, five bits each, onto the child at `[+0xD2]`
   * (0x48c4c8..0x48c4fb): the colour of the TRAIL its arm lays (0x48AA87,
   * `effects/smoke-jets.md`). The head keeps the setter's 0x4210 grey. */
  colour: [number, number, number]
  /** `param(b+7)`: a head particle's size at birth… */
  size: number
  /** …plus `rand % param(b+8)` of it, rolled per particle (0x48c64e..0x48c66e). */
  roll: number
}

/** What the fan is dealt out of, in the raw count: the accumulator steps a whole 0x648
 * a jet and is divided by the count (0x48c698, 0x48c525). A whole turn is 1638.4 and the
 * loop stops below the count (0x48C697..0x48C6A8), so the last space is the widest. */
const TURN = 0x648

/** Head particles per jet: the inner loop runs `edi` 0, 0x28, 0x50 (0x48c682). */
export const JET_PUFFS = STREAMER_HEADS

/** The type the spawner hands 0x48A8B0 for each head particle (0x48c5fd). */
export const JET_HEAD_TYPE = 2

/** The age step every head particle is given, so fifty frames a life (0x48c647,
 * `push 2`, the setter's a3). */
export const JET_STEP = 2

/** …the jitter amplitude, `push 0xA` (0x48c645, the setter's a4). */
export const JET_JITTER = 0x0a

/** …and its brightness, `push 0x10` (0x48c62b, the setter's a10). */
export const JET_BRIGHTNESS = 0x10

/**
 * A head particle as the spawner sets it, through the setter 0x486B30 on the
 * record itself (0x48c62b): size at birth `size`, no growth, the age step 2,
 * jitter 0x0A, the row's gravity, the 0x4210 grey and brightness 0x10. The draw
 * reads that grey off the particle and tests no bit of it (0x489CFA), so the
 * head is grey whatever the row's colour (`effects/smoke-jets.md`).
 */
export const jetHead = (stage: JetStage, size: number): MoteKind => ({
  type: JET_HEAD_TYPE,
  size,
  growth: 0,
  ageStep: JET_STEP,
  jitter: JET_JITTER,
  gravity: stage.gravity,
  colour: GREY_4210,
  brightness: JET_BRIGHTNESS
})

/** …and the trail behind it: type 0x1E (setter 0x487043) in the row's colour,
 * the child's `[+0xD2]` (0x48c4c8, 0x48AA87). */
export const jetTrail = (stage: JetStage): MoteKind => ({ ...STREAMER_TRAIL, colour: stage.colour })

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
 * Jet `n` of a stage's fan: one of `count` children round the circle, all at the
 * effect's own position, built in the spawner's order, a jet at a time
 * (0x48c466..0x48c682):
 *
 * - the child is built, and its own Init rolls a launch and lays a head of its
 *   own (0x48c466; `effects/streamers.md`, Init 0x4882BC);
 * - the row's colour goes onto it, the trail's (0x48c4c8);
 * - Init's head is retired, all three (0x48c50f);
 * - the climb is rolled once for the jet, and three head particles go into the
 *   slots that left, the first dead ones (0x48A890), each with its size rolled
 *   (0x48c5c7, 0x48c5fd..0x48c670).
 *
 * Upward is negative here, the remake being Y-down.
 */
export function spawnJet(
  stage: JetStage,
  n: number,
  at: { x: number; y: number; z: number },
  random: Random,
  array?: ParticleArray
): Streamer {
  const child = throwStreamer(at, random, array)
  // With no place for its particles the spawner leaves it as it is (0x48C4C2).
  if (child.room === 0) return child
  child.trail = jetTrail(stage)
  for (let p = 0; p < STREAMER_HEADS; p++) retire(child, p)
  const angle = angleOfJet(n, stage.count)
  // `cdq; and edx, 0xff; add; sar 8` is a division by 256 toward zero.
  const dx = Math.trunc((stage.out * fixed(Math.cos(angle))) / 256)
  const dz = Math.trunc((stage.out * fixed(Math.sin(angle))) / 256)
  const climb = Math.trunc((stage.up * (roll(random, 0x40) + 0x40)) / 128)
  for (let p = 0; p < JET_PUFFS; p++) {
    const kind = jetHead(stage, stage.size + roll(random, stage.roll))
    layMote(child, () => particleAt(kind, at, { x: dx, y: -climb, z: dz }))
  }
  child.lead = child.slots[0]
  return child
}
