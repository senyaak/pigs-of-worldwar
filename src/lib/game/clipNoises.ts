// A PIG'S CLIPS MAKE THEIR OWN NOISES: the groans, sniffs, sighs, shivers,
// whimpers, mutters, whoops, brushes, scratches, scrapes, flaps and claps that
// key-frame events 16 and 20..66 play (lib/game/clipNoiseRows.ts says on which clips
// and frames).
//
// `[exe]` `anim/clip-event-sounds.md` § The arms: each event's arm of the
// 74-way switch 0x4736A0 calls the puff emitter 0x4754F0 for the point its
// sound plays at, and lets a puff go there or not, then plays one sound of the
// bank at a volume and a pitch, both in percent. In the order every arm takes
// them (0x473AE2..0x473AFD, and each arm alike): any gate the arm has, the
// pitch's draw, the volume's draw, then a draw that picks between two sounds.
//
// The points, the emitter's first argument (§ How an arm places its sound):
//
// - the SNOUT with the cold-mood puff, `0x4754F0(0, 0, 5)` — on a cold, night,
//   ominous or sunrise map, for a pig not hidden, a grey breath at the snout,
//   and the sound there; else nothing, and the sound at the body's own point
//   (lib/game/snoutBreath.ts);
// - the EARS, `0x4754F0(2, 0, 1)`: the first ear, and the grey puff 0x10
//   always;
// - the HANDS, `0x4754F0(3, n, 2)`: the first, the second or both, and a dust
//   puff, effect 0x26, at each made (`dusted`);
// - the GROUND under the body, `Map::SampleHeight` 0x4A5140 at the body's x
//   and z (0x474506, 0x474DD5), with no emitter;
// - the BODY's own point, with no emitter (event 23, 0x473C2A).
//
// Every random term is the exe's one `rand`, the LCG 0x4AE3E0 — the battle's
// own stream here, `roll`, drawn in that order and only where the arm draws.
// Event 36 writes the battle as well (fatigue + 8, 0x474243), so its chance
// cannot be presentation's.
//
// The sound goes on the bus as the bank's own index (`ClipNoise`), at the point
// the arm put it: a 2D sound on the ring, placed once (`Sound::Play` with
// arguments 4..8 nought, `anim/sound-placement.md`). Which file that index is
// is the renderer's (audio/clipNoiseSounds.ts).
//
// The ground thud's effect 0x1E (events 44 and 66, 0x47457A, 0x474E45) is the
// ring of dust a plain landing raises: the same spawner 0x487620 with the same
// id and arguments as `Pig::Land`'s 0x470AE9 (`parachute/object-landing.md`).
// It goes on the bus as `thudDust`, after the thud, as the exe orders them.
//
// Pure, like the rest of lib/game: clips, the pose and the battle's stream in,
// events out.

import type { Anim } from './anim'
import { ClipEvent, clipNoiseRowsOf } from './clipNoiseRows'
import type { ClipNoiseRow } from './clipNoiseRows'
import type { ClipTiming } from './clips'
import { EARS, HANDS, bodyPoint, emitterAt, emitterYaw } from './emitter'
import type { EmitterPoint } from './emitter'
import type { Emit } from './events'
import { exert } from './exertion'
import type { Pig } from './game'
import { puffDrift } from './hurtPuff'
import type { Roll } from './idlePick'
import { createKeyCursor } from './keyFrames'
import { pantVolume } from './panting'
import type { Point } from './pose'
import { breatheAtSnout } from './snoutBreath'
import type { BreathParts } from './snoutBreath'
import { yawOfHeading } from './targeting'

/** The sounds these arms play, by their index in `Audio/sfxday.srl`, the number
 * the exe passes `Sound::Play`. */
export enum ClipNoise {
  Sand = 21,
  Thud = 30,
  Flame = 37,
  Breath = 47,
  Brrr = 49,
  Brush = 50,
  Clap = 55,
  Cower1 = 57,
  Cower2 = 58,
  Cower3 = 59,
  Flap = 65,
  Hand = 66,
  Itch = 70,
  Moan = 77,
  Mutter = 78,
  Pant = 80,
  Sniff = 86,
  Snort1 = 87,
  Snort2 = 88,
  WhooHoo = 93,
  Whoopee = 94
}

/** A spread the arm rolls: `base + (rand & mask)`. */
interface Spread {
  base: number
  mask: number
}

/** The volumes and pitches of `anim/clip-event-sounds.md` § The arms, by arm. */
export const SPREADS = {
  /** 16: volume `0x28 + (rand & 0xF)`, pitch `0x5A + (rand & 0x1F)`
   * (0x473DF5..0x473E43, `anim/moment-sounds.md` § Going in and coming out). */
  noseSnort: { volume: { base: 40, mask: 15 }, pitch: { base: 90, mask: 31 } },
  /** 20: volume `0x19 + (rand & 7)`, pitch `0x64 + (rand & 3)` (0x473AE2..0x473AFA). */
  groan: { volume: { base: 25, mask: 7 }, pitch: { base: 100, mask: 3 } },
  /** 23: volume `0x14 + (rand & 0xF)`, pitch `0x5A + (rand & 0x1F)` (0x473C3E..0x473C56). */
  sniff: { volume: { base: 20, mask: 15 }, pitch: { base: 90, mask: 31 } },
  /** 24: volume `0x28 + (rand & 0xF)`, pitch `0x5A + (rand & 0x1F)` (0x473CA0..0x473CB2). */
  snort: { volume: { base: 40, mask: 15 }, pitch: { base: 90, mask: 31 } },
  /** 26: pitch `0x5F + (rand & 0xF)` (0x473D9E..0x473DAB). */
  sigh: { pitch: { base: 95, mask: 15 } },
  /** 30: pitch `0x62 + (rand & 7)` (0x473EDD..0x473EEA). */
  shiver: { pitch: { base: 98, mask: 7 } },
  /** 31: volume `0x14 + (rand & 0xF)`, pitch `0x5F + (rand & 0x1F)` (0x473F56..0x473F6E). */
  whimper: { volume: { base: 20, mask: 15 }, pitch: { base: 95, mask: 31 } },
  /** 32: volume `0x28 + (rand & 0xF)`, pitch `0x5F + (rand & 0x1F)` (0x47405B..0x474073). */
  mutter: { volume: { base: 40, mask: 15 }, pitch: { base: 95, mask: 31 } },
  /** 36: volume `0x14 + (rand & 0xF)`, pitch `0x5F + (rand & 0xF)` (0x474216..0x474228). */
  whoop: { volume: { base: 20, mask: 15 }, pitch: { base: 95, mask: 15 } },
  /** 37: volume `0x14 + (rand & 0xF)`, pitch `0x73 + (rand & 0x1F)` (0x4742F8..0x474310). */
  earHiss: { volume: { base: 20, mask: 15 }, pitch: { base: 115, mask: 31 } },
  /** 44 and 66's thud: pitch `0x5F + (rand & 0x1F)` (0x474520..0x47452D, 0x474DEF..0x474DFC). */
  thud: { pitch: { base: 95, mask: 31 } },
  /** 47..50, 59, 60: pitch `0x5F + (rand & 0xF)` (0x4746F6..0x474703 and alike). */
  hand: { pitch: { base: 95, mask: 15 } },
  /** 52, 53: pitch `0x78 + (rand & 0xF)` (0x4748AE..0x4748BB). */
  scrape: { pitch: { base: 120, mask: 15 } },
  /** 56: pitch `0x63 + (rand & 3)` (0x4749FE..0x474A0B). */
  flap: { pitch: { base: 99, mask: 3 } },
  /** 66's breath: volume `0x28 + (rand & 0xF)`, pitch `0x5A + (rand & 0x1F)` (0x474E7D..0x474E95). */
  bodyBreath: { volume: { base: 40, mask: 15 }, pitch: { base: 90, mask: 31 } }
} satisfies Record<string, { volume?: Spread; pitch: Spread }>

/** The arms' fixed volumes. */
export const VOLUMES = {
  /** 21 at 0x1E, pitch 0x64 (0x473BA2..0x473BA4). */
  brushGroan: 30,
  /** 29 at 0x1E, pitch 0x64 (0x473E93..0x473E95). */
  hotPant: 30,
  /** 30 at 0x1E (0x473EED). */
  shiver: 30,
  /** 44 and 66's thud at 0x32 (0x474530, 0x474DFF). */
  thud: 50,
  /** 47..51 and 60 at 0x64 (0x474706 and alike). */
  hand: 100,
  /** 52, 53 at 0x3C (0x4748BE). */
  scrape: 60,
  /** 56 at 0x14 (0x474A0E). */
  flap: 20,
  /** 59 at 0x64 for clip 0x4E, else 0x32 (0x474BB3, 0x474BF4). */
  clap: 100,
  clapElsewhere: 50
} as const

/** The fixed pitch of 21 and 29 (0x473BA2, 0x473E93). */
export const PITCH_FLAT = 100

/** Event 20's "always": the primary clip in 0x22..0x24, the brush-offs, or in
 * 0x39..0x49, the death clips (0x473AB4..0x473ACC). No clip of either range
 * carries event 20, so every groan is the chance (`anim/clip-event-sounds.md`). */
export const groansAlways = (clip: number | null): boolean =>
  clip !== null && ((clip >= 0x22 && clip <= 0x24) || (clip >= 0x39 && clip <= 0x49))

/** 20's chance, one in eight: `rand & 7` (0x473B19..0x473B20). */
export const GROAN_MASK = 7

/** 31's whimper, after its coin: `rand & 7`, 0 the second, 1 the third, the
 * rest the first (0x473F2E..0x473F40). */
export const whimperOf = (draw: number): ClipNoise => {
  const pick = draw & 7
  return pick === 0 ? ClipNoise.Cower2 : pick === 1 ? ClipNoise.Cower3 : ClipNoise.Cower1
}

/** The healing hands' attack clip, 0x4E, at whose clap the volume is full
 * (0x474B86). */
export const HEAL_CLIP = 0x4e

/** The fatigue a whoop adds (0x474243). */
export const WHOOP_EXERTION = 8

/** 36's chance at the end of the game, one in four: `rand & 3` (0x4741DE..0x4741E5). */
export const WHOOP_MASK = 3

/** Which of `Game::Mode`'s states the whoop asks about (0x4741BA..0x4741DC). */
export interface WhoopModes {
  /** Mode 15, WATCHING DYING PIG: no whoop at all (0x4741C8). */
  watchingDying: () => boolean
  /** Mode 2, END OF GAME: a whoop one pass in four (0x4741DC). */
  ending: () => boolean
}

/** What the arms need of the battle. */
export interface ClipNoiseParts extends BreathParts, WhoopModes {
  /** What each pig wears now: events 20 and 59 read the primary clip. */
  anim: Anim
  /** A draw of the battle's stream, 0..0x7FFF (lib/game/random.ts). */
  roll: Roll
  /** The ground's height under a point, `Map::SampleHeight` 0x4A5140. */
  ground: (x: number, z: number) => number
}

/** Event 16's arm, whichever clip carried it: the breath at the snout, the
 * pitch's draw, the volume's, and `P_SNORT2` where the emitter put it
 * (0x473999..0x4739BA, then 0x473DEB..0x473E49). */
export function snort(parts: BreathParts & { roll: Roll }, pig: Pig, emit: Emit): void {
  const at = breatheAtSnout(parts, pig, emit)
  const { noseSnort } = SPREADS
  const pitch = noseSnort.pitch.base + (parts.roll() & noseSnort.pitch.mask)
  const volume = noseSnort.volume.base + (parts.roll() & noseSnort.volume.mask)
  emit({ kind: 'clipNoise', pig: pig.id, noise: ClipNoise.Snort2, volume, pitch, at })
}

/** Which of the emitter's two points it makes: its second argument. */
enum Pick {
  First = 0,
  Second = 1,
  Both = 2
}

/** One arm of the switch, whichever row fired it. */
export function fireClipNoise(parts: ClipNoiseParts, pig: Pig, event: ClipEvent, emit: Emit): void {
  const { anim, roll } = parts
  const spread = ({ base, mask }: Spread): number => base + (roll() & mask)
  const play = (noise: ClipNoise, volume: number, pitch: number, at: Point): void =>
    emit({ kind: 'clipNoise', pig: pig.id, noise, volume, pitch, at })
  const snout = (): Point => breatheAtSnout(parts, pig, emit)
  const yaw = (point: EmitterPoint): Point => puffDrift(emitterYaw(yawOfHeading(pig.heading), point.add))
  /** `0x4754F0(3, pick, 2)`: the dust at each hand made, and both points —
   * the body's own for a hand not made (0x47555D..0x4755C1). */
  const hands = (pick: Pick): [Point, Point] => {
    const points: [Point, Point] = [bodyPoint(pig), bodyPoint(pig)]
    HANDS.forEach((hand, i) => {
      if (pick !== Pick.Both && pick !== i) return
      points[i] = emitterAt(parts.pose, pig, hand)
      emit({ kind: 'dusted', pig: pig.id, at: points[i], drift: yaw(hand) })
    })
    return points
  }
  const ground = (): Point => {
    const { x, z } = pig.position
    return { x, y: parts.ground(x, z), z }
  }
  /** Events 44 and 66: I_PICKUP on the ground under the body, then the landing's
   * ring of dust there (0x474534 then 0x47457A; 0x474E03 then 0x474E45). */
  const thud = (): void => {
    const at = ground()
    play(ClipNoise.Thud, VOLUMES.thud, spread(SPREADS.thud.pitch), at)
    emit({ kind: 'thudDust', pig: pig.id, at })
  }
  /** The arms at a hand: the dust, then the pitch's draw (0x4746DD..0x474703). */
  const handNoise = (noise: ClipNoise, pick: Pick, at: (points: [Point, Point]) => Point, volume: number): void => {
    const point = at(hands(pick))
    play(noise, volume, spread(SPREADS.hand.pitch), point)
  }
  const first = (points: [Point, Point]): Point => points[0]
  const second = (points: [Point, Point]): Point => points[1]

  switch (event) {
    case ClipEvent.NoseSnort:
      snort(parts, pig, emit)
      return
    case ClipEvent.Groan: {
      const at = snout()
      if (!groansAlways(anim.wornBy(pig).index) && (roll() & GROAN_MASK) !== 0) return
      const pitch = spread(SPREADS.groan.pitch)
      play(ClipNoise.Moan, spread(SPREADS.groan.volume), pitch, at)
      return
    }
    case ClipEvent.BrushGroan:
      play(ClipNoise.Moan, VOLUMES.brushGroan, PITCH_FLAT, snout())
      return
    case ClipEvent.Sniff: {
      const pitch = spread(SPREADS.sniff.pitch)
      play(ClipNoise.Sniff, spread(SPREADS.sniff.volume), pitch, bodyPoint(pig))
      return
    }
    case ClipEvent.Snort: {
      const at = snout()
      const pitch = spread(SPREADS.snort.pitch)
      const volume = spread(SPREADS.snort.volume)
      play((roll() & 1) !== 0 ? ClipNoise.Snort2 : ClipNoise.Snort1, volume, pitch, at)
      return
    }
    case ClipEvent.Sigh: {
      const at = snout()
      const volume = pantVolume(pig.exertion)
      if (volume === null) return
      play(ClipNoise.Breath, volume, spread(SPREADS.sigh.pitch), at)
      return
    }
    case ClipEvent.HotPant:
      play(ClipNoise.Pant, VOLUMES.hotPant, PITCH_FLAT, snout())
      return
    case ClipEvent.Shiver: {
      const at = snout()
      play(ClipNoise.Brrr, VOLUMES.shiver, spread(SPREADS.shiver.pitch), at)
      return
    }
    case ClipEvent.Whimper: {
      const at = snout()
      if ((roll() & 1) !== 0) return
      const noise = whimperOf(roll())
      const pitch = spread(SPREADS.whimper.pitch)
      play(noise, spread(SPREADS.whimper.volume), pitch, at)
      return
    }
    case ClipEvent.Mutter: {
      if ((roll() & 1) !== 0) return
      const at = snout()
      const pitch = spread(SPREADS.mutter.pitch)
      play(ClipNoise.Mutter, spread(SPREADS.mutter.volume), pitch, at)
      return
    }
    case ClipEvent.Whoop: {
      if (parts.watchingDying()) return
      if (parts.ending() && (roll() & WHOOP_MASK) !== 0) return
      const at = snout()
      const pitch = spread(SPREADS.whoop.pitch)
      const volume = spread(SPREADS.whoop.volume)
      play((roll() & 1) !== 0 ? ClipNoise.Whoopee : ClipNoise.WhooHoo, volume, pitch, at)
      exert(pig, WHOOP_EXERTION)
      return
    }
    case ClipEvent.EarHiss: {
      // `0x4754F0(2, 0, 1)`: the first ear, and 0x10 whatever the map.
      const [ear] = EARS
      const at = emitterAt(parts.pose, pig, ear)
      emit({ kind: 'breathed', pig: pig.id, at, drift: yaw(ear) })
      const pitch = spread(SPREADS.earHiss.pitch)
      play(ClipNoise.Flame, spread(SPREADS.earHiss.volume), pitch, at)
      return
    }
    case ClipEvent.GroundThud:
      thud()
      return
    case ClipEvent.BrushFirst:
      handNoise(ClipNoise.Brush, Pick.First, first, VOLUMES.hand)
      return
    case ClipEvent.BrushSecond:
      handNoise(ClipNoise.Brush, Pick.Second, second, VOLUMES.hand)
      return
    case ClipEvent.BrushBoth:
      handNoise(ClipNoise.Brush, Pick.Both, second, VOLUMES.hand)
      return
    case ClipEvent.Scratch:
      handNoise(ClipNoise.Itch, Pick.First, first, VOLUMES.hand)
      return
    case ClipEvent.ScrapeFirst:
    case ClipEvent.ScrapeSecond: {
      const pick = event === ClipEvent.ScrapeFirst ? Pick.First : Pick.Second
      const at = hands(pick)[pick]
      play(ClipNoise.Sand, VOLUMES.scrape, spread(SPREADS.scrape.pitch), at)
      return
    }
    case ClipEvent.Flap: {
      const at = second(hands(Pick.Second))
      play(ClipNoise.Flap, VOLUMES.flap, spread(SPREADS.flap.pitch), at)
      return
    }
    case ClipEvent.Clap: {
      const volume = anim.wornBy(pig).index === HEAL_CLIP ? VOLUMES.clap : VOLUMES.clapElsewhere
      handNoise(ClipNoise.Clap, Pick.First, first, volume)
      return
    }
    case ClipEvent.Rub:
      handNoise(ClipNoise.Hand, Pick.First, first, VOLUMES.hand)
      return
    case ClipEvent.BodyDown: {
      thud()
      const at = snout()
      const pitch = spread(SPREADS.bodyBreath.pitch)
      play(ClipNoise.Breath, spread(SPREADS.bodyBreath.volume), pitch, at)
      return
    }
  }
}

export interface ClipNoises {
  /** Advance every pig's cursor and play what its clip crossed. Once a frame,
   * AFTER the clips have been burned down (lib/game/anim.ts). */
  update(): void
}

interface Parts extends ClipNoiseParts {
  pigs: () => Pig[]
  clips: ClipTiming[]
}

export function createClipNoises(parts: Parts, emit: Emit): ClipNoises {
  const cursor = createKeyCursor<ClipNoiseRow>(parts.anim, parts.clips, clipNoiseRowsOf)
  return {
    update() {
      for (const pig of parts.pigs()) for (const row of cursor.crossed(pig)) fireClipNoise(parts, pig, row.event, emit)
    }
  }
}
