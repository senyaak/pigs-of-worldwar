// WHICH FACE a pig pulls when its face rolls: the picker 0x472A20.
//
// A pig's face is two textures, the eyes and the mouth, and the exe chooses
// them together, one eye and one mouth, every time the face rolls
// (`anim/faces.md` in the disasm repo; when it rolls is ./roll.ts). The clip
// the pig is wearing decides first: a clip with an arm of its own wears that
// arm's face whatever else is true. Every other clip falls to the DEFAULT arm,
// and that one reads the pig's health and its poison bit: poisoned, or on ten
// points or fewer, half the rolls come out pained eyes over a frown. **There is
// no green face.** Nothing in the exe colours a poisoned pig.
//
// `n` here is what the exe hands its two setters (0x441240 the eyes, 0x4412D0
// the mouth), 0..4. Which FILE that draws, and the Commando's and Lard's
// rewrites of it, are ./art.ts.
//
// Pure: the rolls come from the `Random` handed in (lib/game/random.ts), never
// `Math.random`. A face changes nothing in the battle, so the renderer rolls it
// off a stream of its own and the battle's seeded one is not touched.

import type { Pig } from '../game'
import type { Random } from '../random'
import type { PigShot } from '../snapshot'

/** The eyes setter's `n` (0x441240), and what each file looks like
 * (`anim/faces.md`, `faces.py art`). */
export enum Eyes {
  Relaxed = 0,
  Shut = 1,
  /** Brows sloping away, lids low. */
  Pained = 2,
  Wide = 3,
  Angry = 4
}

/** The mouth setter's `n` (0x4412D0). */
export enum Mouth {
  Grin = 0,
  Flat = 1,
  Frown = 2,
  /** Open, an O. */
  Open = 3,
  Gritted = 4
}

export interface Face {
  eyes: Eyes
  mouth: Mouth
}

/** What the picker reads off a pig. */
export interface FaceCue {
  /** The clip it is wearing, the exe's `[pig+0x36C]`. */
  clip: PigShot['clip']
  /** Points; the exe's `[pig+0x4C]` is the same in 128ths (lib/game/health.ts). */
  health: Pig['health']
  /** Bit 8 of the status word `[pig+0x3A4]` (lib/game/poison.ts). */
  poisoned: boolean
  /** The madness timer `[pig+0x3AE]` above nil (lib/game/madness.ts). */
  mad: boolean
  /** Its own resting eyes, `[pig+0x1EA]` (./resting.ts). */
  resting: Eyes
}

/** The exe's `rand() % n` (0x4AE3E0), off a `Random` in [0, 1). */
export const below = (random: Random, n: number): number => Math.floor(random() * n)

/** …and its `rand() & 1`, as the test the arms make of it. */
const heads = (random: Random): boolean => below(random, 2) === 1

/**
 * The arm a clip has of its own, or null for the default. The byte map at
 * 0x472CB0 sends clips 5..82 to the table at 0x472C6C; everything outside that
 * range, and every clip the map sends to entry 16, takes the default
 * (0x472A65, 0x472BD3). Each arm's rolls are drawn in the exe's order.
 */
function clipArm(clip: number, random: Random): Face | null {
  // 5, 6 swimming and 82 the parachute: wide eyes, a flat mouth (0x472BC4).
  if (clip === 5 || clip === 6 || clip === 82) return { eyes: Eyes.Wide, mouth: Mouth.Flat }
  // 8..10 the jump: gritted teeth, angry eyes at its start and end and wide
  // ones in clip 9, the middle (0x472ABC).
  if (clip >= 8 && clip <= 10) return { eyes: clip === 9 ? Eyes.Wide : Eyes.Angry, mouth: Mouth.Gritted }
  // 11 Scramble (0x472A93).
  if (clip === 11) return { eyes: Eyes.Shut, mouth: Mouth.Gritted }
  // 19..22 grenade, punch, sword, bayonet: angry, any mouth (0x472A7A).
  if (clip >= 19 && clip <= 22) return { eyes: Eyes.Angry, mouth: below(random, 5) as Mouth }
  // 33 Cowering: the mouth `1 + rand%3` first, the eyes `2 + rand%3` (0x472AFD).
  if (clip === 33) {
    const mouth = (1 + below(random, 3)) as Mouth
    return { eyes: (2 + below(random, 3)) as Eyes, mouth }
  }
  // 34..36 Brushoffs and 40 Getting to feet: angry, `2 + rand%3` (0x472B24).
  if ((clip >= 34 && clip <= 36) || clip === 40) {
    return { eyes: Eyes.Angry, mouth: (2 + below(random, 3)) as Mouth }
  }
  // 37 Sneeze: shut eyes, and a frown when the roll is odd, an open mouth
  // when it is even (0x472AA2).
  if (clip === 37) return { eyes: Eyes.Shut, mouth: heads(random) ? Mouth.Frown : Mouth.Open }
  // 38, 39 flying, bouncing: the mouth `2 + rand%3`, then the eyes `rand%4`
  // (0x472AD3).
  if (clip === 38 || clip === 39) {
    const mouth = (2 + below(random, 3)) as Mouth
    return { eyes: below(random, 4) as Eyes, mouth }
  }
  // 41..53: a grin under relaxed or pained eyes, `(rand & 1) << 1` (0x472B40).
  if (clip >= 41 && clip <= 53) return { eyes: heads(random) ? Eyes.Pained : Eyes.Relaxed, mouth: Mouth.Grin }
  // 57..73, the death clips: the mouth `2 + rand%3`, the eyes `1 + rand%4`
  // (0x472B54).
  if (clip >= 57 && clip <= 73) {
    const mouth = (2 + below(random, 3)) as Mouth
    return { eyes: (1 + below(random, 4)) as Eyes, mouth }
  }
  // 74 (0x472B7F).
  if (clip === 74) return { eyes: Eyes.Shut, mouth: Mouth.Open }
  // 78: shut eyes, the mouth `1 + rand%4` (0x472B8E).
  if (clip === 78) return { eyes: Eyes.Shut, mouth: (1 + below(random, 4)) as Mouth }
  // 79 pick pocket (0x472BAC).
  if (clip === 79) return { eyes: Eyes.Angry, mouth: Mouth.Grin }
  // 81 (0x472BB8).
  if (clip === 81) return { eyes: Eyes.Shut, mouth: Mouth.Flat }
  return null
}

/**
 * The default arm, 0x472BD3: the clips a pig spends its time in — the run and
 * walk, the idles, Looking Gormless, aiming, the turn's opening. Health is
 * compared in the exe's 128ths, against 0xC80 (25) and 0x500 (10), and the
 * poison bit is tested beside each (0x472BE9, 0x472C0E). Nothing tests the
 * team: an enemy pig rolls the same.
 */
function defaultArm(cue: FaceCue, random: Random): Face {
  const health = cue.health * 128
  // Over 25 and clean: relaxed eyes and a grin, or its own eyes and an open
  // mouth (0x472BDE, 0x472BFA, 0x472C00).
  if (health > 0xc80 && !cue.poisoned) {
    return heads(random) ? { eyes: cue.resting, mouth: Mouth.Open } : { eyes: Eyes.Relaxed, mouth: Mouth.Grin }
  }
  // Both lower bands roll the mouth `rand%5` first, then the coin.
  // Over 10 and clean: wide eyes and an open mouth, or its own eyes and that
  // mouth (0x472C07, 0x472C2E).
  if (health > 0x500 && !cue.poisoned) {
    const mouth = below(random, 5) as Mouth
    return heads(random) ? { eyes: cue.resting, mouth } : { eyes: Eyes.Wide, mouth: Mouth.Open }
  }
  // Ten or under, or POISONED at any health: pained eyes over a frown, or its
  // own eyes and that mouth (0x472C37, 0x472C4F).
  const mouth = below(random, 5) as Mouth
  return heads(random) ? { eyes: cue.resting, mouth } : { eyes: Eyes.Pained, mouth: Mouth.Frown }
}

/**
 * Roll a face. The exe's first test is the madness timer `[pig+0x3AE]`
 * (0x472A23): above nil, whatever the clip, the eyes are `3 + rand&1` and then
 * the mouth `3 + rand&1` (0x472A3B, 0x472A4E) — wide or angry eyes, an open
 * mouth or gritted teeth, for the whole of the timer (`anim/faces.md`).
 */
export function pickFace(cue: FaceCue, random: Random): Face {
  if (cue.mad) {
    const eyes = heads(random) ? Eyes.Angry : Eyes.Wide
    return { eyes, mouth: heads(random) ? Mouth.Gritted : Mouth.Open }
  }
  const own = cue.clip === null ? null : clipArm(cue.clip, random)
  return own ?? defaultArm(cue, random)
}
