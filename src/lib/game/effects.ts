// What a blow throws off — the first piece of the original's effect system.
//
// The original has ONE effect class and drives every one of them off a table
// of signed bytes: 143 per KIND at 0x4d61e8, scaled per index by 0x4d6c88,
// laid out as twelve timed stages. A stage spawns a CHILD effect of its own,
// and for all five hand-to-hand weapons every live stage spawns the same
// child — id 0x18, a RING. So a hit is two or three expanding, fading bands
// and nothing else. `effects/notes.md` is the read.
//
// Pure, like the rest of lib/game: it steps numbers. Drawing a band is the
// scene's job (`three/effects.ts`).

import type { Random } from './random'
import { CLOUD_DEAD, CLOUD_STEP, FLAME, advanceCloud, cloudSpent, spawnCloud } from './cloud'
import type { Blob, Cloud, CloudStage } from './cloud'
import { spawnJet } from './smokeJets'
import type { JetStage } from './smokeJets'
import { GasCloud } from './gasCloud'
import { GAS_PUFFS, advanceGasPuffs, beginGasPuffs } from './gasPuffs'
import type { GasPuffs } from './gasPuffs'
import { HOOF_PUFF_STEP } from './hoofPuff'
import type { HoofPuff } from './hoofPuff'
import { advanceHung, hungKept } from './hungEffect'
import type { HungEffect } from './hungEffect'
import { advanceChimneySmoke, beginChimneySmoke } from './chimneySmoke'
import type { ChimneySmoke } from './chimneySmoke'
import { advanceHurtPuff } from './hurtPuff'
import type { HurtPuff } from './hurtPuff'
import { advanceNumber } from './damage'
import type { DamageNumber } from './damage'
import { DARK_MOTE, throwDarkPuff } from './darkPuff'
import type { Slot } from './effectPool'
import { EMBER, MOTE_DEAD } from './motes'
import type { Mote, MoteKind } from './motes'
import { advanceMuzzle, beginMuzzle } from './muzzleFlash'
import type { MuzzleFlash, MuzzleId } from './muzzleFlash'
import { layMote, liveMotes, pace, particleAt, retire, stepSlots } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import { BURSTS, CLOUDS, JET, RINGS, stageLetters } from './rowMinusOne'
import { throwSkipSpray } from './skipSpray'
import { STREAMERS_ID, STREAMER_SLOTS, TRAIL_UNTIL, advanceStreamer, streamerMotes, throwStreamer } from './streamers'
import type { Streamer } from './streamers'
import { advanceRing, beginMarker, beginRing } from './targetMarker'
import type { MarkerRing } from './targetMarker'
import { wrapped } from './wrapped'

/**
 * One ring the parent effect lets go, decoded straight out of its row.
 *
 * Every field is exe units and exe FRAMES — the engine steps these once a
 * frame and nothing about them is per-second.
 */
export interface RingStage {
  /** The frame of the parent's life it is born on (`param(when) + 1`). */
  at: number
  /** Where the band's outer edge starts, and how it moves. `drift` is the
   * second difference: the growth's own growth, negative on the sword. */
  radius: number
  growth: number
  drift: number
  /** How thick the band is, and how that thickens. The inner edge is
   * `radius - width`. */
  width: number
  spread: number
  /** How much the ring's own age — 0 to 100 — advances a frame, so it lives
   * `100 / step` frames. A stage whose step is 0 does not run at all, which
   * is the exe's own gate (0x48c6fd). */
  step: number
  /** Five bits each, 0..31, packed at `[ring+0x94]`. */
  colour: [number, number, number]
  /** How far the ring sits off the strike, in game space, Y-down: the row's `param(b+9)`
   * with its sign turned, since the engine adds it to a y that grows upwards
   * (0x48C71E). Zero on every melee kind. */
  lift: number
}

/**
 * A BURST of particles — stages I and J through `0x48c160`, and K and L
 * through `0x48c860`.
 *
 * None of the hand-to-hand rows but the cattle prod's has one; row 0, which
 * is both a thing BREAKING and a grenade going off, has three.
 *
 * **The argument order is now pinned**, and it used to be guesswork. It comes
 * out of `0x48c160` cleanly, and the check is free: the parameter the row
 * gates the whole stage on — it must be greater than zero or nothing is built
 * (0x48c19f) — is the one that lands in `[+0x18]`, the age step. A stage whose
 * particles would never die is a stage the engine refuses, exactly as it
 * refuses a ring with no age step. `0x48c860` is not accounted for
 * instruction by instruction, but it gates on the same two parameters in the
 * same order and packs its colour out of three, so it is read by parallel.
 */
export interface BurstStage {
  /** The frame of the parent's life it goes off on (`param(when) + 1`). */
  at: number
  /** How many. It is `param(base + 0)`, written to `[0x537dec]` so that the
   * child effect — id 0x1a, the one id whose particle count comes out of a
   * global — sizes its own array by it (0x48c8b4, 0x48c1b4). */
  count: number
  /** Five bits each. Out of `param(base+6..8)` for stages K and L; the other
   * two spawner's is the hard-coded 0x4210 (0x48c35d), which is the exact
   * default the particle setter compares against — a mid grey. */
  colour: [number, number, number]
  /** How fast one leaves sideways: `cos(bearing) * param(base+2) * 3`, the
   * cosine in 256ths (0x48c2e6). */
  out: number
  /** …and upward: `rand()%100 * param(base+1) * 3 / 100`, so anywhere from
   * nothing to three times it (0x48c302). Never negative — which is one of
   * the four things that settle which way is up (`cloud.ts`). */
  up: number
  /** `param(base+3)` → `[+0x1c]`, the setter's a4: non-zero, it sets flag
   * bit 0 and every frame each axis of the particle's position moves by
   * `rand() % 1024 × g >> 9 − g`, so anywhere in ±g (`effects/system.md`,
   * § The particle, 0x48a6d6..0x48a735). Zero, the particle moves on its
   * velocity alone. */
  jitter: number
  /** `param(base+4)` → `[+0x1d]`, taken off the vertical every frame
   * (0x48a73e). GRAVITY — see the sign argument in `cloud.ts`. */
  gravity: number
  /** `param(base+5)` → `[+0x18]`, and the gate: a particle lives `100 / this`
   * frames. */
  step: number
  /** The setter's a1 and a2, the size at birth and what it grows by:
   * `param(base+6)` and `param(base+7)` for I and J, `param(base+9)` and
   * `param(base+10)` for K and L (0x48c350..0x48c3b6, 0x48caa6..0x48caf7). */
  size: number
  growth: number
  /** …and its a10, the brightness, the parameter after those. */
  brightness: number
}

/** What one weapon's hit looks like. */
export interface HitEffect {
  /** The effect id the exe spawns (0x476187's own jump table). */
  id: number
  /** The parameter row that id resolves to, through `0x48ccc0`. */
  kind: number
  /** False for one no wait of the battle counts, nor anything it makes (`waitedOn`). */
  waits?: false
  rings: RingStage[]
  bursts?: BurstStage[]
  clouds?: CloudStage[]
  /** Stages D and E, the fans of smoke jets (`smokeJets.ts`). */
  jets?: JetStage[]
  /** The puff a gas cloud lays (lib/game/gasPuffs.ts). */
  gas?: MoteKind
}

const ring = (
  at: number,
  radius: number,
  growth: number,
  drift: number,
  width: number,
  spread: number,
  step: number,
  colour: [number, number, number]
): RingStage => ({ at, radius, growth, drift, width, spread, step, colour, lift: 0 })

/**
 * Skill -> what its hit throws. Keyed by SKILL rather than by kind because
 * that is what the caller has, and note the grouping is NOT the one the
 * impact SOUNDS use — the bayonet shares `I_STAB` with the knife and the prod
 * and shares its ring with neither.
 *
 * Every number is `param(base + n)` off the row, already scaled.
 */
const HITS: Record<number, HitEffect> = {
  // 1 TROTTER, and a boot: the exe's kick arm joins this one (0x47615e).
  1: {
    id: 0x37,
    kind: 0x0b,
    rings: [ring(1, 0, 50, 0, 0, 10, 10, [10, 7, 15]), ring(4, 0, 50, 0, 0, 10, 7, [11, 6, 15])]
  },
  2: {
    id: 0x37,
    kind: 0x0b,
    rings: [ring(1, 0, 50, 0, 0, 10, 10, [10, 7, 15]), ring(4, 0, 50, 0, 0, 10, 7, [11, 6, 15])]
  },
  // 3 BAYONET — the smallest of the four, at half the growth of the rest.
  3: {
    id: 0x36,
    kind: 0x0a,
    rings: [ring(1, 0, 25, 0, 0, 5, 14, [10, 7, 15]), ring(4, 0, 25, 0, 0, 5, 14, [11, 6, 15])]
  },
  // 4 SWORD — three, and the only kind with a second difference: both of its
  // big rings SLOW as they go out. An age step of 2 is fifty frames.
  4: {
    id: 0x38,
    kind: 0x0c,
    rings: [
      ring(1, 0, 50, -2, 0, 20, 4, [10, 7, 15]),
      ring(4, 0, 50, -6, 0, 20, 2, [11, 6, 15]),
      ring(6, 0, 15, 0, 0, 6, 7, [11, 6, 15])
    ]
  },
  // 5 CATTLE PROD — three, and alone of the four a BURST: stage K, fifteen
  // particles on frame 1, thrown neither up nor out and with no gravity, so
  // they sit on the strike point while they age (`effects/melee-and-breaking.md`,
  // row 9's K, the row's bytes from 0x4D6760).
  5: {
    id: 0x39,
    kind: 0x09,
    rings: [
      ring(1, 0, 50, 0, 0, 20, 3, [7, 7, 15]),
      ring(4, 0, 50, 0, 0, 20, 3, [11, 6, 15]),
      ring(6, 0, 50, 0, 0, 10, 3, [15, 6, 15])
    ],
    bursts: [{ at: 1, count: 15, colour: [11, 7, 15], out: 0, up: 0, jitter: 50, gravity: 0, step: 6, size: 3, growth: -3, brightness: 15 }]
  }
}

/** What this skill's hit throws, or null for everything that is not a melee
 * weapon. */
export const hitEffectOf = (skill: number | null): HitEffect | null =>
  skill === null ? null : (HITS[skill] ?? null)

/**
 * PARAMETER ROW 0, all five of its live stages — which is both a thing
 * BREAKING and a grenade going OFF, because the two resolve to the same row.
 *
 * The break handler (0x48d750, whose last act is to run the object's script
 * command) spawns effect **0x3e** at a point jittered ±32 about the object,
 * with two other ids for two special cases it does not take: 0x4b for record
 * type 0x1f, and 6 where `[+0xb3]` is set. The grenade's own destructor arm
 * spawns **0x54** (0x432e75, which falls into the shared tail at 0x435364).
 * Both ids land on the same jump-table arm — `0x488f80`, `push 0; call
 * 0x48ccc0` — so both read row 0, and what separates a blast from a breaking
 * is only the id, which is what decides whether it hurts.
 *
 * Row 0 has **no rings at all** — F, G and H are off, which is why a hit and a
 * blast look nothing alike. What it has is FIVE stages, and until now the
 * remake drew one of them:
 *
 * | stage | frame | spawner | |
 * | ----- | ----- | ------- | - |
 * | B | 1 | 0x48bff0 | seventy sprites, ORANGE |
 * | A | 2 | 0x48bff0 | seventy more, near black |
 * | I | 2 | 0x48c160 | four grey particles, no gravity |
 * | J | 3 | 0x48c160 | four more, thrown higher and living longer |
 * | K | 3 | 0x48c860 | six grey — the only one that was here |
 *
 * So an explosion is a hundred and forty sprites, not six. B's (16,0,0) is the
 * one colour no record wears as authored (`FLAME`, `cloud.ts`): each of its
 * seventy rolls a green of its own, so they come out of the draw at (93, 0..87, 0),
 * dark red through orange to yellow-brown, and A's (4,3,0) at (25,18,0) — the
 * channel gain is `c * 400 >> 6`, nothing divides by the age, and a cloud does not
 * flash the way a ring does. Orange over near-black over grey smoke is what a
 * Hogs of War blast is made of.
 */
export const ROW_ZERO: HitEffect = {
  id: 0x3e,
  kind: 0,
  rings: [],
  clouds: [
    { at: 1, count: 70, colour: FLAME, up: 4, out: 3, gravity: 20, size: 4 },
    { at: 2, count: 70, colour: [4, 3, 0], up: 5, out: 4, gravity: 20, size: 4 }
  ],
  bursts: [
    { at: 2, count: 4, colour: [16, 16, 16], out: 10, up: 0, jitter: 25, gravity: 0, step: 10, size: 12, growth: 15, brightness: 10 },
    { at: 3, count: 4, colour: [16, 16, 16], out: 10, up: 20, jitter: 25, gravity: 0, step: 6, size: 10, growth: 15, brightness: 10 },
    { at: 3, count: 6, colour: [16, 16, 16], out: 10, up: 10, jitter: 0, gravity: 0, step: 3, size: 10, growth: 15, brightness: 8 }
  ]
}

/** What a thing coming apart throws. Row 0, under the id the break handler
 * uses. */
export const BREAK_EFFECT: HitEffect = { ...ROW_ZERO, id: 0x3e }

/** …and what a grenade throws. The same row under the destructor's own id —
 * kept apart so the caller reads as what it is rather than borrowing the
 * other, which is what `three/grenades.ts` used to do. */
export const BLAST_EFFECT: HitEffect = { ...ROW_ZERO, id: 0x54 }

/**
 * **The BAZOOKA's blast is parameter row 1, not row 0.** Its destructor arm
 * (kind 10's, 0x433220, off the table at 0x435A6C) pushes effect **0x53** where
 * the grenade's pushes 0x54, and `byte [0x489680 + id − 1]` sends 0x53 to the arm
 * 0x488FAA, `push 1; call 0x48CCC0` (`effects/rows.md`, § Row 1). The shells and
 * the missiles read the same row under ids of their own, 0x44, 0x45, 0x4D, 0x4E
 * and 0x50..0x52, and come with their weapons.
 *
 * Four live stages, and **no orange fireball**: one near-black cloud on frame 1, the
 * K burst beside it, and on frame 3 the I burst and a five-way fan of grey smoke
 * jets thrown out at 200 a frame, each smoking for fifty frames
 * (`effects/smoke-jets.md`).
 *
 * | stage | frame | |
 * | ----- | ----- | - |
 * | A | 1 | seventy sprites, (3,2,0) near-black, up 3, out 7, gravity 10, size 4 |
 * | K | 1 | ten grey particles, up 10, out 10, jitter 35, step 3 |
 * | D | 3 | five jets, up 200, out 200, gravity 20, (8,8,8), size 3 + rand % 2 |
 * | I | 3 | four grey puffs, up 10, out 10, jitter 45, step 3 |
 */
export const BAZOOKA_EFFECT: HitEffect = {
  id: 0x53,
  kind: 1,
  rings: [],
  clouds: [{ at: 1, count: 70, colour: [3, 2, 0], up: 3, out: 7, gravity: 10, size: 4 }],
  jets: [{ at: 3, count: 5, up: 200, out: 200, gravity: 20, colour: [8, 8, 8], size: 3, roll: 2 }],
  bursts: [
    { at: 3, count: 4, colour: [16, 16, 16], out: 10, up: 10, jitter: 45, gravity: 0, step: 3, size: 13, growth: 13, brightness: 15 },
    { at: 1, count: 10, colour: [16, 16, 16], out: 10, up: 10, jitter: 35, gravity: 0, step: 3, size: 8, growth: 16, brightness: 16 }
  ]
}

/**
 * **The GUIDED MISSILE's burst is parameter row 16.** Its destructor arm (kind
 * 34's, 0x433133, off the table at 0x435A6C) spawns effect **0x48**, and the
 * HOMING MISSILE's (kind 35's, 0x433182) spawns **0x49**; both ids read row 16
 * (`weapons/missiles.md`, § Destructors; `effects/rows.md`, § Row 16).
 *
 * Three live stages, and **no fireball at all**: a seven-way fan of rust smoke
 * jets on the first frame, six grey puffs on the third and six dark particles on
 * the ninth (`effects/smoke-jets.md`, § Where they are on).
 *
 * | stage | frame | |
 * | ----- | ----- | - |
 * | D | 1 | seven jets, up 200, out 200, gravity 20, (17,8,3), size 3 + rand % 2 |
 * | I | 3 | six puffs in 0x48c160's grey, up 20, out 20, jitter 45, gravity 18, step 11 |
 * | K | 9 | six particles, up 30, out 10, jitter 35, gravity 4, step 2, (5,5,5) |
 *
 * The row also carries an A cloud, an E fan and a C block, each with its enable
 * byte at 0, so none of them is drawn.
 */
export const GUIDED_EFFECT: HitEffect = {
  id: 0x48,
  kind: 16,
  rings: [],
  jets: [{ at: 1, count: 7, up: 200, out: 200, gravity: 20, colour: [17, 8, 3], size: 3, roll: 2 }],
  bursts: [
    { at: 3, count: 6, colour: [16, 16, 16], out: 20, up: 20, jitter: 45, gravity: 18, step: 11, size: 13, growth: 13, brightness: 15 },
    { at: 9, count: 6, colour: [5, 5, 5], out: 10, up: 30, jitter: 35, gravity: 4, step: 2, size: 6, growth: 23, brightness: 12 }
  ]
}

/** …and the HOMING MISSILE's: the same row under its own destructor's id. */
export const HOMING_EFFECT: HitEffect = { ...GUIDED_EFFECT, id: 0x49 }

/**
 * **The 15 ROCKET's burst is parameter row 13.** Its destructor arm (kind 46's,
 * 0x433344, off the table at 0x435A6C) spawns effect **0x4B** at 0x433388
 * (`weapons/missiles/destructors.md`), and 0x4B reads row 13
 * (`effects/rows.md`, § Row 13 and the row's bytes from 0x4D692B).
 *
 * Six live stages and **no fireball**: three slowing rings in orange to amber,
 * each with no lift, and three small bursts thrown neither up nor out, all on
 * the first frame. The row's two clouds are authored with their enable bytes
 * at 0.
 *
 * | stage | frame | |
 * | ----- | ----- | - |
 * | G | 1 | ring, radius 8, growth 85, drift −3, spread 21, step 4, (15,2,0) |
 * | I | 1 | six puffs in 0x48c160's grey, jitter 25, step 5 |
 * | K | 1 | four (12,9,0) particles, jitter 30, step 7 |
 * | L | 1 | three grey particles, jitter 15, step 10 |
 * | F | 3 | ring, radius 2, growth 75, drift −2, width 6, spread 25, step 4, (15,7,0) |
 * | H | 6 | ring, radius 2, growth 70, drift −2, spread 30, step 4, (15,10,5) |
 */
export const ROCKET_EFFECT: HitEffect = {
  id: 0x4b,
  kind: 13,
  rings: [
    ring(1, 8, 85, -3, 0, 21, 4, [15, 2, 0]),
    ring(3, 2, 75, -2, 6, 25, 4, [15, 7, 0]),
    ring(6, 2, 70, -2, 0, 30, 4, [15, 10, 5])
  ],
  bursts: [
    { at: 1, count: 6, colour: [16, 16, 16], out: 0, up: 0, jitter: 25, gravity: 0, step: 5, size: 4, growth: 10, brightness: 13 },
    { at: 1, count: 4, colour: [12, 9, 0], out: 0, up: 0, jitter: 30, gravity: 0, step: 7, size: 7, growth: -4, brightness: 20 },
    { at: 1, count: 3, colour: [16, 16, 16], out: 0, up: 0, jitter: 15, gravity: 0, step: 10, size: 5, growth: -4, brightness: 16 }
  ]
}

/**
 * **A PIG'S DEATH blast is parameter row 7**, effect id **0x56**: the land death's
 * (0x468876), the gibbed body's (0x468A28), 51 SUICIDE's (0x47CC0B) and 56 SHOCKWAVE's
 * (0x47CCDA), whatever force and range each has. Only 0x56 reads the row
 * (`effects/rows.md`, § Row 7).
 *
 * Four live stages, all on the first frame: **two clouds of a hundred** and two
 * bursts, a pale blue-grey one thrown up and a rust one, no ring. A sprite of the clouds
 * is a dim red-brown, and two hundred added at one point come to yellow before they part.
 *
 * | stage | frame | |
 * | ----- | ----- | - |
 * | A | 1 | a hundred sprites, (6,2,0), up 1, out 2, gravity 6, size 5 |
 * | B | 1 | a hundred more, (6,2,0), up 2, out 1, gravity 7, size 4 |
 * | K | 1 | eight (10,12,14) particles, up 20, out 10, jitter 25, gravity 2, step 7, shrinking |
 * | L | 1 | four (17,6,0) particles, up 10, out 10, jitter 25, gravity 4, step 7, shrinking |
 */
export const DEATH_BLAST: HitEffect = {
  id: 0x56,
  kind: 7,
  rings: [],
  clouds: [
    { at: 1, count: 100, colour: [6, 2, 0], up: 1, out: 2, gravity: 6, size: 5 },
    { at: 1, count: 100, colour: [6, 2, 0], up: 2, out: 1, gravity: 7, size: 4 }
  ],
  bursts: [
    { at: 1, count: 8, colour: [10, 12, 14], out: 10, up: 20, jitter: 25, gravity: 2, step: 7, size: 16, growth: -8, brightness: 16 },
    { at: 1, count: 4, colour: [17, 6, 0], out: 10, up: 10, jitter: 25, gravity: 4, step: 7, size: 16, growth: -7, brightness: 16 }
  ]
}

/**
 * …and a death in the WATER is parameter row 8, effect id **0x5B** (0x4688F4), which goes
 * off deep under the bed (lib/game/corpses.ts, `WET_DEATH_DEPTH`). Only 0x5B reads the row
 * (`effects/rows.md`, § Row 8).
 *
 * | stage | frame | |
 * | ----- | ----- | - |
 * | K | 1 | twenty (12,12,12) particles, out 10, jitter 30, gravity −10, so they rise, step 6, shrinking |
 * | L | 1 | eight grey ones, out 10, jitter 25, step 7 |
 * | B | 5 | a hundred grey sprites, up 4, out 2, no gravity, size 4 |
 * | F | 13 | ring, growth 200, width 20, spread 10, step 9, (14,14,15), lift +600 |
 * | G | 14 | ring, as F but growth 150 |
 */
export const WET_DEATH_BLAST: HitEffect = {
  id: 0x5b,
  kind: 8,
  rings: [
    { at: 13, radius: 0, growth: 200, drift: 0, width: 20, spread: 10, step: 9, colour: [14, 14, 15], lift: -600 },
    { at: 14, radius: 0, growth: 150, drift: 0, width: 20, spread: 10, step: 9, colour: [14, 14, 15], lift: -600 }
  ],
  clouds: [{ at: 5, count: 100, colour: [16, 16, 16], up: 4, out: 2, gravity: 0, size: 4 }],
  bursts: [
    { at: 1, count: 20, colour: [12, 12, 12], out: 10, up: 0, jitter: 30, gravity: -10, step: 6, size: 18, growth: -10, brightness: 20 },
    { at: 1, count: 8, colour: [16, 16, 16], out: 10, up: 0, jitter: 25, gravity: 0, step: 7, size: 13, growth: 0, brightness: 16 }
  ]
}

/**
 * …and the JETPACK's pack coming down. Its destructor (0x434E48) spawns effect
 * **0x52** at 0x434F91 (`weapons/jetpack.md`), and 0x52 is one of the ids that
 * read parameter row 1 (`effects/parameters.md`, § Which ids read which row):
 * the bazooka's near-black cloud and its five grey jets, not a grenade's row 0.
 */
export const JETPACK_EFFECT: HitEffect = { ...BAZOOKA_EFFECT, id: 0x52 }

/**
 * …and the BIG_GUN's 39 LONG RANGE SHELL going off. Its destructor (0x434865)
 * spawns effect **0x4E** (`weapons/artillery.md` § The six shells), and
 * `byte [0x489680 + 0x4E − 1]` is 0x34, whose arm in the table at 0x489574 is
 * 0x488FAA, `push 1` — parameter row 1 (`effects/parameters.md`, § Which ids
 * read which row): the bazooka's near-black cloud and its five grey jets.
 */
export const SHELL_EFFECT: HitEffect = { ...BAZOOKA_EFFECT, id: 0x4e }

/**
 * …and its 44 SHOCK SHELL's, effect **0x50** (destructor 0x434C5A, 0x434CA6),
 * and its 43 1000 LBS SHELL's, **0x51** (destructor 0x434CE7, 0x434D2B): both
 * ids read parameter row 1 too (`weapons/artillery.md` § The six shells;
 * `effects/parameters.md`, § Which ids read which row).
 */
export const SHOCK_SHELL_EFFECT: HitEffect = { ...BAZOOKA_EFFECT, id: 0x50 }
export const THOUSAND_LBS_EFFECT: HitEffect = { ...BAZOOKA_EFFECT, id: 0x51 }

/**
 * …and its 42 FIRE RAIN SHELL's, effect **0x4D** (kind 5's destructor arm
 * 0x434543, 0x434595): `byte [0x489680 + 0x4D − 1]` is 0x34, the same slot as
 * 0x4E's, whose arm 0x488FAA pushes 1 — parameter row 1
 * (`weapons/artillery.md` § The six shells; `effects/parameters.md`, § Which
 * ids read which row).
 */
export const FIRE_RAIN_SHELL_EFFECT: HitEffect = { ...BAZOOKA_EFFECT, id: 0x4d }

/**
 * **A MINE does NOT go off like a grenade. It is parameter row 14.**
 *
 * The remake blew every charge up with row 0, which is what a grenade and a
 * breaking crate share — and that was never read for the mine, only assumed.
 * The two mine rows' effect ids **0x4c and 0x55** (`weapons/mines.md`: the only
 * field the two flavours differ in) go through the same two-level dispatch every
 * other id does — `byte [0x489680 + id − 1]` gives the slot, 51 and 56, both
 * slots hold `0x488fb8`, and that arm is `push 0xE; call 0x48ccc0`. So both
 * flavours read **row 14**, identically, and neither reads row 0.
 *
 * The stage map is now pinned end to end rather than stage by stage. Every one of
 * the twelve is `flag = param(f) == 1`, `when = param(f+1)`, `base = param(f+2)`,
 * and the twelve spawners are read straight off the update (0x48bcaa..0x48bf1b):
 *
 * | stage | flag | spawner | | stage | flag | spawner |
 * | - | - | - | - | - | - | - |
 * | A | 0x00 | cloud 0x48bff0 | | G | 0x21 | ring 0x48c6d0 |
 * | B | 0x0a | cloud 0x48bff0 | | H | 0x2e | ring 0x48c6d0 |
 * | C | 0x53 | inline | | I | 0x5b | burst 0x48c160 |
 * | D | 0x3b | 0x48c410 | | J | 0x66 | burst 0x48c160 |
 * | E | 0x47 | 0x48c410 | | K | 0x71 | burst 0x48c860 |
 * | F | 0x14 | ring 0x48c6d0 | | L | 0x80 | burst 0x48c860 |
 *
 * Run row 0 through it and out comes `ROW_ZERO` above to the number, frames and
 * all — which is the check that says the map is right and not a story.
 *
 * Row 14 is a different picture in every part of it, and **all of it lands on
 * frame 1** where a grenade's is staged over three:
 *
 * | | a GRENADE (row 0) | a MINE (row 14) |
 * | - | - | - |
 * | fireball | TWO clouds, orange then near-black | **one**, dim (5,2,0), rising less and falling harder |
 * | ring | none | **one**, and it SLOWS — drift −2, in a warm (13,10,4) |
 * | smoke | 14 puffs thrown outward over frames 2 and 3 | **18 thrown straight up**, out 0 |
 *
 * A mine is buried, so its blast goes UP and not out, and it throws a brown
 * shockwave a grenade has none of. Nothing here is invented: `beginEffect` reads
 * these fields the same way it reads row 0's.
 *
 * The RING's `lift` is the one number that needed a decision. The row says
 * **+100** and +y is up in the engine (`cloud.ts` settles that from four
 * directions), so it sits 100 ABOVE the blast — which in this Y-down space is
 * −100: flipped on the way in, the way `cloud.ts` flips.
 */
export const MINE_EFFECT: HitEffect = {
  id: 0x4c,
  kind: 14,
  rings: [
    {
      at: 1,
      radius: 0,
      growth: 95,
      drift: -2,
      width: 0,
      spread: 41,
      step: 8,
      colour: [13, 10, 4],
      lift: -100
    }
  ],
  clouds: [{ at: 1, count: 70, colour: [5, 2, 0], up: 3, out: 2, gravity: 30, size: 4 }],
  bursts: [
    { at: 1, count: 10, colour: [16, 16, 16], out: 0, up: 60, jitter: 30, gravity: 18, step: 6, size: 2, growth: 14, brightness: 15 },
    { at: 1, count: 8, colour: [16, 16, 16], out: 0, up: 60, jitter: 30, gravity: 18, step: 6, size: 2, growth: 14, brightness: 10 }
  ]
}

/**
 * **TNT and the SUPER TNT go off on parameter row 15**, effect id **0x59**.
 *
 * Their two rows, 53 and 52, share one destructor arm, 0x4340c6, and it spawns
 * 0x59 where a grenade's spawns 0x54 (`weapons/mines.md`). Through the slot map
 * at 0x489680 that id reads row **15**, and only it does — stages A F G H I J K
 * (`effects/parameters.md`; `effects/rows.md`, § Row 15).
 *
 * Built like the mine's row 14, and more of it: one dim cloud, and THREE warm
 * rings stacked one over the other, each born four frames after the last and
 * higher up — lifts +100, +300 and +600, +y up, so a rising column of
 * shockwaves (flipped on the way in, as `MINE_EFFECT`'s is). Every ring slows
 * (drift −3), and each is shorter-lived than the one under it — steps 10, 12 and
 * 15 — though the first is still up when the third is born. The smoke goes
 * straight up like a mine's (out 0), harder and falling harder, the K burst in a
 * pale (13,13,6).
 *
 * | stage | frame | |
 * | ----- | ----- | - |
 * | A | 1 | seventy sprites, (5,2,0), up 5, out 3, gravity 30, size 4 |
 * | F | 1 | ring, growth 140, drift −3, spread 55, step 10, (15,13,7), lift +100 |
 * | I | 1 | five grey puffs, up 90, out 0, jitter 45, gravity 32, step 13 |
 * | K | 3 | two (13,13,6) puffs, up 90, out 0, jitter 45, gravity 32, step 12 |
 * | J | 4 | four grey puffs, up 90, out 0, jitter 45, gravity 32, step 12 |
 * | G | 5 | ring, as F but step 12, lift +300 |
 * | H | 9 | ring, as F but step 15, lift +600 |
 */
export const TNT_EFFECT: HitEffect = {
  id: 0x59,
  kind: 15,
  rings: [
    { at: 1, radius: 0, growth: 140, drift: -3, width: 0, spread: 55, step: 10, colour: [15, 13, 7], lift: -100 },
    { at: 5, radius: 0, growth: 140, drift: -3, width: 0, spread: 55, step: 12, colour: [15, 13, 7], lift: -300 },
    { at: 9, radius: 0, growth: 140, drift: -3, width: 0, spread: 55, step: 15, colour: [15, 13, 7], lift: -600 }
  ],
  clouds: [{ at: 1, count: 70, colour: [5, 2, 0], up: 5, out: 3, gravity: 30, size: 4 }],
  bursts: [
    { at: 1, count: 5, colour: [16, 16, 16], out: 0, up: 90, jitter: 45, gravity: 32, step: 13, size: 10, growth: -8, brightness: 15 },
    { at: 4, count: 4, colour: [16, 16, 16], out: 0, up: 90, jitter: 45, gravity: 32, step: 12, size: 10, growth: -8, brightness: 16 },
    { at: 3, count: 2, colour: [13, 13, 6], out: 0, up: 90, jitter: 45, gravity: 32, step: 12, size: 10, growth: 10, brightness: 8 }
  ]
}

/**
 * **What a gun's round or a dart leaves where it ends is parameter row 17**, effect
 * id **0x3F**: the destructor arm 0x434D73 spawns it where the round is
 * (`weapons/round-arms.md`; which rounds, lib/game/roundPuff.ts), and id 0x3F's Init
 * arm 0x489067 pushes row 17 (`effects/rows.md`, § Row 17). Stage F alone, on the
 * effect's first frame: one flat pale-green ring, radius 0 growing 25 a frame, its
 * band 7 thicker a frame, age step 16. The row's clouds, its G and H rings and its
 * bursts are authored with their enable bytes at 0.
 *
 * No wait counts it: no wait of the exe's asks after an effect (`turns/aftermath.md`
 * § After a death), and a shot's turn is to end no later for its puff.
 */
export const ROUND_EFFECT: HitEffect = {
  id: 0x3f,
  kind: 17,
  waits: false,
  rings: [ring(1, 0, 25, 0, 0, 7, 16, [16, 22, 15])]
}

/**
 * **…and the 11 SNIPER RIFLE's is row 18**, effect id **0x40** (the destructor arm
 * 0x434DA2, 0x434DCD; the Init arm 0x489075; `effects/rows.md`, § Row 18): three rings
 * in one place, stages F, G and H, alike but for when and the colour. Red on the
 * effect's first frame, orange on its third, a pale yellow on its fourth, each growing
 * 40 a frame, its band 10 thicker, age step 8. Its clouds and bursts are row 17's, off.
 */
export const SNIPER_ROUND_EFFECT: HitEffect = {
  id: 0x40,
  kind: 18,
  waits: false,
  rings: [
    ring(1, 0, 40, 0, 0, 10, 8, [16, 0, 0]),
    ring(3, 0, 40, 0, 0, 10, 8, [17, 8, 0]),
    ring(4, 0, 40, 0, 0, 10, 8, [21, 20, 6])
  ]
}

/**
 * What a landing kicks up: effect id **0x1E**, parameter row **5** (Init's arm
 * 0x489106). Row 5 has one live stage, a RING on frame 1: small, grey and gone
 * in five frames. The hard landing's handler spawns it (0x4710fa..0x471143),
 * and it is the only "dust" that routine has.
 */
export const LANDING_DUST_EFFECT: HitEffect = {
  id: 0x1e,
  kind: 5,
  rings: [ring(1, 40, 50, 1, 20, 10, 20, [7, 7, 7])]
}

/**
 * What a leaping FISH leaves as it falls back: effect id **0x1F**, which reads
 * the landing's row 5 too (`effects/parameters.md` § Which ids read which row):
 * Init's slot map sends 0x1E and 0x1F to the one arm 0x489106, `push 5` and
 * the row's setter, nothing else (the map's bytes for both at 0x48969D and
 * 0x48969E are 0x1A, the arm table 0x489574's entry 26). The same small grey
 * ring. Spawned at the fish's body's point (0x439030..0x439058,
 * `objects/animals.md` § The fish).
 */
export const FISH_SPLASH_EFFECT: HitEffect = { ...LANDING_DUST_EFFECT, id: 0x1f }

/**
 * A SPLASH — effect id **0x0E**, parameter row **2**, and the whole of it is
 * decoded.
 *
 * It is what a thrown thing leaves when water douses it (0x437d26,
 * `lib/game/grenade.ts` has the arm). Its own Init arm is the one that snaps its
 * y to the WATER HEIGHT before anything else — `0x4A5140(x, z)` into
 * `[this+0xAA]` at 0x488c19 — so however deep the thing was when it was doused,
 * the splash is drawn on the surface. That is why the grenade can sink out of
 * sight and the splash still land where it went in.
 *
 * Row 2 is three RINGS in a near-white (14,14,15) at a lift of **−500**, +y up, so 500
 * UNDER the water (0x48C71E, onto the y of 0x488C22) — plus a sixty-sprite white cloud
 * and a ten-particle burst. A ring this plain shows its underside alone
 * (`three/ringMesh.ts`), so an eye over the water sees the cloud and the burst.
 */
export const SPLASH_EFFECT: HitEffect = {
  id: 0x0e,
  kind: 2,
  rings: [
    { at: 2, radius: 0, growth: 100, drift: 5, width: 20, spread: 0, step: 9, colour: [14, 14, 15], lift: 500 },
    { at: 3, radius: 0, growth: 50, drift: 5, width: 20, spread: 0, step: 6, colour: [14, 14, 15], lift: 500 },
    { at: 5, radius: 20, growth: 100, drift: 10, width: 20, spread: 0, step: 6, colour: [14, 14, 15], lift: 500 }
  ],
  clouds: [{ at: 3, count: 60, colour: [15, 15, 15], up: 3, out: 1, gravity: 30, size: 4 }],
  bursts: [
    { at: 3, count: 10, colour: [8, 8, 8], out: 20, up: 90, jitter: 25, gravity: 26, step: 3, size: 0, growth: 2, brightness: 20 }
  ]
}

/**
 * One little cloud of the POISON GAS — effect **0x5E**, nothing but its puffs
 * (lib/game/gasPuffs.ts): the id reads no parameter row (`[+0xDC]` keeps Init's
 * −1, 0x4881DC), so no stage of it ever runs (`effects/gas-cloud.md`). The
 * canister spawns one every 5th frame of its flight (lib/game/gas.ts), so the
 * plume is a CHAIN of them, not this one grown big.
 */
export const GAS_EFFECT: HitEffect = {
  id: GasCloud.Poison,
  kind: -1,
  rings: [],
  gas: GAS_PUFFS[GasCloud.Poison]
}

/** …the FREEZE's, effect **0x5D**, and the MADNESS's, **0x5F**: the same two
 * arms (0x489083, 0x48B392), a colour of their own each. */
export const FREEZE_GAS_EFFECT: HitEffect = {
  id: GasCloud.Freeze,
  kind: -1,
  rings: [],
  gas: GAS_PUFFS[GasCloud.Freeze]
}

export const MADNESS_GAS_EFFECT: HitEffect = {
  id: GasCloud.Madness,
  kind: -1,
  rings: [],
  gas: GAS_PUFFS[GasCloud.Madness]
}

/**
 * The MEDICINE BALL going off — effect id **0x60**, parameter row **4**: the
 * ball's destructor (kind 0x25's, 0x4331D1) spawns it, and id 0x60 alone reads
 * the row at 0x4D6424 (`effects/rows.md`, § Row 4; `python effects/row4.py 4`
 * prints it).
 *
 * Live stages F, K and L, all on frame 1, and **step 1 across the board**: the
 * ring and both bursts live the full hundred frames, the longest-lived stages
 * of any row read. No clouds, no fireball — the heal is a slow blue-violet
 * ring and twenty gently rising blue motes.
 *
 * | stage | frame | |
 * | ----- | ----- | - |
 * | F | 1 | ring, radius 20, growth 75, drift 0, width 20, spread 60, step 1, (4,2,10), lift +100 |
 * | K | 1 | ten (4,1,16) motes, up 10, out 10, jitter 15, gravity 2, step 1 |
 * | L | 1 | ten (4,1,9) motes, up 20, out 10, jitter 10, gravity 2, step 1 |
 *
 * The ring is the only one in the table with age step 1, so it grows a
 * hundred frames, to 20 + 75 × 100 = 7520 units, far past the field the ball
 * heals: that is the row. Its lift of +100 is above the burst, +y up, so −100
 * in this Y-down space, flipped on the way in as `MINE_EFFECT`'s is. Row 4 also
 * carries authored stages under an enable byte of 0 (G, D, E, C, I, J), which
 * stay off: the flags, not the data, decide.
 */
export const HEAL_EFFECT: HitEffect = {
  id: 0x60,
  kind: 4,
  rings: [
    { at: 1, radius: 20, growth: 75, drift: 0, width: 20, spread: 60, step: 1, colour: [4, 2, 10], lift: -100 }
  ],
  bursts: [
    { at: 1, count: 10, colour: [4, 1, 16], out: 10, up: 10, jitter: 15, gravity: 2, step: 1, size: 9, growth: 30, brightness: 31 },
    { at: 1, count: 10, colour: [4, 1, 9], out: 10, up: 20, jitter: 10, gravity: 2, step: 1, size: 8, growth: 19, brightness: 16 }
  ]
}

/**
 * A BOMBLET going off — effect id **0x47**, parameter row **6**, read through
 * the same validated accessor HEAL_EFFECT's row was (2026-08-28). Live
 * stages I and K only — no clouds, no rings: SIX grey puffs on frame 2 and
 * six more, faintly warm (20,16,16), on frame 3. A dry crack of a dozen
 * sparks against the grenade's hundred-and-forty-sprite fireball, which is
 * how five of them going off around a cluster's pop read as children of it.
 * (Row 6 also carries an authored-but-off J stage; the flags decide.)
 */
export const BOMBLET_EFFECT: HitEffect = {
  id: 0x47,
  kind: 6,
  rings: [],
  bursts: [
    { at: 2, count: 6, colour: [16, 16, 16], out: 10, up: 10, jitter: 25, gravity: 0, step: 7, size: 10, growth: 15, brightness: 15 },
    { at: 3, count: 6, colour: [20, 16, 16], out: 10, up: 10, jitter: 0, gravity: 0, step: 3, size: 10, growth: 15, brightness: 8 }
  ]
}

/**
 * …and a SUB-SHELL's, effect id **0x4A**: the mortar's three and the airburst's
 * five (id 399, destructor 0x433249, pushed at 0x433295). Its slot byte at
 * 0x4896C9 gives the same arm as the bomblet's, 0x488F8E, `push 6`, so it is
 * row 6 to the number (`effects/rows.md`, § Row 6; `weapons/cluster.md`).
 */
export const SUB_SHELL_EFFECT: HitEffect = { ...BOMBLET_EFFECT, id: 0x4a }

/**
 * A MORTAR shell going off — effect id **0x58**, parameter row **3**
 * (`effects/rows.md`, § Row 3; `python effects/row4.py 3` prints it). Live
 * stages I, J, K and L only: no clouds and no rings, so no fireball. Fourteen
 * grey puffs on the effect's first frame, seven thrown up and seven flung flat
 * and falling, and ten more on its fifth, the same pair again in the row's own
 * (16,16,16). Every one lives `100 / 4` = 25 frames.
 *
 * | stage | frame | |
 * | ----- | ----- | - |
 * | I | 1 | seven puffs, up 20, out 20, jitter 20, gravity 0, step 4 (0x48C160's grey) |
 * | J | 1 | seven puffs, up 0, out 20, jitter 20, gravity 4, step 4 (0x48C160's grey) |
 * | K | 5 | five, (16,16,16), up 20, out 20, jitter 20, gravity 0, step 4 |
 * | L | 5 | five, (16,16,16), up 20, out 20, jitter 20, gravity 4, step 4 |
 */
export const MORTAR_EFFECT: HitEffect = {
  id: 0x58,
  kind: 3,
  rings: [],
  bursts: [
    { at: 1, count: 7, colour: [16, 16, 16], out: 20, up: 20, jitter: 20, gravity: 0, step: 4, size: 15, growth: 20, brightness: 16 },
    { at: 1, count: 7, colour: [16, 16, 16], out: 20, up: 0, jitter: 20, gravity: 4, step: 4, size: 15, growth: 20, brightness: 16 },
    { at: 5, count: 5, colour: [16, 16, 16], out: 20, up: 20, jitter: 20, gravity: 0, step: 4, size: 15, growth: 20, brightness: 16 },
    { at: 5, count: 5, colour: [16, 16, 16], out: 20, up: 20, jitter: 20, gravity: 4, step: 4, size: 15, growth: 20, brightness: 16 }
  ]
}

/**
 * …and an AIRBURST's, effect id **0x5A** — the 31 AIRBURST's own burst while
 * the global at 0x51BAB8 is nil (0x4333DC), and the 32 SUPER AIRBURST's
 * (0x433763) with no test at all (`weapons/cluster.md`). It reads row 3 too
 * (`effects/rows.md`, § Row 3), the mortar's picture to the number.
 */
export const AIRBURST_EFFECT: HitEffect = { ...MORTAR_EFFECT, id: 0x5a }

/**
 * A SWAMP DEATH's second effect, id **0x03**: it has no parameter row
 * (`[+0xDC]` is −1, 0x4881DC) and no stage, and draws nothing of its own. Its
 * Init throws three to seven STREAMERS (lib/game/streamers.ts), which is all of
 * it (`effects/streamers.md`; the kind-2 arm, `damage/remains.md`, 0x4689DD).
 */
export const STREAMERS_EFFECT: HitEffect = { id: STREAMERS_ID, kind: -1, rings: [] }

/** How far round the burst fans its particles: the same 1638.4-per-turn unit
 * the ring is drawn in, stepped `0x648 / count` a particle (0x48cb0b). */
const BURST_SPREAD = 0x648 / 1638.4

/** The jitter on each one's bearing: `rand() % 30` of that same turn
 * (0x48c983). */
const BURST_WOBBLE = 30 / 1638.4

/** The count a ring is drawn by — `[ring+0x84]`, set by effect 0x18's own
 * constructor arm (0x488DF7). */
const RING_COUNT = 32

/** How much of the turn one of a ring's quads takes, in radians: `0x648 / count`,
 * integer — 1608/32 = 50 — where both of the exe's trig calls close at 1638.4. */
export const RING_STEP = (Math.floor(0x648 / RING_COUNT) / 1638.4) * 2 * Math.PI

/**
 * How many quads a ring is drawn in: one more than its count.
 *
 * The exe starts at 0 and goes round again while the quad's number is not over the
 * count (0x48A1B8, 0x48A3AD..0x48A3B4). So 33 steps of 50 reach 1650 of 1638.4: the
 * ring is closed, and the last quad lies over the first 11.6 of the first one. In the
 * exe that sliver is brighter in part or not at all, by the angle, since depth is tested
 * quad by quad; here both quads always add (docs/facts/effects.md, the `[gap]`).
 */
export const RING_QUADS = RING_COUNT + 1

/** The age a ring dies at (0x48a84e). */
export const RING_DEAD = 100

/** What multiplies a colour component before the age divides it: `c*5*5*16`
 * at 0x48a13e. */
const RING_GAIN = 400

/** A ring in flight. Positions are game space (Y-down), sizes exe units. */
export interface Ring {
  x: number
  y: number
  z: number
  radius: number
  growth: number
  drift: number
  width: number
  spread: number
  age: number
  step: number
  colour: [number, number, number]
}

/** The type both burst spawners hand 0x48A8B0 for a puff (0x48C345, 0x48CA5A). */
export const BURST_TYPE = 3

/** What a burst's setter makes of a puff (`effects/burst.md`): the stage's colour, the
 * row's own for K and L and the hard-coded 0x4210 grey for I and J, and the rest the
 * row's. */
const burstKind = (stage: BurstStage): MoteKind => ({
  type: BURST_TYPE,
  size: stage.size,
  growth: stage.growth,
  ageStep: stage.step,
  jitter: stage.jitter,
  gravity: stage.gravity,
  colour: stage.colour,
  brightness: stage.brightness
})

/** When the counter reads this, a parameter row's own effect gives its one particle, which
 * is never drawn, an age step as great (0x48BF05..0x48BF17): it is put out in that update,
 * and the effect with it, whatever its children do. */
const ROW_LIFE = 100

/** How many particles a row's own effect has room for: one, but the splash's id, 0x0E,
 * fifty (the count table, 0x487D34..0x488088). It lays one all the same (0x48CCC0). */
export const rowRoom = (effect: Pick<HitEffect, 'id'>): ParticleArray['room'] =>
  effect.id === SPLASH_EFFECT.id ? 50 : 1

/**
 * One entry of the world's list of effects: a PARENT, with the stages it has still
 * to let go, or a CHILD one of them built. A child is an effect of its own, appended
 * behind everything else (the constructor 0x4A7DB0), and carries one thing: a ring, a
 * burst's puffs, a cloud, a smoke jet or a streamer. A gas cloud carries its puffs
 * itself and throws nothing, and so do what a pig lets go and what hangs on a
 * projectile.
 */
export interface Effect {
  /** Whole frames since it was spawned — what a stage's `at` is compared to. It
   * is the exe's tick counter `[+0x9C]`: 0 at birth and ticked ahead of the
   * stages, so the first step is frame 1 and a `when` byte of 0 fires on it
   * (`effects/fuse.md`, 0x48A5D6; `effects/stages.md`, 0x48BC81..0x48BEE3). */
  frame: number
  /** Fractional frames carried between updates, so the count stays the exe's
   * even though the renderer's step is seconds. A child takes its parent's. */
  carry: number
  /** Its particles (lib/game/particleSlots.ts): with the last of them it ends
   * (0x48A796). One that shows something else has one that is not drawn, to last as long. */
  readonly particles: ParticleArray
  /** `[+0x31]`: the walk deletes it after its next update (0x4A8985). */
  finished: boolean
  /** `[+0xA0]` = 2, `makeInert`. */
  inert: boolean
  /** Its arrays went to a full memory (`strip`). */
  stripped: boolean
  /** Whether the battle's waits count it (`waitedOn`). */
  waits: boolean
  /** Built by the last object of the list, so first stepped a frame later. */
  late: boolean
  /** Built in a pig's own update, which the walk goes on from to the end of the list
   * and so to this one, or by a landing (0x4A8955) or a press (the fire routine 0x48FCA0)
   * before the walk began: stepped in the step that made it (0x4A896B,
   * `effects/child-first-update.md`). Down once that step is taken. */
  fresh: boolean
  /** Whether a full pool passes it by when it looks for a slot to take
   * (`effects/pool.md`; lib/game/hungEffect.ts, `hungKept`). */
  kept: boolean
  /** The one of the pool's fifty it lives in; null until the list has given it one
   * (lib/game/effectList.ts). */
  slot: Slot | null
  /** A parent's row, with the stages it lets go on their frames; null on every other. */
  row: HitEffect | null
  rings: Ring[]
  /** What is seen of a burst's puffs, and of any other of that type it has up: an effect
   * whose particles were not reset shows the ones it found. */
  readonly smoke: Mote[]
  clouds: Cloud[]
  /** A smoke jet: an id-0x02 child, a grey head and a trail in the row's colour
   * (lib/game/smokeJets.ts). */
  jets: Streamer[]
  /** An id-0x02 child effect 0x03 threw, or one on its own (lib/game/streamers.ts). */
  streamers: Streamer[]
  /** A gas cloud's puffs (lib/game/gasPuffs.ts); null on every other effect. */
  gas: GasPuffs | null
  /** A hoof's puff (lib/game/hoofPuff.ts); null on every other effect. */
  hoof: HoofPuff | null
  /** A puff of five particles a pig let go: its smoke, its breath, a mad one's steam
   * (lib/game/hurtPuff.ts); null on every other effect. */
  puff: HurtPuff | null
  /** …of effect 6's dark particles (lib/game/darkPuff.ts). */
  readonly dark: Mote[]
  /** …and of every other type: a drum's flash as it catches, or a spark it throws
   * (lib/game/litDrum.ts), a shot's muzzle effect (lib/game/muzzleFlash.ts), and a skip's
   * droplets (lib/game/skipSpray.ts). */
  readonly lit: Mote[]
  /** One of a target marker's five rings (lib/game/targetMarker.ts); null on every other
   * effect. */
  marker: MarkerRing | null
  /** What hangs on a projectile: a charge's fuse, a droplet's flame, the jetpack's
   * exhaust, a trail (lib/game/hungEffect.ts); null on every other effect. */
  hung: HungEffect | null
  /** A floating number (lib/game/damage.ts); null on every other effect. */
  number: DamageNumber | null
  /** A chimney's smoke (lib/game/chimneySmoke.ts); null on every other effect. */
  chimney: ChimneySmoke | null
  /** A shot's muzzle effect (lib/game/muzzleFlash.ts); null on every other effect. */
  muzzle: MuzzleFlash | null
  /** Where it was made, and a child where its parent stands. */
  at: { x: number; y: number; z: number }
}

/** What an effect is built in: the slot and the particles the list has found for it. */
export interface Berth {
  slot: Slot
  particles: ParticleArray
  /** Ask the memory for a cloud's records, so many; false when it has no place for them. */
  records(count: CloudStage['count']): boolean
}

/** What of its own particles is drawn as they are, not by the art of what it carries. */
const plainMotes = (one: Effect): Mote[] => {
  const byArt = one.jets.length > 0 || one.streamers.length > 0 || one.gas !== null || one.puff !== null
  const hung = one.hung !== null && !('fuse' in one.hung.art)
  if (one.inert || byArt || hung || one.marker !== null || one.number !== null || one.chimney !== null) return []
  return liveMotes(one.particles.slots)
}

/** An entry built in `berth` that carries `carried` and nothing else. */
const entry = ({ particles }: Pick<Berth, 'particles'>, at: Effect['at'], carried: Partial<Effect>): Effect => ({
  frame: 0,
  carry: 0,
  particles,
  finished: false,
  inert: false,
  stripped: false,
  waits: true,
  late: false,
  fresh: false,
  kept: false,
  slot: null,
  row: null,
  rings: [],
  get smoke() {
    return plainMotes(this).filter(({ kind }) => kind.type === BURST_TYPE)
  },
  clouds: [],
  jets: [],
  streamers: [],
  gas: null,
  hoof: null,
  puff: null,
  get dark() {
    return plainMotes(this).filter(({ kind }) => kind.type === DARK_MOTE.type)
  },
  get lit() {
    return plainMotes(this).filter(({ kind }) => kind.type !== BURST_TYPE && kind.type !== DARK_MOTE.type)
  },
  marker: null,
  hung: null,
  number: null,
  chimney: null,
  muzzle: null,
  at: { ...at },
  ...carried
})

/** Lay the one particle that is not drawn, which is the effect's life, its age step its
 * type's own: a row's own effect writes no other (0x48CCC0). */
const layEmber = (particles: ParticleArray, at: Effect['at']): void => layMote(particles, () => particleAt(EMBER, at))

/** …and write an age step into the slot, whether or not there was room for the particle,
 * and whatever the step is (0x48C82C..0x48C844 for a ring's, 0x48C11F for a cloud's). */
function layPaced(particles: ParticleArray, at: Effect['at'], ageStep: MoteKind['ageStep']): void {
  layEmber(particles, at)
  pace(particles, ageStep)
}

/** Spawn one at a point in game space. */
export function beginEffect(effect: HitEffect, at: Effect['at'], berth: Berth): Effect {
  if (effect.gas !== undefined) return entry(berth, at, { gas: beginGasPuffs(effect.gas, at, berth.particles) })
  // Effect 0x03 lays its own when it has thrown its children (`makeInert`).
  if (effect.kind >= 0) layEmber(berth.particles, at)
  return entry(berth, at, { row: effect, waits: effect.waits ?? true })
}

/**
 * One STREAMER, id 0x02, an entry of its own: what effect 0x03 makes each of its
 * children with (0x488361), and what a broken building's dead arm and a wrecked
 * hull's (a downed ambient airship's included) each make right after their blast, the
 * very same call at 0x440039 and 0x49ACFD (`effects/streamers.md` § A broken building
 * and a wrecked hull).
 */
export const streamerEffect = (at: Effect['at'], berth: Berth, random: Random): Effect =>
  entry(berth, at, { streamers: [throwStreamer(at, random, berth.particles)] })

/**
 * A HOOF's puff, ids 0x27..0x2D. It ends by its one undrawn particle, whose age steps
 * 0x14 (0x4890BE), so an id that shows nothing stands in the list as long as one
 * that does (`effects/hoof-puff.md`).
 */
export function hoofEffect(hoof: HoofPuff, at: Effect['at'], berth: Berth): Effect {
  layPaced(berth.particles, at, HOOF_PUFF_STEP)
  return entry(berth, at, { waits: false, fresh: true, hoof })
}

/** Any other PUFF a pig lets go, ids 0x10, 0x11, 0x12, 0x24 and 0x26. */
export const puffEffect = (puff: HurtPuff, at: Effect['at'], berth: Berth): Effect =>
  entry(berth, at, { waits: false, fresh: true, puff })

/** The DARK PUFF where a rider lets go of the jetpack or a decoy goes, id 6
 * (lib/game/darkPuff.ts). */
export function darkEffect(at: Effect['at'], berth: Berth): Effect {
  throwDarkPuff(at, berth.particles)
  return entry(berth, at, { waits: false, fresh: true })
}

/** What a projectile's SKIP off water leaves, id 0x0D (lib/game/skipSpray.ts). Its contact is
 * answered ahead of the walk (0x4A8955), so it is stepped in the step that made it, whose
 * frames have been owed already: it is made with a frame of its own. */
export function sprayEffect(at: Effect['at'], berth: Berth, random: Random): Effect {
  throwSkipSpray(at, berth.particles, random)
  return entry(berth, at, { waits: false, carry: 1 })
}

/** A LIT DRUM's flash or spark, ids 0x13 and 0x0A, laid already (lib/game/litDrum.ts). */
export const litEffect = (at: Effect['at'], berth: Berth): Effect =>
  entry(berth, at, { waits: false, fresh: true })

/**
 * The TARGET MARKER, id 5. It shows nothing itself: its own particles are of type 1,
 * which the draw skips, and go out on its hundredth update (`effects/marker.md`).
 */
export function markerEffect(at: Effect['at'], berth: Berth): Effect {
  beginMarker(at, berth.particles)
  return entry(berth, at, { waits: false, fresh: true })
}

/** …and one of the five 4s its Init builds behind it (0x488539..0x48856A). */
export const markerRingEffect = (at: Effect['at'], berth: Berth, random: Random): Effect =>
  entry(berth, at, { waits: false, fresh: true, marker: beginRing(at, random, berth.particles) })

/** A floating NUMBER, id 0x35, which the pool keeps (0x488E6D). It is shown by a contact
 * or in the update of the pig that struck, so it is stepped in the step that made it. */
export const numberEffect = (number: DamageNumber, at: Effect['at'], berth: Berth): Effect =>
  entry(berth, at, { waits: false, fresh: true, kept: true, number })

/** A CHIMNEY's smoke, id 0x3B, which the pool keeps (0x489168), in a wind of heading `wind`.
 * It is made in the prop's own update, the walk's way to the end of the list, so it is
 * stepped in the step that made it (0x4A896B). */
export const chimneyEffect = (at: Effect['at'], wind: number, berth: Berth): Effect =>
  entry(berth, at, { waits: false, fresh: true, kept: true, chimney: beginChimneySmoke(at, wind, berth.particles) })

/**
 * A shot's MUZZLE effect, ids 7, 8, 9 and 0x0C, lying `along`. The fire routine runs in the
 * update of the pig that fires, so it is stepped in the step that made it (0x4A896B). A
 * burst's round leaves when this step's frame has been owed already (lib/game/engine.ts,
 * `shots.update`), so it is made with a frame of its own, which `owe` writes over for a
 * press's.
 */
export const muzzleEffect = (id: MuzzleId, at: Effect['at'], along: MuzzleFlash['along'], berth: Berth): Effect =>
  entry(berth, at, { waits: false, fresh: true, carry: 1, muzzle: beginMuzzle(id, at, along, berth.particles) })

/** Make an effect INERT, `[+0xA0]` = 2: nothing of it is drawn any more, and its next
 * update, which does nothing, is its last (0x489C64, 0x48A5BB). Effect 0x03 lays its one
 * undrawn particle in it first, whoever it is, and leaves it so (0x48831D..0x48838B): its
 * particles are up and counted, and that is what the next one in its slot starts with. */
export function makeInert(effect: Effect): void {
  layEmber(effect.particles, effect.at)
  effect.streamers = []
  effect.inert = true
}

/** Take its arrays from it, for want of memory (0x4873C0): nothing of it is drawn any more,
 * its ring included (0x489C4B..0x489C54), and it goes after its next update, which does
 * nothing (0x48A5AA). */
export function strip(effect: Effect): void {
  effect.stripped = true
  effect.particles.slots.length = 0
  effect.rings = []
  effect.clouds = []
  if (effect.hoof !== null) effect.hoof.cloud = null
  if (effect.hung !== null && 'fuse' in effect.hung.art) effect.hung.art.fuse.blobs = []
}

/** The records it has filled, a cloud's, a hoof's or a fuse's. */
export function recordsOf({ clouds, hoof, hung }: Effect): readonly Blob[] | null {
  if (clouds.length > 0) return clouds[0].blobs
  if (hoof !== null && hoof.cloud !== null) return hoof.cloud.blobs
  return hung !== null && 'fuse' in hung.art ? hung.art.fuse.blobs : null
}

/** What HANGS on a projectile, where it is first put (lib/game/projectileEffects.ts). */
export const hangingEffect = (hung: HungEffect, at: Effect['at'], berth: Berth): Effect =>
  entry(berth, at, { waits: false, kept: hungKept(hung.art), hung })

/** Whether its last update has ended it. */
export const ended = ({ finished, stripped, hung }: Effect): boolean =>
  finished || stripped || (hung !== null && hung.finished)

/** Whether its next step is its last, by the ages alone. The floor (0x48A75A) is not
 * looked for: what falls to it goes sooner than something else of the same effect, a
 * jet's head than its trail, a heal's motes than their ring. */
const ending = (effect: Effect): boolean =>
  effect.smoke.every((one) => one.age + one.kind.ageStep >= MOTE_DEAD) &&
  effect.clouds.every((one) => one.age + one.step >= CLOUD_DEAD) &&
  effect.jets.every(
    (one) => one.lead.age >= TRAIL_UNTIL && streamerMotes(one).every((mote) => mote.age + mote.kind.ageStep >= MOTE_DEAD)
  )

/** The stages of a row, whatever they build. */
const stagesOf = ({ clouds = [], jets = [], rings, bursts = [] }: HitEffect): { at: number }[] => [
  ...clouds,
  ...jets,
  ...rings,
  ...bursts
]

/** Whether anything of it is on screen. */
const seen = (effect: Effect): boolean =>
  effect.rings.length > 0 || effect.clouds.length > 0 || liveMotes(effect.particles.slots).length > 0

/**
 * Whether the battle's waits count it: stages still to go off, and what is on screen.
 * Not one that only stands in the list, and not the last frame of a cloud, a
 * burst or a jet that was first stepped a frame late, nor what a pig lets go, which a
 * smoking one does for seconds, nor a shot's muzzle effect, nor what hangs on a
 * projectile, which is waited on itself, nor the puff of a let-go, nor a lit drum's, nor a target marker, nor a number,
 * which has a wait of its own (lib/game/damage.ts), nor a chimney's smoke, which has no
 * end, nor what a round leaves where it ends. The remake's own: what the exe waits on
 * instead is #1189.
 */
export function waitedOn(effect: Effect): boolean {
  const { row, frame } = effect
  if (!effect.waits || effect.inert || ended(effect)) return false
  if (row !== null && stagesOf(row).some(({ at }) => at > frame)) return true
  return seen(effect) && !(effect.late && effect.rings.length === 0 && ending(effect))
}

/** What a ring stage lets go. */
const ringOf = (stage: RingStage, at: Effect['at']): Ring => ({
  x: at.x,
  y: at.y + stage.lift,
  z: at.z,
  radius: stage.radius,
  growth: stage.growth,
  drift: stage.drift,
  width: stage.width,
  spread: stage.spread,
  age: 0,
  step: stage.step,
  colour: stage.colour
})

/** A cloud stage's child, id 0x19. With no place for its records it is finished as it is
 * made, and nothing is rolled (0x48C0A5..0x48C0B4). */
function cloudEffect(stage: CloudStage, at: Effect['at'], berth: Berth, random: Random): Effect {
  const { particles, records } = berth
  if (particles.room === 0) return entry(berth, at, {})
  if (!records(stage.count)) {
    layEmber(particles, at)
    return entry(berth, at, { finished: true })
  }
  layPaced(particles, at, CLOUD_STEP)
  return entry(berth, at, { clouds: [spawnCloud(stage, at, random)] })
}

/** …a ring stage's, id 0x18, whose particle has the ring's own age step, and at least 1. */
function ringEffect(stage: RingStage, at: Effect['at'], berth: Berth): Effect {
  if (berth.particles.room === 0) return entry(berth, at, {})
  layPaced(berth.particles, at, Math.max(1, stage.step))
  return entry(berth, at, { rings: [ringOf(stage, at)] })
}

/** …and a burst stage's, id 0x1A: its puffs, three draws of the stream each. Its Init's one
 * undrawn particle is put out for them, and what each puff is is written into the slot of
 * its number, whether that is the one it got or not (0x48C1D3..0x48C3E0). */
function burstEffect(
  stage: BurstStage,
  at: Effect['at'],
  berth: Berth,
  random: Random
): Effect {
  const { particles } = berth
  if (particles.room === 0) return entry(berth, at, {})
  layEmber(particles, at)
  retire(particles, 0)
  const kind = burstKind(stage)
  for (let n = 0; n < stage.count; n++) {
    // Fanned round the horizontal, each one a random nudge off its share
    // — the exe steps a whole 0x648 per particle and divides by the
    // count, so the fan goes round however many there are, its last space a
    // whisker wider than the others: a whole turn is 1638.4.
    const turn = (n * BURST_SPREAD) / stage.count + random() * BURST_WOBBLE
    const angle = turn * 2 * Math.PI
    const speed = {
      x: Math.cos(angle) * stage.out * 3,
      // Upward, so negative here, and anywhere from nothing to three
      // times the row's own figure: `rand()%100 * p * 3 / 100`.
      y: -((Math.floor(random() * 100) * stage.up * 3) / 100),
      z: Math.sin(angle) * stage.out * 3
    }
    layMote(particles, () => particleAt(kind, at, speed))
    if (n < particles.slots.length) particles.slots[n].kind = kind
    // The third draw, `rand() % 10 - 5` onto the particle's `[+0x1F]` (0x48C3BD,
    // 0x48CAFE): nothing drawn reads it, and the stream moves on by it.
    random()
  }
  return entry(berth, at, {})
}

/**
 * How an effect has another MADE: the list finds the new one its slot, which can cost an
 * older effect its life, and a place for so many particles, and only then is it built, with
 * the rolls that takes. Null when every slot is kept: nothing is built and nothing rolled
 * (lib/game/effectList.ts).
 */
export type Raise = (room: ParticleArray['room'], build: (berth: Berth) => Effect) => Effect | null

/**
 * What the stages of this frame build, in the order the exe's tail runs them
 * (0x48BC72..0x48BF1B): the clouds A and B, the smoke jets D and E, the rings F, G
 * and H, then the bursts I, J, K and L. Where a row has two of a kind on one frame,
 * its list has them in their letters' order.
 *
 * A child can be given its own parent's slot: a full pool destroys the effect made
 * longest ago, and that can be the one whose stage this is. The stage is gone through
 * to its end, a fan's other jets included, but none after it goes off: the tail reads
 * the counter of whoever is in the slot, and the child's is 0
 * (`effects/self-destroy.md` § The rest of the parent's update runs on the child).
 * That child is what comes back, or null. It is built from the row ahead of the table,
 * all but its stage's gate, a burst's or a fan's count and a ring's lift, which are read
 * before it is made (lib/game/rowMinusOne.ts).
 *
 * A child with no place for its particles is made and left at that, and a fan with a jet
 * like that, or with no slot for one, stops there (0x48C46D, 0x48C4C2).
 */
function launch(effect: Effect, row: HitEffect, random: Random, raise: Raise): Effect | null {
  const { at, frame, slot } = effect
  let heir: Effect | null = null
  const make: Raise = (room, build) => {
    const child = raise(room, build)
    if (child !== null && !effect.waits) child.waits = false
    if (child !== null && child.slot === slot) heir = child
    return child
  }
  for (const [i, stage] of (row.clouds ?? []).entries()) {
    // The gate is the count itself: `param(base+0)` of zero and 0x48bff0
    // builds nothing at all (0x48c017).
    if (stage.at !== frame || stage.count === 0) continue
    make(1, (berth) => {
      const own = berth.slot === slot ? { ...stage, ...CLOUDS[stageLetters(row.kind).clouds[i]] } : stage
      return cloudEffect(own, at, berth, random)
    })
    if (heir !== null) return heir
  }
  for (const stage of row.jets ?? []) {
    if (stage.at !== frame) continue
    for (let n = 0; n < stage.count; n++) {
      const jet = make(STREAMER_SLOTS, (berth) => {
        const own = heir !== null || berth.slot === slot ? { ...stage, ...JET } : stage
        return entry(berth, at, { jets: [spawnJet(own, n, at, random, berth.particles)] })
      })
      if (jet === null || jet.particles.room === 0) break
    }
    if (heir !== null) return heir
  }
  for (const [i, stage] of row.rings.entries()) {
    // The gate: a stage whose age step is zero would never die, and the exe
    // refuses to build it at all.
    if (stage.at !== frame || stage.step === 0) continue
    make(1, (berth) => {
      const own = berth.slot === slot ? { ...stage, ...RINGS[stageLetters(row.kind).rings[i]] } : stage
      return ringEffect(own, at, berth)
    })
    if (heir !== null) return heir
  }
  for (const [i, stage] of (row.bursts ?? []).entries()) {
    if (stage.at !== frame) continue
    make(stage.count, (berth) => {
      const own = berth.slot === slot ? { ...stage, ...BURSTS[stageLetters(row.kind).bursts[i]] } : stage
      return burstEffect(own, at, berth, random)
    })
    if (heir !== null) return heir
  }
  return null
}

/** Finish an effect whose last particle the pass has just put out (0x48A796). */
function pass(effect: Effect, step: () => void): void {
  const up = effect.particles.live
  step()
  if (up > 0 && effect.particles.live === 0) effect.finished = true
}

/** Its arm and the particle pass, in the module of what it carries, or the pass alone. */
function stepCarried(effect: Effect, random: Random): void {
  const { gas, puff, marker, hung, number, chimney, muzzle, frame, at } = effect
  const [streamer = null] = [...effect.jets, ...effect.streamers]
  if (streamer !== null) advanceStreamer(streamer, random)
  else if (gas !== null) advanceGasPuffs(gas, frame, at, random)
  else if (puff !== null) advanceHurtPuff(puff, frame, at, random)
  else if (marker !== null) advanceRing(marker, at, random)
  else if (hung !== null) advanceHung(hung, random)
  else if (number !== null) advanceNumber(number, frame, random)
  else if (chimney !== null) advanceChimneySmoke(chimney, at, random)
  else if (muzzle !== null) advanceMuzzle(muzzle, frame, at, random)
  else stepSlots(effect.particles, random)
}

/**
 * One update of one entry, a whole frame, whose stages build their children through
 * `raise`. What comes back is the effect in its slot at the end of it: itself, or a child
 * of its own that was given its slot (`launch`). The rest of the update, the particle
 * pass, is then that child's (0x48A694).
 */
export function advanceEffect(effect: Effect, random: Random, raise: Raise): Effect {
  const { row, hoof, particles } = effect
  // The gates, ahead of the counter: with no array, nothing up or its inert mark it does
  // no more (0x48A5A5..0x48A5C4).
  if (effect.stripped || effect.inert || particles.live === 0) {
    effect.finished = true
    return effect
  }
  effect.frame++
  for (const one of effect.clouds) advanceCloud(one)
  effect.clouds = effect.clouds.filter((one) => !cloudSpent(one))
  if (hoof !== null && hoof.cloud !== null) {
    advanceCloud(hoof.cloud)
    if (cloudSpent(hoof.cloud)) hoof.cloud = null
  }
  // 0x48a840, in its own order: the age first, then the width, then the
  // radius, and the growth last off its own second difference.
  for (const one of effect.rings) {
    one.age += one.step
    one.width += one.spread
    one.radius = wrapped(one.radius + one.growth)
    one.growth += one.drift
  }
  effect.rings = effect.rings.filter((one) => one.age < RING_DEAD)
  if (row !== null) {
    const heir = launch(effect, row, random, raise)
    if (heir !== null) {
      pass(heir, () => stepSlots(heir.particles, random))
      return heir
    }
    if (row.kind >= 0 && effect.frame === ROW_LIFE) pace(particles, ROW_LIFE)
  }
  pass(effect, () => stepCarried(effect, random))
  return effect
}

/**
 * How far out its band begins and ends, along every angle alike. Both are signed, and
 * neither is held at 0 (0x48A0DE, 0x48A250..0x48A2F9; `effects/ring.md`): one below it lies on
 * the other side of the point. So a band wider than its radius reaches past the middle, and
 * with a radius below 0, the sword's second, it lies wholly on the far side, its width
 * outside the radius.
 */
export const ringBand = ({ radius, width }: Pick<Ring, 'radius' | 'width'>): { outer: number; inner: number } => ({
  outer: radius,
  inner: radius - width
})

/**
 * What a ring is painted, 0..1 per channel.
 *
 * Each figure is `c * 400 / (age + 1)`, whole (0x48A134..0x48A179), falling off as 1/age
 * into the row's own colour. Nothing holds one at 255: the exe's library packs the three
 * with no mask and no clamp (_d3d.dll 0x10003E9D..0x10003EB6), so a channel is drawn as
 * its figure's low byte, and what the figure below it has over a byte is ORed into it.
 * Red's own goes into the alpha, which the blend does not use. So a young ring's colour
 * jumps from frame to frame, dark ones among bright ones (`effects/ring.md` § Over 255 a
 * channel wraps; docs/facts/exe-fixes.md).
 */
export function ringColour({ colour, age }: Pick<Ring, 'colour' | 'age'>): [number, number, number] {
  const [red, green, blue] = colour.map((c) => Math.trunc((c * RING_GAIN) / (age + 1)))
  const packed = (((red << 8) | green) << 8) | blue
  const channel = (from: number): number => ((packed >> from) & 0xff) / 255
  return [channel(16), channel(8), channel(0)]
}
