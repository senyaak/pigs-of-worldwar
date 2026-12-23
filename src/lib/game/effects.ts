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
import { CLOUD_DEAD, advanceCloud, cloudChannel, cloudSpent, spawnCloud } from './cloud'
import type { Cloud, CloudStage } from './cloud'
import { spawnJet } from './smokeJets'
import type { JetStage } from './smokeJets'
import { GasCloud } from './gasCloud'
import { GAS_PUFFS, advanceGasPuffs, beginGasPuffs, gasPuffsSpent } from './gasPuffs'
import type { GasPuffs } from './gasPuffs'
import { HOOF_PUFF_LIFE } from './hoofPuff'
import type { HoofPuff } from './hoofPuff'
import { advanceHung, hungKept, hungSpent } from './hungEffect'
import type { HungEffect } from './hungEffect'
import { advanceHurtPuff, hurtPuffSpent } from './hurtPuff'
import type { HurtPuff } from './hurtPuff'
import { advanceNumber, numberSpent } from './damage'
import type { DamageNumber } from './damage'
import { throwDarkPuff } from './darkPuff'
import type { Slot } from './effectPool'
import { MOTE_DEAD, MOTE_FLOOR, advanceMotes, particleJitter } from './motes'
import type { Mote, MoteKind } from './motes'
import { STREAMERS_ID, TRAIL_UNTIL, advanceStreamer, stepStreamer, streamerMotes, streamerSpent } from './streamers'
import type { Streamer } from './streamers'
import { advanceRing, ringSpent } from './targetMarker'
import type { MarkerRing } from './targetMarker'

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
  /**
   * How far the ring sits off the strike, in the engine's Y. Zero on every melee
   * kind, and only the water splash uses it.
   *
   * **Its SIGN is wrong here and is deliberately left alone**: the splash is a
   * thread of its own that play has parked (docs/history/status.md), and correcting the sign
   * moves the splash. See that thread for the argument — in short, +y is up in the
   * engine, so −500 is BELOW the water and this draws it above.
   */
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
}

/** What one weapon's hit looks like. */
export interface HitEffect {
  /** The effect id the exe spawns (0x476187's own jump table). */
  id: number
  /** The parameter row that id resolves to, through `0x48ccc0`. */
  kind: number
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
    bursts: [{ at: 1, count: 15, colour: [11, 7, 15], out: 0, up: 0, jitter: 50, gravity: 0, step: 6 }]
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
 * | B | 1 | 0x48bff0 | seventy sprites, dark RED |
 * | A | 2 | 0x48bff0 | seventy more, near black |
 * | I | 2 | 0x48c160 | four grey particles, no gravity |
 * | J | 3 | 0x48c160 | four more, thrown higher and living longer |
 * | K | 3 | 0x48c860 | six grey — the only one that was here |
 *
 * So an explosion is a hundred and forty sprites, not six, and the two colours
 * (16,0,0) and (4,3,0) come out of the draw as roughly (100,0,0) and (25,19,0)
 * — the channel gain is `c * 400 >> 6`, nothing divides by the age, and a
 * cloud does not flash the way a ring does. Dark red over near-black over grey
 * smoke is what a Hogs of War blast is made of.
 */
export const ROW_ZERO: HitEffect = {
  id: 0x3e,
  kind: 0,
  rings: [],
  clouds: [
    { at: 1, count: 70, colour: [16, 0, 0], up: 4, out: 3, gravity: 20, size: 4 },
    { at: 2, count: 70, colour: [4, 3, 0], up: 5, out: 4, gravity: 20, size: 4 }
  ],
  bursts: [
    { at: 2, count: 4, colour: [16, 16, 16], out: 10, up: 0, jitter: 25, gravity: 0, step: 10 },
    { at: 3, count: 4, colour: [16, 16, 16], out: 10, up: 20, jitter: 25, gravity: 0, step: 6 },
    { at: 3, count: 6, colour: [16, 16, 16], out: 10, up: 10, jitter: 0, gravity: 0, step: 3 }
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
 * Four live stages, and **no red fireball**: one near-black cloud on frame 1, the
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
    { at: 3, count: 4, colour: [16, 16, 16], out: 10, up: 10, jitter: 45, gravity: 0, step: 3 },
    { at: 1, count: 10, colour: [16, 16, 16], out: 10, up: 10, jitter: 35, gravity: 0, step: 3 }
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
    { at: 3, count: 6, colour: [16, 16, 16], out: 20, up: 20, jitter: 45, gravity: 18, step: 11 },
    { at: 9, count: 6, colour: [5, 5, 5], out: 10, up: 30, jitter: 35, gravity: 4, step: 2 }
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
    { at: 1, count: 6, colour: [16, 16, 16], out: 0, up: 0, jitter: 25, gravity: 0, step: 5 },
    { at: 1, count: 4, colour: [12, 9, 0], out: 0, up: 0, jitter: 30, gravity: 0, step: 7 },
    { at: 1, count: 3, colour: [16, 16, 16], out: 0, up: 0, jitter: 15, gravity: 0, step: 10 }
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
 * | fireball | TWO clouds, dark red then near-black | **one**, dim (5,2,0), rising less and falling harder |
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
 * −100. The splash's own lift is knowingly left with the other sign because that
 * is a parked thread (`RingStage.lift`); this one is flipped on the way in, the
 * way `cloud.ts` flips, and says so here.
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
    { at: 1, count: 10, colour: [16, 16, 16], out: 0, up: 60, jitter: 30, gravity: 18, step: 6 },
    { at: 1, count: 8, colour: [16, 16, 16], out: 0, up: 60, jitter: 30, gravity: 18, step: 6 }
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
    { at: 1, count: 5, colour: [16, 16, 16], out: 0, up: 90, jitter: 45, gravity: 32, step: 13 },
    { at: 4, count: 4, colour: [16, 16, 16], out: 0, up: 90, jitter: 45, gravity: 32, step: 12 },
    { at: 3, count: 2, colour: [13, 13, 6], out: 0, up: 90, jitter: 45, gravity: 32, step: 12 }
  ]
}

/**
 * **A DART's finish is parameter row 17**, effect id **0x3F**: the destructor
 * arm both darts share, 0x434D73, spawns it where the dart is
 * (`weapons/medic.md`), and id 0x3F's Init arm 0x489067 pushes row 17
 * (`effects/rows.md`, § Row 17). Stage F alone, on the effect's first frame:
 * one flat pale-green ring, radius 0 growing 25 a frame, its band 7 thicker a
 * frame, age step 16. The row's clouds, its G and H rings and its bursts are
 * authored with their enable bytes at 0.
 */
export const DART_EFFECT: HitEffect = {
  id: 0x3f,
  kind: 17,
  rings: [ring(1, 0, 25, 0, 0, 7, 16, [16, 22, 15])]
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
 * Row 2 is three RINGS at a lift of **−500**, which in a Y-down space is 500
 * ABOVE the water, in a near-white (15,15,15) — plus a sixty-sprite white cloud
 * and a ten-particle burst. Nothing about it is invented.
 */
export const SPLASH_EFFECT: HitEffect = {
  id: 0x0e,
  kind: 2,
  rings: [
    { at: 2, radius: 0, growth: 100, drift: 5, width: 20, spread: 0, step: 9, colour: [14, 14, 15], lift: -500 },
    { at: 3, radius: 0, growth: 50, drift: 5, width: 20, spread: 0, step: 6, colour: [14, 14, 15], lift: -500 },
    { at: 5, radius: 20, growth: 100, drift: 10, width: 20, spread: 0, step: 6, colour: [14, 14, 15], lift: -500 }
  ],
  clouds: [{ at: 3, count: 60, colour: [15, 15, 15], up: 3, out: 1, gravity: 30, size: 4 }],
  bursts: [
    { at: 3, count: 10, colour: [8, 8, 8], out: 20, up: 90, jitter: 25, gravity: 26, step: 3 }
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
    { at: 1, count: 10, colour: [4, 1, 16], out: 10, up: 10, jitter: 15, gravity: 2, step: 1 },
    { at: 1, count: 10, colour: [4, 1, 9], out: 10, up: 20, jitter: 10, gravity: 2, step: 1 }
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
    { at: 2, count: 6, colour: [16, 16, 16], out: 10, up: 10, jitter: 25, gravity: 0, step: 7 },
    { at: 3, count: 6, colour: [20, 16, 16], out: 10, up: 10, jitter: 0, gravity: 0, step: 3 }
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
    { at: 1, count: 7, colour: [16, 16, 16], out: 20, up: 20, jitter: 20, gravity: 0, step: 4 },
    { at: 1, count: 7, colour: [16, 16, 16], out: 20, up: 0, jitter: 20, gravity: 4, step: 4 },
    { at: 5, count: 5, colour: [16, 16, 16], out: 20, up: 20, jitter: 20, gravity: 0, step: 4 },
    { at: 5, count: 5, colour: [16, 16, 16], out: 20, up: 20, jitter: 20, gravity: 4, step: 4 }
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

/** How many segments a ring is drawn in — `[ring+0x84]`, set by effect 0x18's
 * own constructor arm (0x488dff). */
export const RING_SEGMENTS = 32

/**
 * How far round a ring actually goes.
 *
 * The exe steps the angle by `0x648 / segments`, integer — 1608/32 = 50 — and
 * both of its trig calls close at 1638.4. So 32 steps of 50 is 97.6% of a
 * circle and the band is a whisker short of joining. Kept, because it is what
 * the numbers say and because a seam that narrow costs nothing.
 */
export const RING_SWEEP = ((RING_SEGMENTS * Math.floor(0x648 / RING_SEGMENTS)) / 1638.4) * 2 * Math.PI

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

/**
 * One of a burst's particles. The 40-byte record is decoded off the engine's
 * own per-frame loop (0x48a6ab): a position, a velocity added to it every
 * frame, an age 0..100 that steps and dies at 100, and the byte at `+0x1d`
 * taken off the y velocity — which is GRAVITY, the engine's world having +y
 * up (the argument is in `cloud.ts`). Game space here, so the sign is flipped
 * once on the way in.
 */
export interface Particle {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  age: number
  step: number
  gravity: number
  /** The stage's jitter, `[+0x1c]`: how far each axis is nudged a frame. */
  jitter: number
  /** Its stage's colour, five bits a channel: the row's own for K and L, and the
   * hard-coded 0x4210 grey for I and J (`effects/burst.md`; `BurstStage`). */
  colour: [number, number, number]
}

/** How many updates a parameter row's own effect stands in the list, whatever its
 * children do: its one particle is never drawn, steps its age by 1, and is put out
 * when the counter reads 100 (0x48BF05..0x48BF17), and the effect with it. */
const ROW_LIFE = 100

/** …and one with no row, effect 0x03: its first update ends it (0x48A5BB,
 * `effects/streamers.md`). */
const NO_ROW_LIFE = 1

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
  /** The update a parent ends on; null for an entry that ends with what it carries. */
  life: number | null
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
  pending: RingStage[]
  waiting: BurstStage[]
  brewing: CloudStage[]
  fanning: JetStage[]
  rings: Ring[]
  smoke: Particle[]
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
  /** Effect 6's dark particles (lib/game/darkPuff.ts). */
  dark: Mote[]
  /** A drum's flash as it catches, or a spark it throws (lib/game/litDrum.ts). */
  lit: Mote[]
  /** One of a target marker's five rings (lib/game/targetMarker.ts); null on every other
   * effect. */
  marker: MarkerRing | null
  /** What hangs on a projectile: a charge's fuse, a droplet's flame, the jetpack's
   * exhaust, a trail (lib/game/hungEffect.ts); null on every other effect. */
  hung: HungEffect | null
  /** A floating number (lib/game/damage.ts); null on every other effect. */
  number: DamageNumber | null
  /** Where it was made, and a child where its parent stands. */
  at: { x: number; y: number; z: number }
}

/** An entry that carries `carried` and nothing else. */
const entry = (at: Effect['at'], carried: Partial<Effect>): Effect => ({
  frame: 0,
  carry: 0,
  life: null,
  late: false,
  fresh: false,
  kept: false,
  slot: null,
  pending: [],
  waiting: [],
  brewing: [],
  fanning: [],
  rings: [],
  smoke: [],
  clouds: [],
  jets: [],
  streamers: [],
  gas: null,
  hoof: null,
  puff: null,
  dark: [],
  lit: [],
  marker: null,
  hung: null,
  number: null,
  at: { ...at },
  ...carried
})

/** Spawn one at a point in game space. */
export function beginEffect(effect: HitEffect, at: Effect['at']): Effect {
  if (effect.gas !== undefined) return entry(at, { gas: beginGasPuffs(effect.gas, at) })
  return entry(at, {
    life: effect.kind < 0 ? NO_ROW_LIFE : ROW_LIFE,
    pending: [...effect.rings],
    waiting: [...(effect.bursts ?? [])],
    brewing: [...(effect.clouds ?? [])],
    fanning: [...(effect.jets ?? [])]
  })
}

/**
 * One STREAMER, id 0x02, an entry of its own: what effect 0x03 makes each of its
 * children with (0x488361), and what a broken building's dead arm and a wrecked
 * hull's (a downed ambient airship's included) each make right after their blast, the
 * very same call at 0x440039 and 0x49ACFD (`effects/streamers.md` § A broken building
 * and a wrecked hull).
 */
export const streamerEffect = (one: Streamer, at: Effect['at']): Effect => entry(at, { streamers: [one] })

/**
 * A HOOF's puff, ids 0x27..0x2D. It ends by its one undrawn particle, whose age steps
 * 0x14 (0x4890BE), so an id that shows nothing stands in the list as long as one
 * that does (`effects/hoof-puff.md`).
 */
export const hoofEffect = (hoof: HoofPuff, at: Effect['at']): Effect =>
  entry(at, { life: HOOF_PUFF_LIFE, fresh: true, hoof })

/** Any other PUFF a pig lets go, ids 0x10, 0x11, 0x12, 0x24 and 0x26, which ends with
 * its last particle. */
export const puffEffect = (puff: HurtPuff, at: Effect['at']): Effect => entry(at, { fresh: true, puff })

/** The DARK PUFF where a rider lets go of the jetpack or a decoy goes, id 6, which ends
 * with its particles (lib/game/darkPuff.ts). */
export const darkEffect = (at: Effect['at']): Effect => entry(at, { fresh: true, dark: throwDarkPuff(at) })

/** A LIT DRUM's flash or spark, ids 0x13 and 0x0A, which ends with its particles
 * (lib/game/litDrum.ts). */
export const litEffect = (lit: Mote[], at: Effect['at']): Effect => entry(at, { fresh: true, lit })

/**
 * The TARGET MARKER, id 5. It shows nothing itself: its own particles are of type 1,
 * which the draw skips, and go out on its hundredth update as a row's does
 * (`effects/marker.md`).
 */
export const markerEffect = (at: Effect['at']): Effect => entry(at, { life: ROW_LIFE, fresh: true })

/** …and one of the five 4s its Init builds behind it (0x488539..0x48856A). */
export const markerRingEffect = (marker: MarkerRing, at: Effect['at']): Effect => entry(at, { fresh: true, marker })

/** A floating NUMBER, id 0x35, which the pool keeps (0x488E6D). It is shown by a contact
 * or in the update of the pig that struck, so it is stepped in the step that made it. */
export const numberEffect = (number: DamageNumber, at: Effect['at']): Effect =>
  entry(at, { fresh: true, kept: true, number })

/** Make an effect INERT, `[+0xA0]` = 2: nothing of it is drawn any more, and its next
 * update, which does nothing, is its last (0x489C64, 0x48A5BB). */
export function makeInert(effect: Effect): void {
  effect.streamers = []
  effect.life = effect.frame + 1
}

/** What HANGS on a projectile, where it is first put (lib/game/projectileEffects.ts). */
export const hangingEffect = (hung: HungEffect, at: Effect['at']): Effect => entry(at, { kept: hungKept(hung.art), hung })

/** Whether nothing it carries is left. */
const empty = (effect: Effect): boolean =>
  effect.rings.length === 0 &&
  effect.smoke.length === 0 &&
  effect.clouds.length === 0 &&
  effect.jets.length === 0 &&
  effect.streamers.length === 0 &&
  (effect.gas === null || gasPuffsSpent(effect.gas)) &&
  (effect.puff === null || hurtPuffSpent(effect.puff)) &&
  effect.dark.length === 0 &&
  effect.lit.length === 0 &&
  (effect.marker === null || ringSpent(effect.marker)) &&
  (effect.number === null || numberSpent(effect.number)) &&
  (effect.hung === null || hungSpent(effect.hung))

/** Whether its last update has ended it. */
export const ended = (effect: Effect): boolean => (effect.life === null ? empty(effect) : effect.frame >= effect.life)

/** Whether its next step is its last, by the ages alone. The floor (0x48A75A) is not
 * looked for: what falls to it goes sooner than something else of the same effect, a
 * jet's head than its trail, a heal's motes than their ring. */
const ending = (effect: Effect): boolean =>
  effect.smoke.every((one) => one.age + one.step >= RING_DEAD) &&
  effect.clouds.every((one) => one.age + one.step >= CLOUD_DEAD) &&
  effect.jets.every(
    (one) => one.lead.age >= TRAIL_UNTIL && streamerMotes(one).every((mote) => mote.age + mote.kind.ageStep >= MOTE_DEAD)
  )

/**
 * Whether the battle's waits count it: stages still to go off, and what is on screen.
 * Not the parent that only stands in the list, and not the last frame of a cloud, a
 * burst or a jet that was first stepped a frame late, nor what a pig lets go, which a
 * smoking one does for seconds, nor what hangs on a projectile, which is waited on
 * itself, nor the puff of a let-go, nor a lit drum's, nor a target marker, nor a number,
 * which has a wait of its own (lib/game/damage.ts). The remake's own: what the exe waits on
 * instead is #1189.
 */
export function waitedOn(effect: Effect): boolean {
  if (effect.hoof !== null || effect.puff !== null || effect.hung !== null) return false
  if (effect.dark.length > 0 || effect.lit.length > 0 || effect.marker !== null || effect.number !== null) return false
  if (effect.life === null) return !(effect.late && effect.rings.length === 0 && ending(effect))
  return (
    effect.pending.length > 0 || effect.waiting.length > 0 || effect.brewing.length > 0 || effect.fanning.length > 0
  )
}

/** Take out of `stages` those that go off on `frame`, in the row's own order. */
function due<Stage extends { at: number }>(stages: Stage[], frame: number): Stage[] {
  const now = stages.filter((stage) => stage.at === frame)
  for (const stage of now) stages.splice(stages.indexOf(stage), 1)
  return now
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

/** …and a burst stage: its puffs, three draws of the stream each. */
function puffsOf(stage: BurstStage, at: Effect['at'], random: Random): Particle[] {
  const puffs: Particle[] = []
  for (let n = 0; n < stage.count; n++) {
    // Fanned round the horizontal, each one a random nudge off its share
    // — the exe steps a whole 0x648 per particle and divides by the
    // count, so the fan closes on a circle however many there are.
    const turn = (n * BURST_SPREAD) / stage.count + random() * BURST_WOBBLE
    const angle = turn * 2 * Math.PI
    puffs.push({
      x: at.x,
      y: at.y,
      z: at.z,
      dx: Math.cos(angle) * stage.out * 3,
      // Upward, so negative here, and anywhere from nothing to three
      // times the row's own figure: `rand()%100 * p * 3 / 100`.
      dy: -((Math.floor(random() * 100) * stage.up * 3) / 100),
      dz: Math.sin(angle) * stage.out * 3,
      age: 0,
      step: stage.step,
      gravity: stage.gravity,
      jitter: stage.jitter,
      colour: stage.colour
    })
    // The third draw, `rand() % 10 - 5` onto the particle's `[+0x1F]` (0x48C3BD,
    // 0x48CAFE): nothing drawn reads it, and the stream moves on by it.
    random()
  }
  return puffs
}

/**
 * How an effect has another MADE: the list finds the new one its slot, which can cost an
 * older effect its life, and only then is it built, with the rolls that takes. Null when
 * every slot is kept: nothing is built and nothing rolled (lib/game/effectList.ts).
 */
export type Raise = (build: () => Effect) => Effect | null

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
 * That child is what comes back, or null.
 */
function launch(effect: Effect, random: Random, raise: Raise): Effect | null {
  const { at, frame, slot } = effect
  let heir: Effect | null = null
  const make = (build: () => Effect): void => {
    const child = raise(build)
    if (child !== null && child.slot === slot) heir = child
  }
  for (const stage of due(effect.brewing, frame)) {
    // The gate is the count itself: `param(base+0)` of zero and 0x48bff0
    // builds nothing at all (0x48c017).
    if (stage.count > 0) make(() => entry(at, { clouds: [spawnCloud(stage, at, random)] }))
    if (heir !== null) return heir
  }
  for (const stage of due(effect.fanning, frame)) {
    for (let n = 0; n < stage.count; n++) make(() => entry(at, { jets: [spawnJet(stage, n, at, random)] }))
    if (heir !== null) return heir
  }
  for (const stage of due(effect.pending, frame)) {
    // The gate: a stage whose age step is zero would never die, and the exe
    // refuses to build it at all.
    if (stage.step > 0) make(() => entry(at, { rings: [ringOf(stage, at)] }))
    if (heir !== null) return heir
  }
  for (const stage of due(effect.waiting, frame)) {
    make(() => entry(at, { smoke: puffsOf(stage, at, random) }))
    if (heir !== null) return heir
  }
  return null
}

/** The particle pass over a burst's puffs, in the engine's order: the jitter onto the
 * position first, each axis, and only when there is one — flag bit 0
 * (0x48a6d6..0x48a735); then gravity onto the y velocity, then the whole velocity added
 * on (0x48a73e..0x48a774), and between the y and the z of it the floor: under the exe's
 * y −5000 the age goes to 100 (0x48a75a, lib/game/motes.ts). */
function stepSmoke(effect: Effect, random: Random): void {
  for (const one of effect.smoke) {
    if (one.jitter > 0) {
      one.x += particleJitter(random, one.jitter)
      // The exe's y is up: its nudge, taken Y-down.
      one.y -= particleJitter(random, one.jitter)
      one.z += particleJitter(random, one.jitter)
    }
    one.dy += one.gravity
    one.x += one.dx
    one.y += one.dy
    if (one.y > MOTE_FLOOR) one.age = RING_DEAD
    one.z += one.dz
    one.age += one.step
  }
  effect.smoke = effect.smoke.filter((one) => one.age < RING_DEAD)
}

/**
 * One update of one entry, a whole frame, whose stages build their children through
 * `raise`. What comes back is the effect in its slot at the end of it: itself, or a child
 * of its own that was given its slot (`launch`). The rest of the update, the particle
 * pass, is then that child's (0x48A694).
 */
export function advanceEffect(effect: Effect, random: Random, raise: Raise): Effect {
  effect.frame++
  const heir = launch(effect, random, raise)
  if (heir !== null) {
    stepSmoke(heir, random)
    for (const one of heir.jets) stepStreamer(one, random)
    return heir
  }
  // 0x48a840, in its own order: the age first, then the width, then the
  // radius, and the growth last off its own second difference.
  for (const one of effect.rings) {
    one.age += one.step
    one.width += one.spread
    one.radius += one.growth
    one.growth += one.drift
  }
  effect.rings = effect.rings.filter((one) => one.age < RING_DEAD)
  stepSmoke(effect, random)
  for (const one of effect.clouds) advanceCloud(one)
  effect.clouds = effect.clouds.filter((one) => !cloudSpent(one))
  for (const one of effect.jets) advanceStreamer(one, random)
  effect.jets = effect.jets.filter((one) => !streamerSpent(one))
  for (const one of effect.streamers) advanceStreamer(one, random)
  effect.streamers = effect.streamers.filter((one) => !streamerSpent(one))
  if (effect.gas !== null) advanceGasPuffs(effect.gas, effect.frame, effect.at, random)
  if (effect.hoof !== null && effect.hoof.cloud !== null) advanceCloud(effect.hoof.cloud)
  if (effect.puff !== null) advanceHurtPuff(effect.puff, effect.frame, effect.at, random)
  effect.dark = advanceMotes(effect.dark, random)
  effect.lit = advanceMotes(effect.lit, random)
  if (effect.marker !== null) advanceRing(effect.marker, effect.at, random)
  if (effect.hung !== null) advanceHung(effect.hung, random)
  if (effect.number !== null) advanceNumber(effect.number, effect.frame, random)
  return effect
}

/**
 * What a ring is painted, 0..1 per channel.
 *
 * `c * 400 / (age + 1)`, and the vertex takes it as a byte — so a ring is
 * BLINDING on the frame it is born and falls off as 1/age, which is why a hit
 * reads as a white flash collapsing into the row's own dark blue-purple.
 */
export function ringColour(one: Ring): [number, number, number] {
  const fade = (c: number): number => Math.min(255, (c * RING_GAIN) / (one.age + 1)) / 255
  return [fade(one.colour[0]), fade(one.colour[1]), fade(one.colour[2])]
}

/**
 * What a burst's puff is painted, 0..1 per channel: its OWN stage's colour, each
 * five-bit channel through the flat law the fireball's sprites go through
 * (`cloudChannel`, `c * 400 >> 6`). The colour is the exe's: 0x48C860 takes a K or
 * L particle's out of the row, `param(base+6..8)`, and only 0x48C160 hard-codes
 * I's and J's 0x4210 (`effects/burst.md`; `effects/rows.md`, row 16's K (5,5,5),
 * row 15's (13,13,6)). The law is the remake's choice for a puff, and so is its
 * size (three/effects.ts, `drape`).
 */
export function puffColour(one: Particle): [number, number, number] {
  const channel = (c: number): number => cloudChannel(c) / 255
  return [channel(one.colour[0]), channel(one.colour[1]), channel(one.colour[2])]
}
