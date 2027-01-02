// What the battle sounds like: the pig's own noises, fired off the changes
// in its locomotion state rather than on a timer.
//
// A sound is not just a file. The exe plays one through `Sound::Play`
// (0x43A9D0, 222 call sites, `this` at `[0x51BBD4]`) and the first three
// arguments are **index, volume, pitch**, both of the last two on a scale
// where 100 is nominal — `anim/audio-events.md` has the read
// and the whole table. The argument order is pinned by the jump, which asks
// for `90 + (rand() & 15)` on the third: a spread straddling 100 is a pitch
// jitter and nothing else, and the second never exceeds 100 anywhere in the
// binary while the third reaches 163.
//
// So a moment is a CUE, and several of them are now decoded outright rather
// than picked by name. What is still a name pick says so at the field, and
// `pow.sfx` in the console is how those get settled (audio/console.ts).
//
// FOOTSTEPS are at the bottom of this file, and nothing about them is a pick:
// the clip says when a hoof lands (lib/game/footsteps.ts) and the ground says
// what it lands on.

import { handling } from '../../../lib/game/events'
import type { Emit } from '../../../lib/game/events'
import type { LocomotionState } from '../../../lib/game/locomotion'
import { ThingKind } from '../contracts/sound'
import { CLIP_NOISE_SOUNDS } from './clipNoiseSounds'
import { Place } from './ears'
import type { Ask, Ears, From, Sounding } from './ears'

/** One moment's sound, on the exe's own scales. */
export interface Cue {
  /** Which file, by name — a name survives the bank being reloaded. */
  sound: string
  /** 100 is nominal, and nothing in the exe asks for more. */
  volume: number
  /** 100 is nominal; the exe goes as high as 163. */
  pitch: number
  /** A pitch spread, `rand() & jitter` added — how the exe stops a repeated
   * sound being identical every time. */
  jitter?: number
  /** …and the other kind of spread: `rand() & duck` taken OFF the VOLUME,
   * which is what the footstep handler does (`45 − (rand & 15)`, 0x4753b3)
   * where the jump jitters its pitch instead. */
  duck?: number
  /** How it stands in the world, and which channels are its own: the call
   * site's arguments 4..8, read for every one of them (audio/ears.ts,
   * `anim/sound-placement.md`). */
  place: Place
  /** The call site's priority on the ring, where it passes one. */
  priority?: number
  /** Where between the speakers, −100..100 — only a FLAT sound, one the exe
   * plays through its panned entry 0x43A780, has one; any other's is where it
   * is (audio/placing.ts). */
  pan?: number
  /** Round and round until it is stopped. */
  loop?: boolean
}

/**
 * The moments this module has a sound for.
 *
 * Deliberately mutable: `pow.sfx` rebinds these live in the console so a
 * candidate can be heard in the moment it belongs to rather than guessed at
 * from a file name. Every read goes through this object, so a rebind takes
 * effect on the next event.
 */
/**
 * **THE BANK, IDENTIFIED BY EAR — play, 2026-08-21.**
 *
 * Ninety-nine entries in `Audio/sfxday.srl` and the exe names them by NUMBER,
 * so what a file IS has always been a guess from its name. Play walked every
 * one of the thirty-seven that is neither a footstep (`FT_*`, thirteen, one a
 * surface) nor a pig (`P_*`, forty-nine) and said what it heard. The lengths
 * are measured off the shipped wavs and they matter: a cue is fire-and-forget,
 * so anything repeated must be repeated slower than it lasts.
 *
 * ```
 *  0 AMB_1D   2.17  a falcon
 *  1 AMB_2D   1.64  another bird
 *  2 BATT_L1  4.26  a blast with echo behind it
 *  3 BATT_L2  2.27  rifle fire
 *  4 BATT_L3  2.57  a burst — a machine gun
 *  5 BATT_S1  0.95  a blast or a mortar going off
 *  6 BATT_S2  0.83  …the same, duller
 *  7 BATT_S3  0.83  …duller again
 *  8 BG_GAS   0.38  THE GAS GRENADE
 *  9 BG_PLANE 1.08  (wired: the plane overhead)
 * 10 EN_BIP   1.15  (wired: the air strike's airship, `DRONE`)
 * 11 EN_TANK  1.34  (wired: a turning gun's motor and a vehicle's engine, `MOTOR`)
 * 12 E_1      1.48  (wired: the blast)
 * 13 E_1000P  2.05  a blast with echo
 * 27 I_BUILD  0.80  a round hitting a WALL
 * 28 I_BULIT1 0.36  a round hitting MEAT (wired: a round on the ground, and slowed in a pig)
 * 29 I_METAL  1.11  a blast inside a bunker, a tank, a machine
 * 30 I_PICKUP 0.29  (wired: landing, a grenade's bounce)
 * 31 I_SPLASH 1.80  (wired: a wet death, a driven hull at the water's edge)
 * 32 I_STAB   0.66  into meat
 * 33 I_SWMISS 0.30  a swing that MISSED (wired: every swing, hit or miss)
 * 34 I_SWORD  0.65  (wired: the blade)
 * 35 L_ARTIL  2.06  a tank or something like it firing
 * 36 L_BAZOO  1.74  (wired: the bazooka)
 * 37 L_FLAME  2.27  napalm going off
 * 38 L_HVYMG  0.65  a gun — a rifle or a pistol
 * 39 L_MGUN   0.72  a pistol
 * 40 L_MINETR 0.23  (wired: the mine)
 * 41 L_MORT   1.44  a mortar
 * 42 L_PISTOL 0.87  another pistol
 * 43 L_RIFLE  1.12  (wired: every gun this engine has)
 * 44 L_ROC    1.54  (wired: the ROCKET, both missiles and the jetpack)
 * 45 L_SHOTG  0.81  a shotgun
 * 95 S_CLOCK  1.06  (wired: the turn clock's last fifteen seconds, audio/clockTick.ts)
 * 96 S_OPEN   0.83  (wired: the weapon menu, in, shut and cancelled, and a skill chosen out of it)
 * 97 S_SELECT 0.46  (wired: the menu's cursor, and a skill chosen)
 * 98 S_UNHOLS 0.60  (wired: a weapon put away; a draw takes it out)
 * ```
 *
 * **AND THE PIG'S OWN FORTY-ONE**, walked the same evening. Eight were already
 * placed (`P_HMMM`, `P_SNORT1`, `P_SLIP`, `P_CHUTE`, `P_OWW`, `P_PUNCH`,
 * `P_SIGH`, `P_WHOOPE`); the rest are a body and its moods, and every one of
 * them is a moment this engine has or will have:
 *
 * ```
 * P_BOUNCE  the clock stopping (wired: `clockOut`), and something sticking in
 * P_BREAT1  a sigh — pigs make these when you stand near one or walk past
 * P_BREAT2  another sigh — a winded pig's pant, read since (`pant` below)
 * P_BRRR    they are COLD
 * P_BRUSH   brushing itself down
 * P_BURP    a burp
 * P_BUSH    walking through bushes — read since: a loose plant or building piece
 *           hitting something (`pieceRustle` below)
 * P_CHUTE1  something tearing — and NEVER PLAYED under a canopy: its event
 *           54 is clip 82's lone phase-0 row, which the clip setter counts as
 *           none (`anim/moment-sounds.md` § The parachute, 0x440EF6)
 * P_CLAP    clapping its trotters
 * P_COUGH1  a cough — and NEVER PLAYED: its one site is a key-frame event no
 *           clip carries (`anim/faces.md`, 0x473A1B). A poisoned pig makes
 *           P_SICK instead (`sick` below, audio/pigNoise.ts)
 * P_COWER1  a groan
 * P_COWER2  …another
 * P_COWER3  …another
 * P_DROWN   drowning
 * P_EXERT   a jump? — the throw's grunt, read since (`exert` below)
 * P_FLAP1   a ROPE
 * P_HAND1   rubbing its trotters together
 * P_HEAL    the heal SKILL, done by hand
 * P_HEAL1   …and the heal done with a syringe
 * P_ITCH    scratching
 * P_LAND1   it FELL
 * P_LAUGH1  a snigger
 * P_LAUGH2  …
 * P_LAUGH3  …
 * P_MAD1    wild squealing — a MAD pig's shriek (madness arm, 0x46D39D)
 * P_MAD2    …
 * P_MOAN    a groan
 * P_MUTTER  swearing under its breath
 * ```
 *
 * **AND THE FRONT END'S BANK, walked after it** — `FESounds/`, which is the
 * only other place with sound effects in it. `hiss1` is hydraulics or gas
 * escaping, `Sparks02` is electricity, `Steam001` is steam, `Crunch` is the
 * menu's "you cannot press that". All of it is the menu machine.
 *
 * **SO THERE IS NO BURNING FUSE IN THE GAME.** Every effect in the install has
 * now been heard: 2019 audio files, of which 1823 are speech and 31 are music,
 * leaving 165 — the battle's 99, the front end's 64, and two orphaned night
 * ambiences. A sweep for embedded WAVE headers across every other file in the
 * install came back empty. And a measurement agrees with the ear: ranked by
 * noisiness against steadiness, the only three hisses in the game are
 * `BG_GAS`, `hiss1` and `hiss2`, all three of them placed elsewhere. And the
 * exe says the same: a laid charge's fuse plays nothing at all
 * (`weapons/laid-charge-rest.md`, 0x4369E3, 0x436A62).
 *
 * The work list that used to sit here is nearly spent. WIRED since:
 * `I_BUILD`/`I_BULIT1` (a round on a wall, `shotLanded`, against one on the
 * ground and in meat, `roundGrounded` and `roundInPig`), `S_UNHOLS` (a weapon put away), `S_CLOCK` over the turn
 * clock's last fifteen seconds (audio/clockTick.ts), and
 * `BATT_L1..3`/`BATT_S1..3`/`AMB_1D`/`AMB_2D` as the war beyond the map's
 * edge (audio/ambience.ts).
 *
 * `I_METAL` too, once play re-read it: not "a blast inside a bunker" — a
 * blast ON METAL, "по танку, пушке и прочему" — which is a question the
 * engine can answer, where the other was not.
 *
 * Every sample of the weapon reports is played now, each off a fire arm's own
 * index (`BARREL_SOUND`): `L_MORT` with the MORTAR (2026-09-01), `L_ARTIL`
 * with the BIG_GUN, `L_HVYMG` and `L_FLAME` with the bursts, and `L_SHOTG`,
 * `L_ROC` and the PILLBOX's `L_MGUN` for #141, and the two AIRBURSTS' `L_MORT`
 * at 95 for #247, the hand 9 MACHINE GUN's `L_MGUN` at 100/100 for #283,
 * 50 JETPACK's `L_ROC` at 100/100 for #300, and the two missiles' `L_ROC`,
 * 16 GUIDED at pitch 110 (0x47AB08) and 34 HOMING at pitch 90 (0x47AFE6, #452).
 */
/**
 * **WHAT IS ALREADY PLACED** — by ear, by wiring, or by the exe's own table.
 *
 * `pow.sfx.left()` subtracts this. The runtime "what has sounded" list cannot
 * do the job on its own: it empties every time the app restarts, so an ear
 * three sessions into the bank would be handed the whole ninety-nine again.
 * Play hit exactly that — "там всё ещё то что я тебе уже рассказал!"
 *
 * The thirty-seven play walked on 2026-08-21 are in the table above; the
 * thirteen `FT_*` are one a surface and read out of `Pig::Footstep`
 * (lib/game/footsteps.ts). What is NOT in here is the pig's own forty-odd
 * `P_*`, which is the next ear's job and the biggest pile of name picks left.
 */
const PLACED_BY_EAR = [
  'AMB_1D', 'AMB_2D', 'BATT_L1', 'BATT_L2', 'BATT_L3', 'BATT_S1', 'BATT_S2',
  'BATT_S3', 'BG_GAS', 'BG_PLANE', 'EN_BIP', 'EN_TANK',
  'I_BUILD', 'I_BULIT1', 'I_METAL', 'I_PICKUP', 'I_SPLASH', 'I_STAB',
  'I_SWMISS', 'I_SWORD', 'L_ARTIL', 'L_BAZOO', 'L_FLAME', 'L_HVYMG', 'L_MGUN',
  'L_MINETR', 'L_PISTOL', 'L_RIFLE', 'L_ROC', 'L_SHOTG', 'S_CLOCK',
  'S_OPEN', 'S_SELECT', 'S_UNHOLS',
  // …and the surfaces, which are read rather than heard.
  'FT_GRASS', 'FT_ICE', 'FT_LAVA', 'FT_METAL', 'FT_MUD', 'FT_QUAG', 'FT_ROCK',
  'FT_SAND', 'FT_SNOW', 'FT_STONE', 'FT_SWIM', 'FT_WATER', 'FT_WOOD'
]

/** Every name whose moment is settled: the list above plus anything the cue
 * table already plays. */
export const placedSounds = (): Set<string> => {
  const out = new Set(PLACED_BY_EAR)
  for (const cue of Object.values(BATTLE_SOUNDS)) out.add(cue.sound)
  // …and the clips' own noises, read off their arms (audio/clipNoiseSounds.ts).
  for (const sound of Object.values(CLIP_NOISE_SOUNDS)) out.add(sound)
  return out
}

export const BATTLE_SOUNDS: Record<string, Cue> = {
  /**
   * Leaving the ground under the player's own power. DECODED, and play named
   * it first: the jump's own wrapper (0x4707f0) plays **87 P_SNORT1** at
   * volume 60 and a pitch of `90 + (rand() & 15)`, and its three callers are
   * the jump dispatcher and the launch (0x46b969, 0x46c22f, 0x46e8fa).
   */
  jump: { sound: 'P_SNORT1', volume: 60, pitch: 90, jitter: 15, place: Place.Riding },
  /**
   * THE TOP OF THE COMPUTER'S TURN. DECODED, and it is the whole of what
   * its pig says: `Pig::React(7)` splits on the side's kind (0x4724e5) and
   * the COMPUTER's arm, kind 2 (`army/team-kind.md`), plays **69 P_HMMM** at
   * volume 0x3C and a pitch of `0x5A + (rand & 0xF)` (0x4725be) — a thinking
   * hum and no voice line at all. A human's pig speaks instead
   * (audio/pigVoice.ts).
   */
  ready: { sound: 'P_HMMM', volume: 60, pitch: 90, jitter: 15, place: Place.Riding },
  /**
   * THE TOP OF A POISONED PIG'S TURN. DECODED: with the gas's bit up,
   * `Pig::React(7)` plays **82 P_SICK** in place of whatever the pig would
   * have said — its voice line, or the P_HMMM above — at volume 0x5A and a
   * pitch of `0x5A + (rand & 0xF)` (0x47262C, `anim/faces.md`). The rotation
   * of turn lines is not stepped (audio/pigNoise.ts).
   */
  sick: { sound: 'P_SICK', volume: 90, pitch: 90, jitter: 15, place: Place.Riding },
  /** …and the same noise from inside a vehicle or a building, quieter: volume
   * 0x3C, the same pitch (0x4725B4). Only the arm that would have SPOKEN
   * tests the shelter; the one that would have hummed is 0x5A wherever. */
  sickSheltered: { sound: 'P_SICK', volume: 60, pitch: 90, jitter: 15, place: Place.Riding },
  /**
   * Coming to rest after a jump or a short fall. DECODED, and it is NOT the
   * file called P_LAND1: `Pig::Land` (0x470910) plays **30 I_PICKUP** at volume
   * 40 and pitch 150 (0x470b0c). The `I_` family is impacts — I_METAL, I_SPLASH,
   * I_STAB — so the name is about what it hits, not about crates.
   *
   * P_LAND1 is a different moment: `slammed` below.
   */
  land: { sound: 'I_PICKUP', volume: 40, pitch: 150, place: Place.Riding },
  /** A crate's first touch since its drop, `I_PICKUP` at 30/100, at its point: any
   * body's in the air (0x466649) or the ground's (0x4663F2). */
  crateThud: { sound: 'I_PICKUP', volume: 30, pitch: 100, place: Place.Point },
  /**
   * THE IMPACT THAT HURTS. DECODED: fall damage's arm (0x4aa010) plays index
   * **0x47 = 71 P_LAND1** at volume **0x5A = 90** and pitch 100 (0x4aa089..
   * 0x4aa08f), only past its gate and before it charges the body
   * (lib/game/falling.ts; `movement/falling.md`). The flying contact's thud
   * comes after it, from the impact handler the call site runs next.
   */
  slammed: { sound: 'P_LAND1', volume: 90, pitch: 100, place: Place.Riding },
  /**
   * A FLYING pig meeting the ground, which is the impact handler's and not
   * `Pig::Land`'s: the same 30 I_PICKUP at `100 + (rand() & 63)`, with the volume
   * a tenth of the arrival speed up to 60 (0x471166..0x4711aa). The `volume`
   * here is that ceiling; the event brings the one this landing earned
   * (lib/game/landing.ts).
   */
  thud: { sound: 'I_PICKUP', volume: 60, pitch: 100, jitter: 63, place: Place.Point },
  /** A PIECE OF SCENERY KNOCKED LOOSE hitting something: 30 I_PICKUP, or 52 P_BUSH from
   * BUSH3 on in the name table (0x48EA2B and 0x48E9EB on the ground, 0x48EEFB and
   * 0x48EEBB on a body; `objects/prop-thud.md`). The volume is the ceiling: the event
   * brings this one's and its pitch (lib/game/pieceThud.ts). */
  pieceThud: { sound: 'I_PICKUP', volume: 60, pitch: 100, place: Place.Point },
  pieceRustle: { sound: 'P_BUSH', volume: 60, pitch: 100, place: Place.Point },
  /**
   * A GRENADE BOUNCING, off the ground or an object: the projectile handlers'
   * bounce arm, 30 I_PICKUP at `100 + (rand() & 63)`, the volume a tenth of
   * the contact's speed up to 60 (0x438159, 0x4383D5; `anim/moment-sounds.md`
   * § The grenade's bounce). The `volume` here is that ceiling; the event
   * brings the one this bounce earned (lib/game/lobClick.ts).
   */
  lobBounce: { sound: 'I_PICKUP', volume: 60, pitch: 100, jitter: 63, place: Place.Point },
  /**
   * A FLYING pig skipping off the water — the impact handler's water arm, not
   * the projectile's: index **0x12**, FT_MUD (the `skim` cue's index), at
   * volume 0x3C and a flat pitch of 0x64 = 100 (0x470f34..0x470f42).
   */
  pigSkip: { sound: 'FT_MUD', volume: 60, pitch: 100, place: Place.Point },
  /**
   * …and going in instead: the squeal pair `0x59 + (rand & 1)` at volume 0x3C
   * and pitch 0x64 (0x470fa3..0x470fb9), quieter than a damage arm's 70.
   */
  wetSqueal: { sound: 'P_SQUEA1', volume: 60, pitch: 100, place: Place.Riding },
  wetSqueal2: { sound: 'P_SQUEA2', volume: 60, pitch: 100, place: Place.Riding },
  /**
   * Losing your footing. DECODED: the eject handler (0x470c70) plays **84
   * P_SLIP** at 100/100 when `Map::IsBlocked` says the pig's feet are in a
   * wall tile and it is arriving at under 50 (0x471045, 0x47104d) — which is
   * this engine's wedge counter throwing a pig out downhill. A second caller
   * sits in the impact handler's low-speed branch (0x46d901). Play asked for
   * it by name: "слип для соскальзывания".
   */
  ejected: { sound: 'P_SLIP', volume: 100, pitch: 100, place: Place.Riding },
  /** The acting pig going into the water (0x470272) and coming out of it, stepping
   * ashore or lifting off (0x46BE16, 0x46BF86): 25 FT_WATER (`water/splash.md`). */
  waded: { sound: 'FT_WATER', volume: 100, pitch: 100, place: Place.Point },
  /** Putting the weapon AWAY (`holstered`, lib/game/events.ts): event 45's
   * stowing arm plays 98 S_UNHOLS at volume 60, pitch 100 (0x4746AC;
   * `anim/audio-events.md`, id 45), the draw's own sound at its own pitch. */
  holster: { sound: 'S_UNHOLS', volume: 60, pitch: 100, place: Place.Point },
  /**
   * **THE TURN CLOCK RUNNING OUT**: 0x2E, P_BOUNCE, at volume 100, pan 50 and
   * pitch 130, once (0x490033..0x490049, `anim/clock-tick.md`). The tick it
   * ends, S_CLOCK, is a loop and has its own player (audio/clockTick.ts), which
   * plays this one too.
   */
  clockOut: { sound: 'P_BOUNCE', volume: 100, pitch: 130, pan: 50, place: Place.Flat },
  /**
   * A thrown thing being DOUSED by water. DECODED, mix and all: the projectile's
   * water arm plays index **25** at volume **0x50** with a pitch of
   * `0x5F + (rand & 0x1F)` (0x437cf3), and index 25 of `Audio/sfxday.srl` is
   * **FT_WATER** — which the offset check confirms three other ways (I_PICKUP at
   * 30, I_STAB at 32, L_PISTOL at 42).
   *
   * The same arm sets the projectile's quiet flag, so this is the LAST noise a
   * grenade in water makes — there is no blast after it (lib/game/grenade.ts).
   */
  doused: { sound: 'FT_WATER', volume: 80, pitch: 95, jitter: 31, place: Place.Point },
  /**
   * A downed airship's CRATE coming down in water: the pickup's landing slot
   * plays index **25**, FT_WATER, at volume **80** and a pitch of `95 + (rand &
   * 31)` at the contact point (0x466482, `objects/airship-crate-fall.md`
   * § The landing). That `rand` is the battle's stream, so the pitch is drawn
   * at the landing and rides the `crateSplashed` event
   * (lib/game/wokenCrates.ts): the 95 here is only the lowest of them.
   */
  crateSplash: { sound: 'FT_WATER', volume: 80, pitch: 95, place: Place.Point },
  /**
   * A leaping FISH falling back into the water: index **25**, FT_WATER, at
   * volume **0x14** with a pitch of `0x7D + (rand & 0x1F)` at its body's point
   * (0x43900B..0x43902B, `objects/animals.md` § The fish; lib/game/fishLeap.ts).
   */
  fishLanded: { sound: 'FT_WATER', volume: 20, pitch: 125, jitter: 31, place: Place.Point },
  /**
   * A thrown thing SKIMMING off the water instead of going in. DECODED with its
   * mix: the fast arm plays index **0x12** at volume **0x3C** with a pitch of
   * `0x5A + (rand & 0x3F)` (0x437e99), and index 18 of `Audio/sfxday.srl` is
   * `FT_MUD` — the wet slap of a hoof, which is what skimming water sounds like.
   */
  skim: { sound: 'FT_MUD', volume: 60, pitch: 90, jitter: 63, place: Place.Point },
  /**
   * The GAS canister streaming. DECODED: the projectile's every-5th-frame arm
   * starts sound **8 = BG_GAS** on the canister at frame 15 of the flight, at
   * 100/100, looping and riding it for as long as it lives (0x4365e8) — play
   * had already named the sample cold: "газовая граната так делает". Which
   * canisters stream is the `gasHissing` poll's (audio/battleAudio.ts).
   */
  gasHiss: { sound: 'BG_GAS', volume: 100, pitch: 100, place: Place.RidingKept, loop: true },
  /**
   * …and its POP: no blast — the destructor arm of the gas kind plays
   * **I_BULIT1 at volume 50** and spawns one last cloud (0x432d83,
   * `weapons/gas.md` in the disasm repo). Half volume is the exe's own mix.
   */
  gasPop: { sound: 'I_BULIT1', volume: 50, pitch: 100, place: Place.Point },
  /**
   * Collecting a crate, and being refused one. These two are DECODED rather
   * than picked by name: `Pig::GiveSkill` plays 0x5E at the pig's own
   * position once the skill is in (0x4759F2, out of 0x475960), and 0x4F on
   * the branch that finds fifteen slots already full (0x465925). Index 94
   * and 79 in `Audio/sfxday.srl` are P_WHOOPE and P_OWW — the pig cheers,
   * or complains (skills/notes.md). Both go out at HALF
   * volume, which is the exe's own mix.
   */
  pickup: { sound: 'P_WHOOPE', volume: 50, pitch: 100, place: Place.Point },
  tooMany: { sound: 'P_OWW', volume: 50, pitch: 100, place: Place.Point },
  /**
   * The PICKPOCKET's snigger — DECODED: the steal arm rolls `rand % 3` over
   * sounds 72/73/74 P_LAUGH1-3 at volume 60 (0x47C480,
   * `weapons/espionage.md` in the disasm repo). The roll is out here because
   * sound is presentation, like the squeal pair's.
   */
  laugh1: { sound: 'P_LAUGH1', volume: 60, pitch: 100, place: Place.World },
  laugh2: { sound: 'P_LAUGH2', volume: 60, pitch: 100, place: Place.World },
  laugh3: { sound: 'P_LAUGH3', volume: 60, pitch: 100, place: Place.World },
  /**
   * The thief's INNOCENT WHISTLE — DECODED to the mix: clip 79's keyframe
   * at phase 640 dispatches event 35, whose arm plays sound 91 P_WHIST1 at
   * volume 40..55 and pitch 105, unconditionally (0x474160,
   * anim/audio-events.md). The engine fires it as the clip crosses the
   * phase (lib/game/pickpocket.ts, WHISTLE_PHASE); the volume roll is out
   * here, mid-range, like the squeal pair's.
   */
  whistle: { sound: 'P_WHIST1', volume: 47, pitch: 105, place: Place.Point },
  /**
   * The DISGUISE gesture's own gag — DECODED: clip 81's phase-2310 keyframe
   * dispatches event 43, which flips a coin and FARTS — sound 62/63/64
   * P_FART1-3, volume `0x32 + (rand & 0xF)`, 50..65, pitch `0x64 + (rand &
   * 0xF)`, 100..115, silent half the time (0x474432, anim/audio-events.md).
   * The doorway's clip 7 carries the same event at phase 1800
   * (lib/game/doorRows.ts). The flip is the engine's (lib/game/fart.ts), the
   * rolls the cue's, because sound is presentation.
   */
  fart1: { sound: 'P_FART1', volume: 65, pitch: 100, jitter: 15, duck: 15, place: Place.Point },
  fart2: { sound: 'P_FART2', volume: 65, pitch: 100, jitter: 15, duck: 15, place: Place.Point },
  fart3: { sound: 'P_FART3', volume: 65, pitch: 100, jitter: 15, duck: 15, place: Place.Point },
  /**
   * A blade meeting a DISGUISE — DECODED: the strike on a hidden pig diverts
   * whole to a knock on wood, sound 26 = FT_WOOD (0x4760F1,
   * `weapons/espionage.md` in the disasm repo). The one thing in the game
   * that plays this sample: no shipped map has a wood tile underfoot
   * (`anim/audio-events.md`), so the footstep never reaches it.
   */
  knockWood: { sound: 'FT_WOOD', volume: 100, pitch: 100, place: Place.Point },
  /**
   * Points going back IN — a health crate. DECODED, mix and all: `Pig::Heal`
   * (0x467fd0) ends by playing index **0x53 at volume 100 and pitch 100** at
   * the pig's own position (0x46809f, through the same 0x43A9D0), and index 83
   * of `Audio/sfxday.srl` is **P_SIGH**. The pig sighs with relief; it does not
   * cheer the way collecting a weapon does (damage/notes.md).
   */
  healed: { sound: 'P_SIGH', volume: 100, pitch: 100, place: Place.Point },
  /**
   * The HEALING HANDS going on, and the hands landing on nothing to heal.
   *
   * The FIRST is decoded, mix and all: the skill-52 arm plays index **0x43
   * at 100/100** right at the charge's own decrement (0x47be0f) — index 67
   * of `Audio/sfxday.srl` is **P_HEAL**, "the heal SKILL, done by hand".
   *
   * The SECOND is the arm's too: both of its failure exits jump into the
   * piece it shares with PICK POCKET, which plays index **0x4F** — 79 of
   * `Audio/sfxday.srl`, **P_OWW** — at the healer (nobody chosen 0x47C6D2,
   * the one chosen unhurt and clean 0x47C6DC) and prints nothing
   * (`weapons/healing-hands.md` § The arm 0x47B894).
   */
  healHands: { sound: 'P_HEAL', volume: 100, pitch: 100, place: Place.World },
  healRefused: { sound: 'P_OWW', volume: 100, pitch: 100, place: Place.Point },
  /**
   * The PRESS of 51 SUICIDE, 52 HEALING HANDS and 53 MEDIC. Decoded, mix and
   * all: `Pig::Fire`'s arm for the three (0x469518) plays index **0x4E at
   * 100/100** at the pig (0x469547) in place of a battle cry
   * (`weapons/fire/hero-five.md`), and index 78 of `Audio/sfxday.srl` is
   * **P_MUTTER**, "swearing under its breath" — the same sample the idle
   * cycle's mutter names for that index (`anim/idle.md`).
   */
  pressMutter: { sound: 'P_MUTTER', volume: 100, pitch: 100, place: Place.Point },
  /**
   * A pig of the acting pig's own side, facing it close by, mutters as its
   * clip 0x36 starts, one time in eight (lib/game/flinch.ts). DECODED:
   * `Pig::React(9)` plays index **0x4E**, P_MUTTER, at a volume of
   * `0x28 + (rand & 0xF)`, 40..55, and a pitch of `0x64 + (rand & 0xF)`,
   * 100..115 (0x47267B..0x472699, `anim/idle.md`). The volume's spread is
   * sixteen steps taken off its top.
   */
  flinchMutter: { sound: 'P_MUTTER', volume: 55, pitch: 100, jitter: 15, duck: 15, place: Place.Point },
  /**
   * The PRESS of 33 MEDICINE BALL: `Pig::Fire`'s arm for it, 0x4694C5, plays
   * index **0x56 at 100/100** at the pig (0x4694F4) and says no line
   * (`weapons/fire/throw-sounds.md`) — 86 of `Audio/sfxday.srl` is
   * **P_SNIFF**.
   */
  sniff: { sound: 'P_SNIFF', volume: 100, pitch: 100, place: Place.Point },
  /**
   * A pig HEAVING — key-frame event 22, on a throw, a standing jump, a blade, a
   * heavy weapon drawn and more (lib/game/heave.ts). DECODED, mix and all: the
   * arm plays index **0x3D**, 61 **P_EXERT** (0x473C0A,
   * `weapons/fire/throw-sounds.md`). Its volume and pitch ride the `exerted`
   * event — `0x28 + (rand & 0xF)`, 40..55, and `0x5A + (rand & 0x1F)`, 90..121,
   * off the battle's stream — so the 55 and 90 here are only the loudest and the
   * lowest of them.
   */
  exert: { sound: 'P_EXERT', volume: 55, pitch: 90, place: Place.Point },
  /**
   * A WINDED pig panting — key-frame event 25 on the run cycle and four clips
   * more, once its fatigue is over 201 (lib/game/panting.ts). DECODED: the arm
   * plays index **0x30**, 48 **P_BREAT2** (0x473D31, `anim/audio-events.md`).
   * Its volume and pitch ride the `panted` event — half the fatigue over 200
   * up to 40, and `0x61 + (rand & 7)` off the battle's stream — so the 40 and
   * 97 here are only the loudest and the lowest of them.
   */
  pant: { sound: 'P_BREAT2', volume: 40, pitch: 97, place: Place.Point },
  /**
   * A HIDDEN pig sneezing in its bush: one pick of its idle in 32
   * (`Pig::ChooseIdleAnim`'s first arm, 0x47204D..0x472098, `anim/idle.md`)
   * plays index **0x55** — entry 85 of `Audio/sfxday.srl`, P_SNEEZE — at a
   * volume of `0x46 + (rand & 0xF)` and a pitch of `0x64 + (rand & 0xF)`.
   * The volume's spread is the same sixteen steps taken off its top.
   */
  bushSneeze: { sound: 'P_SNEEZE', volume: 85, pitch: 100, jitter: 15, duck: 15, place: Place.Point },
  /**
   * 34 HOMING MISSILE's target snapping onto a pig: the snap 0x497B40 plays
   * index **0x59 at 90/120** at the new target (0x497EEA..0x497F06), and
   * index 89 of `Audio/sfxday.srl` is **P_SQUEA1**, the pigs' squeal
   * (`weapons/targeting.md` § The snap). Nothing when it snaps onto nothing
   * or onto a thing.
   */
  targetSqueal: { sound: 'P_SQUEA1', volume: 90, pitch: 120, place: Place.Riding },
  /** The skill menu driving in: 96 S_OPEN at volume 90 and pitch 130 on the
   * right-hand speaker, through the panned entry (0x492A5F). */
  menuOpen: { sound: 'S_OPEN', volume: 90, pitch: 130, pan: 100, place: Place.FlatWorld },
  /** …and shut by the battle: S_OPEN again, 2D, at volume 100 and pitch 100, on
   * the right when its pig may no longer have one (0x493555)… */
  menuShut: { sound: 'S_OPEN', volume: 100, pitch: 100, pan: 100, place: Place.Flat },
  /** …and at pan 50 when the turn ends under it (0x49449D; both are in
   * `anim/sound-placement.md`, Panned, 2D). */
  menuShutTurnEnd: { sound: 'S_OPEN', volume: 100, pitch: 100, pan: 50, place: Place.Flat },
  /**
   * A skill CHOSEN out of the menu. DECODED: the menu's handler 0x493020, on a
   * fresh SELECT over a cell that holds a skill and passes its state test,
   * plays two sounds back to back through the PANNED entry 0x43A780 —
   * **96 S_OPEN, then 97 S_SELECT, each at volume 90, pitch 100, pan 100**,
   * hard right, the side the menu sits on (0x493355, 0x49336E;
   * `anim/moment-sounds.md` § A skill chosen).
   */
  choseOpen: { sound: 'S_OPEN', volume: 90, pitch: 100, pan: 100, place: Place.FlatWorld },
  choseSelect: { sound: 'S_SELECT', volume: 90, pitch: 100, pan: 100, place: Place.FlatWorld },
  /**
   * …and the weapon coming OUT: the draw clip's key-frame event 45 plays
   * **98 S_UNHOLS at volume 60, pitch 130** (0x474662; `anim/audio-events.md`,
   * id 45) — the holster sound pitched up (lib/game/weaponDraw.ts).
   */
  unholster: { sound: 'S_UNHOLS', volume: 60, pitch: 130, place: Place.Point },
  /**
   * A direction pressed in the menu: 97 S_SELECT at volume 90, pitch 100, pan
   * 100, the same in each of the four arms (0x4930BF up, 0x493164 down, 0x4931EB
   * left, 0x49328E right; `anim/moment-sounds.md` § A skill chosen). When one is
   * a press is input/battleInput.ts's (`moveCursor`).
   */
  menuMove: { sound: 'S_SELECT', volume: 90, pitch: 100, pan: 100, place: Place.FlatWorld },
  /** …and the menu CANCELLED: 96 S_OPEN alone, at the same 90, 100 and pan 100
   * (0x4934D8, the same section). */
  menuCancel: { sound: 'S_OPEN', volume: 90, pitch: 100, pan: 100, place: Place.FlatWorld },
  /**
   * A hand-to-hand swing, and what it lands with. All four are DECODED:
   * `Pig::HandToHandStrike` plays 0x21 as the blade goes live (event id 61,
   * 0x474c89) and the weapon's own impact index when it connects (0x476712) —
   * 0x20 for the knife, the bayonet and the cattle prod, 0x22 for the sword,
   * 0x51 for bare trotters and boots. Indices 33, 32, 34 and 81 of
   * `Audio/sfxday.srl` are I_SWMISS, I_STAB, I_SWORD and P_PUNCH: the whoosh
   * and the three ways of connecting (weapons/melee.md).
   *
   * The whoosh's mix is the exe's own 100/100, and it is all a swing that
   * catches nothing plays (`anim/moment-sounds.md` § Three moments that play
   * nothing). The three impacts take their index out of a register at
   * 0x476712, so their volume and pitch are not immediates and have not been
   * chased; the nominal mix stands in.
   */
  whoosh: { sound: 'I_SWMISS', volume: 100, pitch: 100, place: Place.Point },
  stab: { sound: 'I_STAB', volume: 100, pitch: 100, place: Place.Point },
  sword: { sound: 'I_SWORD', volume: 100, pitch: 100, place: Place.Point },
  punch: { sound: 'P_PUNCH', volume: 100, pitch: 100, place: Place.Point },
  /**
   * A ROUND ENDING on a building, a vehicle or a thing of the map: 27 `I_BUILD` at
   * 100/100 (0x438371; `shotLanded`, lib/game/bullets.ts).
   */
  hitHard: { sound: 'I_BUILD', volume: 100, pitch: 100, place: Place.Point },
  /**
   * …on dry GROUND, a gun's or a dart's: the landscape handler's second per-kind
   * switch sends kinds 12..19, 36, 44 and 54 to the arm that plays index **0x1C** at
   * volume **100**, pitch **100**, on the spot (map 0x4381C4, 0x4380FC;
   * `anim/moment-sounds.md` § The grenade's bounce), and index 28 of
   * `Audio/sfxday.srl` is `I_BULIT1`.
   */
  roundGround: { sound: 'I_BULIT1', volume: 100, pitch: 100, place: Place.Point },
  /**
   * …and in a PIG: 87 `P_SNORT1` at 100/100 (0x47890C), then 28 `I_BULIT1` at volume
   * 100 and a PITCH of `rand & 7` (0x478925..0x478939), so a few hundredths of its
   * recorded speed, held at 100 Hz (audio/voice.ts): a low rumble. The exe's defect,
   * kept (docs/facts/exe-fixes.md). Neither has an object: they stay where the pig was
   * hit (`weapons/fire/hit-by-projectile.md` § The sounds).
   */
  roundSnort: { sound: 'P_SNORT1', volume: 100, pitch: 100, place: Place.Point },
  roundInPig: { sound: 'I_BULIT1', volume: 100, pitch: 0, jitter: 7, place: Place.Point },
  /**
   * A FLAME THROWER's flame going out, 14's and the pillbox's 46's: at its life,
   * at the map's edge and on whatever it meets but water. DECODED with its mix:
   * the destructor's arm for kinds 23 and 45 plays index **0x0E** at volume
   * **100**, pitch **100**, where the flame is, and nothing else (0x434E1E..
   * 0x434E3E; `weapons/fire/past-its-life.md`), and index 14 of
   * `Audio/sfxday.srl` is `FT_GRASS`.
   */
  flameOut: { sound: 'FT_GRASS', volume: 100, pitch: 100, place: Place.Point },
  /**
   * **SOMETHING METAL TAKING IT** — a gun, a machine, a drum, an iron gate.
   *
   * `I_METAL` had been written up as "a blast inside a bunker", which is a
   * question nothing in the engine can answer. Play read the sample the
   * other way — "взрыв по танку, пушке и прочему" — and that one the engine
   * answers easily, because what a blow lands on is a named model
   * (lib/game/breakable.ts, `isMetal`). Everything metal that already breaks
   * rings now — and so do the BIG_GUN and the PILLBOX, on the exe's own
   * word: their contact handler plays this index, 0x1D, on half the blasts
   * (0x44070A..0x4407BA, lib/game/wreck.ts `ringsMetal`).
   */
  metal: { sound: 'I_METAL', volume: 90, pitch: 100, jitter: 15, place: Place.Point },
  /**
   * **A PIG TAKING POINTS — the squeal — and a pig GOING DOWN, which is a
   * PHRASE, not a cue.** All read now, and play called both halves first
   * ("визг скорее всего при получении урона… там фразы"):
   *
   * The squeal pair `P_SQUEA1`/`P_SQUEA2` (0x59/0x5A of `Audio/sfxday.srl`)
   * is the pig's generic PAIN noise, `0x59 + (rand & 1)`, played by the damage
   * arms and by not one of the death arms. At volume 70, pitch 100 for a blast
   * (0x477D87), a gas cloud, poison and madness (0x4779F5, 0x477B04, 0x477C12)
   * and a hull (0x47843F); the bullet, the blade and the droplet have their own
   * volume and pitch, and so has a blade on a DISGUISE, below.
   * The old `P_MOAN` hurt-groan was a name pick with no call site; gone.
   *
   * A death plays NOTHING here: `Pig::TakeDamage`'s dying arm is silent, and
   * what sounds at the dying clip is the DEATH LINE, category 04/05 of the
   * pig's own voice (audio/pigVoice.ts, off the `dying` event) — except a
   * DROWNED pig, whose arm plays `P_DROWN` at pitch 0x5A = 90 instead
   * (0x46f854), with the clip and the sink it belongs to.
   */
  squeal: { sound: 'P_SQUEA1', volume: 70, pitch: 100, place: Place.Riding },
  squeal2: { sound: 'P_SQUEA2', volume: 70, pitch: 100, place: Place.Riding },
  /** …a BULLET's, which stays where the pig was hit (0x478885)… */
  roundSqueal: { sound: 'P_SQUEA1', volume: 100, pitch: 100, place: Place.Point },
  roundSqueal2: { sound: 'P_SQUEA2', volume: 100, pitch: 100, place: Place.Point },
  /** …a BLADE's, pitch 100 + (rand & 15) (0x476079..0x476097)… */
  bladeSqueal: { sound: 'P_SQUEA1', volume: 90, pitch: 100, jitter: 15, place: Place.Riding },
  bladeSqueal2: { sound: 'P_SQUEA2', volume: 90, pitch: 100, jitter: 15, place: Place.Riding },
  /** …a DROPLET's (0x477EA5)… */
  dropletSqueal: { sound: 'P_SQUEA1', volume: 100, pitch: 100, place: Place.Riding },
  dropletSqueal2: { sound: 'P_SQUEA2', volume: 100, pitch: 100, place: Place.Riding },
  /** …and the pig under a DISGUISE a blade knocks on, beside `knockWood`: pitch
   * 90 + (rand & 31) (0x47612F). */
  knockSqueal: { sound: 'P_SQUEA1', volume: 40, pitch: 90, jitter: 31, place: Place.Riding },
  knockSqueal2: { sound: 'P_SQUEA2', volume: 40, pitch: 90, jitter: 31, place: Place.Riding },
  drown: { sound: 'P_DROWN', volume: 100, pitch: 90, place: Place.Point },
  /**
   * **A MAD PIG's shriek** — DECODED: one frame in sixteen of the madness arm,
   * sound 0x4B `P_MAD1` or 0x4C `P_MAD2` on `rand & 1` (0x46D38B..0x46D3AD), at
   * volume 0x28 = 40 and pitch `0x5A + (rand & 0xF)`, 90..105, and only when
   * nothing is sounding on the pig's own slot (0x46D371). `weapons/gas.md`
   * § MADNESS in the disasm repo.
   */
  mad1: { sound: 'P_MAD1', volume: 40, pitch: 90, jitter: 15, place: Place.Riding },
  mad2: { sound: 'P_MAD2', volume: 40, pitch: 90, jitter: 15, place: Place.Riding },
  /**
   * …and a running one's FART, one frame in sixteen (0x46D486): sound 0x3E
   * `P_FART1` on `rand & 3` nil, 0x3F `P_FART2` on one and 0x40 `P_FART3`
   * otherwise (0x46D4A5..0x46D52B), at volume `0x32 + (rand & 0xF)`, 50..65,
   * and pitch `0x64 + (rand & 0xF)`, 100..115.
   */
  madFart1: { sound: 'P_FART1', volume: 65, pitch: 100, jitter: 15, duck: 15, place: Place.Point },
  madFart2: { sound: 'P_FART2', volume: 65, pitch: 100, jitter: 15, duck: 15, place: Place.Point },
  madFart3: { sound: 'P_FART3', volume: 65, pitch: 100, jitter: 15, duck: 15, place: Place.Point },
  /**
   * **A PASSENGER PUT OUT of a troop carrier** — 62 EJECT PIG. DECODED: the arm
   * plays bank index **46** (0x46A4A3; `skills/menu.md` § 62 EJECT PIG), which
   * `Audio/sfxday.srl` names `P_BOUNCE`, at volume 60 or 76 and pitch 100 or
   * 116, each a coin of its own (0x46A485..0x46A49D). These are the low ends;
   * the listener adds the coins (audio/battleAudio.ts).
   */
  passengerOut: { sound: 'P_BOUNCE', volume: 60, pitch: 100, place: Place.Point },
  /**
   * …and a POISONED pig dying dry: **82 P_SICK** at volume 0x64 and pitch
   * 0x64, IN PLACE OF the death line — the arm jumps past the line's call and
   * its counter (0x46F881 → 0x46F920 → 0x46F965, `anim/faces.md`). The
   * drown's arm comes first and skips the test, so a poisoned pig that drowns
   * only gurgles (audio/pigNoise.ts).
   */
  sickDying: { sound: 'P_SICK', volume: 100, pitch: 100, place: Place.Riding },
  /**
   * A gun going off. DECODED, and it is the pair that proves the shot's
   * per-weapon jump table is indexed by `weapon − 6`: its first arm plays
   * **0x2A** and its second **0x2B** (0x47a26d, 0x47a329), and entries 42 and
   * 43 of `Audio/sfxday.srl` are `L_PISTOL` and `L_RIFLE` — which is exactly
   * skills 6 and 7. `weapons/fire.md`.
   */
  pistol: { sound: 'L_PISTOL', volume: 100, pitch: 100, place: Place.World },
  rifle: { sound: 'L_RIFLE', volume: 100, pitch: 100, place: Place.World },
  /** …and the 8 RIFLE BURST's, the same sample on the 2D ring like every
   * gun's that fires a burst: its call passes no argument 6 (0x47A41F). */
  rifleBurst: { sound: 'L_RIFLE', volume: 100, pitch: 100, place: Place.Point },
  /**
   * The SNIPER RIFLE going off: the rifle's own `L_RIFLE`, played DEEPER. Skill
   * 11's arm (0x47a4cc, entry 5 of the table at 0x47cf8c) pushes index **0x2B**
   * at volume 100 and pitch **0x5A = 90** into `Sound::Play` at 0x47a501 — the
   * same file as the rifle at nine tenths of the rate. `weapons/fire/bazooka.md`.
   */
  sniper: { sound: 'L_RIFLE', volume: 100, pitch: 90, place: Place.World },
  /**
   * The MACHINE GUN going off, once a ROUND of its burst. Skill 9's arm
   * (0x47A588, entry 0x47CF98 of the table at 0x47cf8c) plays index **0x27**
   * at volume 100 and pitch 100 at 0x47A5BD — and index 39 of
   * `Audio/sfxday.srl` is **`L_MGUN`**: the PILLBOX's sample, at full pitch
   * where the pillbox plays it at 85. `weapons/fire/burst.md`.
   */
  machineGun: { sound: 'L_MGUN', volume: 100, pitch: 100, place: Place.Point },
  /**
   * The HEAVY M-GUN going off, once a ROUND of its burst. Skill 10's arm
   * (0x47A67D, entry 0x47CF9C of the table at 0x47cf8c) plays index **0x26**
   * at volume 100 and pitch **0x55 = 85** at 0x47A6B2 — and index 38 of
   * `Audio/sfxday.srl` is **`L_HVYMG`**. `weapons/fire/burst.md`.
   */
  heavyMg: { sound: 'L_HVYMG', volume: 100, pitch: 85, place: Place.Point },
  /**
   * The SHOTGUN going off, once a VOLLEY. Skills 12 and 13 share the arm at
   * 0x47a776 (entries 6 and 7 of the table at 0x47cf8c), which plays index
   * **0x2D** at 100/100 at 0x47a7ab, BEFORE its loop of ten pellets — and
   * index 45 of `Audio/sfxday.srl` is **`L_SHOTG`**. `weapons/fire/shotgun.md`.
   */
  shotgun: { sound: 'L_SHOTG', volume: 100, pitch: 100, place: Place.World },
  /**
   * The ROCKET leaving the launcher. Skill 15's arm (0x47AA14, entry 9 of the
   * table at 0x47cf8c) plays index **0x2C** at 100/100 at 0x47AA49, and index
   * 44 of `Audio/sfxday.srl` is **`L_ROC`** — the pitch the GUIDED MISSILE's
   * 110 and the HOMING MISSILE's 90 sit either side of.
   * `weapons/missiles/fire-arms.md`.
   */
  rocket: { sound: 'L_ROC', volume: 100, pitch: 100, place: Place.World },
  /**
   * The PILLBOX's HEAVY M-GUN going off, once a ROUND of its burst. Skill 45's
   * arm (0x47B5EC, entry 39 of the table at 0x47cf8c) plays index **0x27** at
   * volume 100 and pitch **0x55 = 85** at 0x47B62F — and index 39 of
   * `Audio/sfxday.srl` is **`L_MGUN`**, not the hand HEAVY M-GUN's
   * `L_HVYMG`, though at the same pitch. `weapons/emplaced.md`.
   */
  pillboxMg: { sound: 'L_MGUN', volume: 100, pitch: 85, place: Place.Point },
  /**
   * The FLAME THROWER's burst — the BURST's noise, not a round's: its arm plays
   * nothing a round (0x47A951..0x47AA0F), and the burst routine plays index
   * **0x25** at 100/100 on frames 20 and 60 of it (0x479D0C, 0x479DA4, the call
   * at 0x479E3C); index 37 of `Audio/sfxday.srl` is **`L_FLAME`**.
   * `weapons/fire/burst.md`.
   */
  flame: { sound: 'L_FLAME', volume: 100, pitch: 100, place: Place.Riding },
  /**
   * **A CORPSE GOING OFF**, by the death dispatcher's kind (0x4680E0, its arms
   * the table at 0x468B78; `damage/remains.md`, `anim/moment-sounds.md` § The
   * boots). Every arm plays its own sounds and the blast it raises plays
   * nothing, so they are heard off the `remains`, by its kind
   * (lib/game/corpses.ts, `DeathKind`), and the corpse's blast is quiet.
   *
   * Kind 0, on LAND: **12 `E_1` at 80/100** (0x4688B2..0x4688C9).
   */
  deathLand: { sound: 'E_1', volume: 80, pitch: 100, place: Place.Point },
  /** Kind 1, in WATER: **12 `E_1` at 100/100** (0x46894B), then **31
   * `I_SPLASH` at 100/100** (0x468AA3). */
  deathWet: { sound: 'E_1', volume: 100, pitch: 100, place: Place.Point },
  deathSplash: { sound: 'I_SPLASH', volume: 100, pitch: 100, place: Place.World },
  /** A driven hull crossing the water's edge, in or out: **31 `I_SPLASH` at
   * 60/100** (0x49DC4E..0x49DC6D), no emitter and arguments 4 and 6 nought, so
   * once at the hull's point on the 2D ring (`anim/engine-sound.md` § Crossing
   * the water's edge). */
  hullSplash: { sound: 'I_SPLASH', volume: 60, pitch: 100, place: Place.Point },
  /** Kind 3, GIBBED: **32 `I_STAB` at 80/130** (0x468A86), then **63
   * `P_FART2` at 100/120** (0x468AA3). */
  gibStab: { sound: 'I_STAB', volume: 80, pitch: 130, place: Place.Point, priority: 1 },
  gibFart: { sound: 'P_FART2', volume: 100, pitch: 120, place: Place.Point, priority: 1 },
  /**
   * Kind 2, a body BURNING in the swamp — the arm at 0x468967. Index **37
   * `L_FLAME` at 100/110** (0x468A01), then **89 or 90, `P_SQUEA1` or
   * `P_SQUEA2` by `rand() & 1`, at 90/120** (0x468AA3). No `E_1`: the arm
   * plays only these two.
   */
  swampFlame: { sound: 'L_FLAME', volume: 100, pitch: 110, place: Place.Point },
  swampSqueal: { sound: 'P_SQUEA1', volume: 90, pitch: 120, place: Place.Riding },
  swampSqueal2: { sound: 'P_SQUEA2', volume: 90, pitch: 120, place: Place.Riding },
  // …and which barrel makes which noise is `BARREL_SOUND` below; a gun it does
  // not name borrows the rifle's, and says so here rather than in the engine,
  // because a sound NAME is this file's business.
  /**
   * A PIG's canopy opening; a crate's plays nothing
   * (`anim/moment-sounds.md` § Three moments that play nothing). DECODED, and
   * it settles a question this field used to carry: `StartParachuting` calls `Sound::Play` directly at 0x471777 with
   * **53 P_CHUTE** at volume 80. The note that had it going to "an effect
   * spawner", and so being a coincidence, was wrong — it is the play call,
   * and the 0x1e the landing pushes through the same call is the landing
   * sound rather than a collision of numbers.
   */
  chute: { sound: 'P_CHUTE', volume: 80, pitch: 100, place: Place.Point },
  /**
   * A pig's canopy ending in WATER. DECODED: the water's touchdown 0x471BE0
   * calls 0x470190 (0x471C19), which plays **25 FT_WATER** at volume 100 and
   * pitch 100 (0x470272) and nothing else on the way (`anim/moment-sounds.md`
   * § The ground's cut is the landing). On dry ground the canopy ends with
   * `land` and the footstep at `LAND_SCUFF_VOLUME` instead (0x4719DC,
   * 0x4719E9).
   */
  chuteSplash: { sound: 'FT_WATER', volume: 100, pitch: 100, place: Place.Point },
  /**
   * The aeroplane that brings a crate, heard before the canopy opens. Play
   * named it — "там ещё звук самолёта перед парашютом" — and the switch-on
   * that sends a crate down plays it: 0x466010 calls `0x43A780(9 BG_PLANE,
   * 70, 0, 100, …)` (0x46606B; `objects/vehicle-touch.md` § What brings it
   * back, `parachute/drop-heights.md`) — volume 70 (the "0x46" the script
   * notes give), pan 0, the middle, and pitch 100, in the entry's order
   * (`anim/moment-sounds.md` § A skill chosen). A pig that comes in from off
   * the field is brought by the same call with the same arguments (the
   * arrival, 0x4678D6).
   */
  plane: { sound: 'BG_PLANE', volume: 70, pitch: 100, place: Place.Flat },
  /**
   * A grenade going off. DECODED, out of the projectile's own DESTRUCTOR
   * (0x432730, which writes the projectile vtable 0x4BC468 over itself): its
   * kind picks one of forty arms through the 55-entry table at 0x435A6C, and
   * kind 24's — the plain grenade's — ends by playing sound 12 at volume 100
   * and pitch 100 (0x43538f..0x4353a0, weapons/fire/explosion-in-destructor.md
   * § Kind 24).
   *
   * Index 12 of `Audio/sfxday.srl` is `E_1`, with `E_1000P` beside it at 13 —
   * `E_` for explosion. A neighbouring arm (kind 25, 0x432998) plays the same
   * 12 with a pitch of `0x54 + (rand & 0x20)`, so some of the family jitter
   * it; kind 24's is flat.
   */
  blast: { sound: 'E_1', volume: 100, pitch: 100, place: Place.World },
  /**
   * A CRATE going up (lib/game/crateBlast.ts): `Sound::Play(12 E_1, 80, 100)`
   * (0x4653BC..0x4653DC). An oil drum's is the same `E_1` at 100 and a pitch of
   * 0x5F + (rand & 15) (0x46535F), with BG_GAS at 50 and 0x69 + (rand & 15) over it
   * (0x4653DC). `objects/vehicle-touch.md` § The crate's blast.
   */
  crateBlast: { sound: 'E_1', volume: 80, pitch: 100, place: Place.Point },
  drumBlast: { sound: 'E_1', volume: 100, pitch: 95, jitter: 15, place: Place.Point },
  /** A lit drum's spark: `Sound::Play(27 I_BUILD, 80, 95 + (rand & 15))` (0x46511B,
   * `objects/pickup-damage.md`), the roll the battle's own (`drumSparked`). */
  drumSpark: { sound: 'I_BUILD', volume: 80, pitch: 95, place: Place.Point },
  /** …and one a pig or a vehicle touched under its parachute, tossed: `Sound::Play(29
   * I_METAL, 40, 100)` (0x46677D). */
  drumToss: { sound: 'I_METAL', volume: 40, pitch: 100, place: Place.Point },
  drumGas: { sound: 'BG_GAS', volume: 50, pitch: 105, jitter: 15, place: Place.Point },
  /**
   * 16 GUIDED MISSILE leaving the launcher. DECODED: its fire arm plays
   * `Sound::Play(0x2C, 100, 110)` (0x47AB08, `weapons/missiles.md`) — index 44
   * of `Audio/sfxday.srl`, L_ROC, a tenth over the pitch the ROCKET's own arm
   * gives the same sample.
   */
  guided: { sound: 'L_ROC', volume: 100, pitch: 110, place: Place.World },
  /**
   * 34 HOMING MISSILE leaving the launcher. DECODED: its fire arm plays
   * `Sound::Play(0x2C, 100, 90)` (0x47AFE6, `weapons/missiles.md` § The fire
   * arms) — the same L_ROC a tenth UNDER the ROCKET's, so the three rockets
   * are told apart by ear. Its burst is the shared tail's E_1 at 100/100
   * (0x43338A), `blast` above.
   */
  homing: { sound: 'L_ROC', volume: 100, pitch: 90, place: Place.World },
  /**
   * 50 JETPACK taking off. DECODED: its fire arm opens with
   * `Sound::Play(0x2C, 100, 100)` (0x47C70A, `weapons/jetpack.md` § The fire
   * arm) — the ROCKET's own L_ROC, flat.
   */
  jetpack: { sound: 'L_ROC', volume: 100, pitch: 100, place: Place.World },
  /**
   * …and its pack BURSTING, ridden or let go: the destructor 0x434E48 plays
   * index 13, `E_1000P`, at 100/100 (0x434E66, `weapons/jetpack.md` § Coming
   * down) before its blast, effect 0x52, which plays nothing of its own. A
   * doused pack never reaches the destructor and plays none of it.
   */
  jetpackBurst: { sound: 'E_1000P', volume: 100, pitch: 100, place: Place.World },
  /**
   * A pig CRUSHED in a wall (lib/game/crush.ts). Decoded, mix and all: the pig
   * update's crush arm plays index **0x0C at 100/100** at the pig (0x46d851..
   * 0x46d857, `movement/walls.md`) — the same 12, `E_1`, a grenade goes off
   * with.
   */
  crushed: { sound: 'E_1', volume: 100, pitch: 100, place: Place.Point },
  /**
   * A BUILDING going up (lib/game/wreck.ts). Decoded, mix and all: the
   * building's dead arm plays index **0x0C at volume 100, pitch 90**
   * (0x43FED3..0x43FEE5, `objects/buildings.md`) — the grenade's `E_1`, a
   * tenth lower — and the blast it raises plays nothing of its own. A ground
   * VEHICLE's wreck arm plays the very same (0x49AC56,
   * `objects/vehicle-wreck.md`, lib/game/hullWreck.ts).
   */
  wreck: { sound: 'E_1', volume: 100, pitch: 90, place: Place.Point },
  /**
   * The OUTHOUSE going up. A thing on the map breaking plays nothing of its
   * own — the break handler 0x48D750's arms for a dummy, a target, a tree or a
   * wall piece call no play — but for the `BOG`, `[+0x84]` = 0x1F, which plays
   * **12 `E_1` at 100/100, then 89 `P_SQUEA1` at 100/100** (0x48D8AC,
   * 0x48D8C9; `anim/moment-sounds.md` § A thing breaking).
   */
  bogBang: { sound: 'E_1', volume: 100, pitch: 100, place: Place.Point },
  bogSqueal: { sound: 'P_SQUEA1', volume: 100, pitch: 100, place: Place.Point },
  /**
   * A blast reaching a ground VEHICLE (lib/game/hullDamage.ts). Decoded, mix
   * and all: `Vehicle::OnHit` plays index **0x1D at volume 80, pitch 100** at
   * the hull on every blast that reaches it (0x49C744,
   * `objects/vehicle-wreck.md` § A blast) — `I_METAL`, softer than the
   * buildings' clang and on every blow rather than half.
   */
  hullClang: { sound: 'I_METAL', volume: 80, pitch: 100, place: Place.World },
  /**
   * A pig a turning gun swings into (lib/game/gunSweep.ts). Decoded, mix and
   * all: the building's turn plays index **0x5A at 100/100** at the pig
   * (0x44052B..0x440531, `objects/buildings.md`), P_SQUEA2 — the louder twin
   * of the pain squeal, and the bat's only noise, standing pig or flying.
   */
  batted: { sound: 'P_SQUEA2', volume: 100, pitch: 100, place: Place.Point },
  /**
   * A pig pressed deep into another or into a thing (lib/game/battle/dropAndShove.ts):
   * the same index at 100/100, at the other pig (0x47DC5F) or at the thing (0x47DDE3).
   */
  pressedOut: { sound: 'P_SQUEA2', volume: 100, pitch: 100, place: Place.Point },
  /**
   * A MINE found by a foot. DECODED, mix and all, and the bank NAMES it: the
   * trigger plays index **0x28 at 100/100** (0x46c072, and the same call from the
   * two other things that set one off), and index 40 of `Audio/sfxday.srl` is
   * **`L_MINETR`** — mine trigger. Which is also what settled the tile bit it
   * hangs off: a note had 0x40 down as water and this file's own splash was the
   * first thing to disagree (lib/game/mines.ts).
   *
   * What goes off afterwards is `blast` above — the mine's own destructor arm
   * funnels into the very same `E_1` a grenade plays (0x433d1a → 0x435375).
   */
  mine: { sound: 'L_MINETR', volume: 100, pitch: 100, place: Place.Point },
  /** …and one being LAID, 35 or 36, at the pig that lays it (0x47B2F6): the same
   * sound on a positional channel, besides the click when it arms. */
  mineLaid: { sound: 'L_MINETR', volume: 100, pitch: 100, place: Place.World },
  /**
   * The BAZOOKA going off. Decoded, mix and all: its fire arm plays index
   * **0x24 at 100/100** (0x47ae9d), and index 36 of `Audio/sfxday.srl` is
   * `L_BAZOO`. Nothing here is a name pick.
   */
  bazooka: { sound: 'L_BAZOO', volume: 100, pitch: 100, place: Place.World },
  /**
   * The MORTAR going off, and it is decoded down to the index: skill 28's own
   * arm plays `Sound::Play(0x29, 100, 100)` at 0x47ade5, and index 41 of
   * `Audio/sfxday.srl` is **`L_MORT`** — which lands exactly where the column
   * puts it, one past the 40 `L_MINETR` the mine trigger already pins.
   */
  mortar: { sound: 'L_MORT', volume: 100, pitch: 100, place: Place.World },
  /**
   * 31 AIRBURST and 32 SUPER AIRBURST leaving the hand. DECODED: the two share
   * one fire arm, 0x47AF2A, and it plays `Sound::Play(0x29, 100, 95)`
   * (`weapons/cluster.md` § 31 AIRBURST and 32 SUPER) — the MORTAR's `L_MORT`
   * a touch lower. Once a throw: the super's two airburst children are made
   * by its destructor (0x433763), not by the fire arm, and are not heard here.
   */
  airburst: { sound: 'L_MORT', volume: 100, pitch: 95, place: Place.World },
  /**
   * A pig SPENDING ITSELF (lib/game/suicide.ts). Decoded, mix and all: skill
   * 51's arm plays index **0x0D at 100/100** (0x47cbcd), and 13 of
   * `Audio/sfxday.srl` is **`E_1000P`** — the thousand-pounder, sitting
   * beside the ordinary `E_1` at 12. The blast the arm spawns afterwards
   * (effect 0x56) plays nothing of its own, so this is the whole noise and
   * `blasted` has to stand out of its way.
   */
  sacrifice: { sound: 'E_1000P', volume: 100, pitch: 100, place: Place.World },
  /**
   * The pig WHISTLING for its air strike as the attack clip starts.
   * Decoded: `Pig::Attack`'s arm for 58 and 59, 0x469BC9, plays index **0x5C**
   * at volume **0x5A** and a pitch of 100 + (rand & 0xF), and 92 of
   * `Audio/sfxday.srl` is **`P_WHISTL`** (`weapons/fire/airstrike-press.md`).
   */
  strikeWhistle: { sound: 'P_WHISTL', volume: 90, pitch: 100, jitter: 15, place: Place.Point },
  /**
   * The pig WHISTLING at its drop point, its crate or medal made:
   * `Pig::React(14)`'s arm plays index **0x5C**, `P_WHISTL`, at volume
   * **0x5A** and a pitch of 100 + (rand & 0xF), arguments 4..8 nought — at a
   * point (0x472769..0x47277D, `anim/idle.md` § The reaction picker).
   */
  dropWhistle: { sound: 'P_WHISTL', volume: 90, pitch: 100, jitter: 15, place: Place.Point },
  /**
   * A strike airship letting a BOMB go: `Sound::Play(0x29, 100, 100)` at
   * 0x49B6BD, the mortar's `L_MORT` (`objects/airship.md`, cargo 1; cargo
   * 2's arm jumps into the same call, 0x49B489).
   */
  bombAway: { sound: 'L_MORT', volume: 100, pitch: 100, place: Place.Point },
  /**
   * 59's FIRE BOMB bursting in the air: its destructor 0x434248 plays index
   * 13, `E_1000P`, at 100 and a pitch of 0x54 + (rand & 0x20)
   * (0x43425C..0x434270), and spawns no effect at all (`objects/airship.md`
   * § The bombs). cargo 2's drops share cargo 1's `L_MORT` (0x49B489 →
   * 0x49B693).
   */
  fireBombBurst: { sound: 'E_1000P', volume: 100, pitch: 0x54, jitter: 0x20, place: Place.World },
  /**
   * …and the bomb GOING OFF: its destructor 0x434115 plays index 13,
   * `E_1000P`, at 100 and a pitch of 0x5E + (rand & 0x20) before it spawns
   * its 0x57 (`objects/airship.md` § The bombs); the effect is silent.
   */
  bombBlast: { sound: 'E_1000P', volume: 100, pitch: 0x5e, jitter: 0x20, place: Place.World },
  /**
   * The BIG_GUN firing its 39 LONG RANGE SHELL: the arm plays index **0x23**,
   * `L_ARTIL`, at 100/100 (0x47B483..0x47B499, `weapons/artillery.md` § The
   * fire arm).
   */
  artillery: { sound: 'L_ARTIL', volume: 100, pitch: 100, place: Place.World },
  /**
   * …and the shell GOING OFF: its destructor's tail plays index 13,
   * `E_1000P`, at 100/100 (0x434D5D..0x434D69), after its 0x4E
   * (`weapons/artillery.md` § The six shells); the effect is silent. The GAS
   * SHELL's destructor (0x4344F4) jumps into the same tail after its 0x5E.
   */
  shellBlast: { sound: 'E_1000P', volume: 100, pitch: 100, place: Place.World },
  /**
   * …and the SHOCK SHELL's first: its destructor plays index **0x2E**,
   * `P_BOUNCE`, at 100/100 after its 0x50 (0x434CD1..0x434CDE), then goes on
   * into the same tail for `E_1000P` (`weapons/artillery.md` § The six
   * shells).
   */
  shockBounce: { sound: 'P_BOUNCE', volume: 100, pitch: 100, place: Place.World },
  /**
   * …and the FIRE RAIN SHELL going off: kind 5's destructor arm plays index
   * 13, `E_1000P`, at 100 and a pitch of 0x54 + (rand & 0x20) after its 0x4D
   * (0x4345B9..0x4345CD, `weapons/artillery.md` § The six shells) — the
   * jitter the other shells' shared tail does not have.
   */
  fireRainShellBlast: { sound: 'E_1000P', volume: 100, pitch: 0x54, jitter: 0x20, place: Place.World },
  /**
   * The pig WHISTLING for its SPECIAL OPS airship at the press: `Pig::Fire`'s
   * arm for 57, 0x469554, plays index **0x5C** — `P_WHISTL` — at 100 and 100,
   * no jitter (`objects/airship.md`).
   */
  airliftWhistle: { sound: 'P_WHISTL', volume: 100, pitch: 100, place: Place.World },
  /**
   * …and SQUEALING as the airship lets it go: the cargo-4 arm plays index
   * **0x59** at **0x5A** and **100** (0x49B250..0x49B268), and 89 of
   * `Audio/sfxday.srl` is **`P_SQUEA1`** (`objects/airship.md`).
   */
  airliftSqueal: { sound: 'P_SQUEA1', volume: 90, pitch: 100, place: Place.Point }
}

/** A strike airship's engine: `EN_BIP`, index 0x0A, looping on the vehicle
 * (0x49D001, `objects/airship.md` § The flight), on one of the four kept
 * channels. Its volume and pitch are the flight's own (lib/game/airship.ts). */
export const DRONE = { sound: 'EN_BIP', place: Place.RidingKept, loop: true }

/** A turning gun's motor: `EN_TANK`, index 0x0B, looping on the building
 * (0x43FADC, 0x43FCFB; `objects/buildings.md` § The motor), on one of the
 * eight world channels: its argument 5 is 0xFFFF and not −1. Its volume and
 * pitch are the ramp's own (lib/game/motorRamp.ts). A vehicle's engine and its
 * turret's motor are the same play on the hull (0x49D9B7, 0x49D9F3, 0x49DB50,
 * 0x49DC00, 0x49DE5F; `anim/engine-sound.md` § The play). */
export const MOTOR = { sound: 'EN_TANK', place: Place.Riding, loop: true }

/**
 * Which barrel makes which noise, by skill.
 *
 * The BAZOOKA's is DECODED rather than picked: the per-weapon fire arms hang off
 * one jump table (`0x47cf8c`, indexed by `skill - 6`) and every arm plays a sound
 * the same way, so the whole column can be read off. Skill 29's is
 * `Sound::Play(0x24, 100, 100)` at 0x47ae9d, and index 36 of `Audio/sfxday.srl`
 * is **L_BAZOO**.
 *
 * The rest of the column, read at the same time (`weapons/fire/bazooka.md`):
 * 6 PISTOL 42 `L_PISTOL` (0x47a26f), 7 RIFLE 43 `L_RIFLE` (0x47a32b), 11 SNIPER
 * 43 at pitch **90** (0x47a501), 30 GRENADE LAUNCHER 36 `L_BAZOO` like the
 * bazooka (0x47b143) — each a `Sound::Play(index, 100, pitch)` inside its own
 * arm. 30 is heard when its lob leaves (lib/game/lobs.ts emits `fired`).
 * And two of the bursts, read for #201 (`weapons/fire/burst.md`): 10 HEAVY
 * M-GUN 38 `L_HVYMG` at pitch **85** a round (0x47A6B2), and 14 FLAME THROWER
 * no report a round at all. And for #141: 12 and 13 SHOTGUN 45 `L_SHOTG`
 * once a volley (0x47a7ab, `weapons/fire/shotgun.md`), 15 ROCKET 44 `L_ROC`
 * flat (0x47AA49, `weapons/missiles/fire-arms.md`), and the PILLBOX's 45
 * HEAVY M-GUN 39 `L_MGUN` at pitch **85** a round (0x47B62F,
 * `weapons/emplaced.md`). And for #247: 31 AIRBURST and 32 SUPER AIRBURST,
 * one arm, 41 `L_MORT` at pitch **95** (0x47AF2A, `weapons/cluster.md`).
 * And for #283, the other two bursts (`weapons/fire/burst.md`, "One round,
 * one call"): 8 RIFLE BURST the rifle's 43 `L_RIFLE` flat a round (0x47A41F),
 * and 9 MACHINE GUN the pillbox's 39 `L_MGUN`, but flat, a round (0x47A5BD).
 *
 * **19/20 GRENADE is NOT here, and it is not a gap: a thrown grenade makes no
 * report.** Its fire arm, 0x47B1CA..0x47B2C3, serves 19..22, 24..27 and 33, and
 * plays `Sound::Play` on no path, callee into callee; the 40 `L_MINETR` once
 * read there is 0x47B2F6, in the next arm, the mines' (`weapons/fire/throw-sounds.md`).
 * The throw is heard as the pig instead: its attack line at the press (33
 * sniffs), the grunt and the footsteps of clip 19 (`exert` above,
 * lib/game/heave.ts, lib/game/footsteps.ts). A lob this table does not name
 * makes no report (audio/battleAudio.ts).
 */
export const BARREL_SOUND: Record<
  number,
  | 'pistol'
  | 'rifle'
  | 'rifleBurst'
  | 'sniper'
  | 'machineGun'
  | 'heavyMg'
  | 'shotgun'
  | 'rocket'
  | 'pillboxMg'
  | 'bazooka'
  | 'mortar'
  | 'airburst'
  | 'guided'
  | 'homing'
  | 'jetpack'
  | 'artillery'
  | null
> = {
  6: 'pistol',
  7: 'rifle',
  // 8 and 9, the two bursts with a report a round: 8's arm plays the rifle's
  // own 0x2B at 100/100 (0x47A41F), 9's the pillbox's 0x27 at 100/100
  // (0x47A5BD), each once a round of its burst.
  8: 'rifleBurst',
  9: 'machineGun',
  10: 'heavyMg',
  11: 'sniper',
  // 12 and 13 are one arm, and its one report goes out before the ten
  // pellets: `fired` is one a volley (lib/game/bullets.ts `loose`).
  12: 'shotgun',
  13: 'shotgun',
  // **14 FLAME THROWER makes no report a round**: its arm calls `Sound::Play`
  // nowhere (0x47A951..0x47AA0F), so its rounds are heard as nothing and
  // `BURST_SOUND` carries the gun.
  14: null,
  15: 'rocket',
  16: 'guided',
  28: 'mortar',
  29: 'bazooka',
  30: 'bazooka',
  // 31 AIRBURST and 32 SUPER AIRBURST: one arm, `L_MORT` at 100/95 (0x47AF2A).
  31: 'airburst',
  32: 'airburst',
  34: 'homing',
  // 39, 41, 42, 43 and 44, the BIG_GUN's shells: one arm, `L_ARTIL` at
  // 100/100 (0x47B499); 40's arm is its twin, the same sound (0x47B562).
  39: 'artillery',
  40: 'artillery',
  41: 'artillery',
  42: 'artillery',
  43: 'artillery',
  44: 'artillery',
  // 45, the PILLBOX's HEAVY M-GUN: `L_MGUN` at pitch 85 every round of its
  // eleven (0x47B62F), where it used to borrow the rifle's.
  45: 'pillboxMg',
  // **46, the PILLBOX's FLAME THROWER, makes no report a round either**: its
  // arm (0x47B6B7..0x47B76C) plays no sound at all (`weapons/emplaced.md`),
  // so its seventeen rounds are silent too and its burst's `BURST_SOUND` is
  // all that is heard.
  46: null,
  // 50, the JETPACK's take-off: `L_ROC` at 100/100 (0x47C70A).
  50: 'jetpack'
  // **37 TNT is NOT here: its fire arm plays nothing.** The arm for 37 and 38,
  // 0x47B3B1..0x47B455, calls `Sound::Play` nowhere (the charge's constructor
  // starts its own `BG_GAS`, 0x432471, `effects/fuse.md`); the 35 `L_ARTIL` once
  // read for it is 0x47B499, the BIG_GUN's arm (`weapons/fire/bazooka.md`,
  // `weapons/fire/throw-sounds.md`).
}

/**
 * Which BURST makes a noise of its own, by skill, on the frames its cadence
 * names (`Cadence.noise`, lib/game/projectile.ts) — apart from its rounds'
 * reports, which are `BARREL_SOUND`'s. Only the flame throwers' do, the
 * hand gun's and the pillbox's (0x479D0C: the test is for 14 and 46).
 */
export const BURST_SOUND: Record<number, 'flame'> = {
  14: 'flame',
  46: 'flame'
}

/**
 * A cue with its rolls made, the way the exe makes them at the call site: the
 * jitter goes onto the pitch, the duck comes off the volume.
 *
 * `random` is injectable so a spec can pin it.
 */
export function askOf(cue: Cue, random: () => number = Math.random): Ask {
  const { jitter, duck, ...said } = cue
  const spread = jitter ? Math.floor(random() * (jitter + 1)) : 0
  const off = duck ? Math.floor(random() * (duck + 1)) : 0
  return { ...said, volume: Math.max(0, cue.volume - off), pitch: cue.pitch + spread }
}

/** Play a cue from where its moment happens. */
export const playCue = (ears: Ears, cue: Cue, from: From, random: () => number = Math.random): Sounding =>
  ears.play(askOf(cue, random), from)

/**
 * WHAT THE GROUND SOUNDS LIKE — the tile's terrain type to one of the bank's
 * thirteen `FT_*`, and every row of it is DECODED.
 *
 * The footstep handler is `0x475010`, reached from the clip's own key-frame
 * events (lib/game/footsteps.ts). It takes the pig's tile, masks the type byte
 * with `0x1F` — the same low five bits the swamp test and the material
 * lookup take (lib/game/terrain.ts) — and jumps through a twelve-entry table
 * at `0x4754B8`. Each arm picks a sound and the puff of dust it throws, which
 * is not built here (anim/audio-events.md § The ground, and the twelve-way
 * switch). Type by type: 0 and 1 are grass (sound 14), 2 metal (17), 3 wood
 * (26), 4 and 10 water (25), 7 sand (21), 8 ice (15), 9 snow (22), 11 lava
 * (16), and 5, 6 and anything else fall to the default, stone (23).
 *
 * The shipped maps agree with it type by type, which is the check that matters
 * more than any single arm: MAZE and both training grounds are wall-to-wall
 * type 1 (grass), OASIS and ZULUS are type 7 (sand), ICE is mostly 9 (snow),
 * ICEFLOW carries the only 8s (ice), ISLAND and LAKE are 4 where the water is,
 * and type 6 — the commonest tile in the game — falls through to stone.
 *
 * Type 11 is the odd one: it is the SWAMP bank (lib/game/terrain.ts) and it
 * plays lava. That is what the arm says, and it is heard wherever a pig walks a
 * bank: its run cycle carries the footfalls, where the Scramble carries none.
 */
export const SURFACE_SOUNDS: Readonly<Record<number, string>> = {
  0: 'FT_GRASS',
  1: 'FT_GRASS',
  2: 'FT_METAL',
  3: 'FT_WOOD',
  4: 'FT_WATER',
  7: 'FT_SAND',
  8: 'FT_ICE',
  9: 'FT_SNOW',
  10: 'FT_WATER',
  11: 'FT_LAVA'
}

/** Types 5 and 6 jump straight to it, and so does anything past 11 — and
 * anything at all when the pig's feet are not down (`[pig+0x382] != 1`,
 * 0x4750e0). */
export const SURFACE_DEFAULT = 'FT_STONE'

/**
 * …and the layer UNDER every one of them: the handler plays index **0x15
 * FT_SAND** after it (0x4753fd), at the same pitch but not the same volume —
 * each of the two takes its own `rand() & 15` off the one argument (0x4753AA,
 * 0x4753E6; `anim/audio-events.md`) — unless the event's own arm asks it not
 * to. Two of the seventy-four ids do, 11 and 12,
 * the bare steps of the scramble and the human's turn opening (0x47381F,
 * 0x473842; lib/game/footsteps.ts).
 *
 * So a step on stone is stone over sand and a step on sand is sand twice. It
 * reads as a scuff under the material, which is what a hoof on loose ground
 * is — and if play says otherwise it is one line to drop.
 */
export const STEP_UNDERLAY = 'FT_SAND'

/** WHICH hoof, heard: the handler writes the pitch into the slot it plays with
 * — 100 for a whole-body scuff, 92 for foot 1 and 108 for foot 2 (0x475275,
 * 0x4752f6, 0x475374), so the two feet sit 8% either side of nominal. */
export const FOOT_PITCH: Readonly<Record<number, number>> = { 0: 100, 1: 92, 2: 108 }

/** The volume the dispatcher's arms push — 45 for the loud ids, 30 for the
 * quiet ones — and the spread taken off it, `rand() & 15`. */
export const STEP_VOLUME = { loud: 45, soft: 30 }
export const STEP_DUCK = 15

/** The cue a footfall plays: the ground picks the file, the hoof the pitch. */
export const stepCue = (surface: number, foot: number, soft: boolean): Cue => ({
  sound: SURFACE_SOUNDS[surface] ?? SURFACE_DEFAULT,
  volume: soft ? STEP_VOLUME.soft : STEP_VOLUME.loud,
  pitch: FOOT_PITCH[foot] ?? 100,
  duck: STEP_DUCK,
  // Both calls place it at the pig and leave it there (0x4753C0, 0x4753FF).
  place: Place.Point
})

/** …and the sand under it: the same pitch, and a roll of its own off the same
 * volume (0x4753E6). */
export const underlayCue = (foot: number, soft: boolean): Cue => ({
  ...stepCue(-1, foot, soft),
  sound: STEP_UNDERLAY
})

/** The whole-body scuff under a thud on the landscape (0x4711b3 asks which
 * contact it is): `Pig::Footstep(0, 40, 0, 0)` (0x4711b8), foot 0 at volume 40,
 * the ground's file over the sand like any step. */
export const SCUFF_VOLUME = 40

/** …and the louder one under a PLAIN landing: `Pig::Land` calls the same footstep
 * as `Pig::Footstep(0, 0x3c, 1, 0)` (0x470b19), foot 0 at volume 60. */
export const LAND_SCUFF_VOLUME = 0x3c

export const scuffCues = (surface: number, volume: number = SCUFF_VOLUME): Cue[] => [
  { ...stepCue(surface, 0, false), volume },
  { ...underlayCue(0, false), volume }
]

export interface BattleSounds {
  /** Subscribe this to the battle's bus: a canopy's own landing in the water is heard
   * off its event (audio/battleAudio.ts), and not again here. */
  listen: Emit
  /** Call once per frame with the acting pig's state: every noise of it is
   * that pig's. */
  follow(state: LocomotionState, swimming: boolean): void
  /** Start again on a new pig, without firing anything for the change. */
  reset(): void
}

export function createBattleSounds(ears: Ears): BattleSounds {
  let airborne = false
  let ejected = false
  let wet = false
  let fresh = true
  /** The acting pig came down in the water under a canopy, and was heard: the exe
   * plays the one sound for it (0x471C19, 0x470272). */
  let landedWet = false

  return {
    listen: handling({
      dropLanded: (landing) => {
        const { kind, id } = ears.acting()
        if (landing.wet && kind === ThingKind.Pig && id === landing.pig) landedWet = true
      }
    }),
    reset() {
      fresh = true
      landedWet = false
    },
    follow(state, swimming) {
      const flying = state.airborne !== null
      const thrown = state.airborne?.ejected === true

      if (fresh) {
        // A new pig starts wherever it starts; only CHANGES make a noise.
        fresh = false
      } else {
        if (thrown && !ejected) playCue(ears, BATTLE_SOUNDS.ejected, ears.acting())
        else if (flying && !airborne) playCue(ears, BATTLE_SOUNDS.jump, ears.acting())
        // Coming to rest plays nothing here: a FLYING body settles through
        // 0x471350, which plays nothing, and a plain landing's sound is the
        // engine's `landed` (audio/battleAudio.ts), every pig's and not only this one.
        if (swimming !== wet && !(swimming && landedWet)) playCue(ears, BATTLE_SOUNDS.waded, ears.acting())
      }
      if (swimming) landedWet = false

      airborne = flying
      ejected = thrown
      wet = swimming
    }
  }
}
