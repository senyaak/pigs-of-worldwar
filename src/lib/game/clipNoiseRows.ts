// WHERE a pig's clips make their own noises: the key-frame rows of event 16 and
// of events 20..66 that play a sound of the clip's own (lib/game/clipNoises.ts says what
// each arm does).
//
// `[exe]` `anim/clip-event-sounds.md` § Which clips carry them, measured over
// the library's 93 records by `anim/clip-event-sounds.js`, which counts a
// clip's rows the way the clip setter does (0x440ED5..0x440F07): row 0 always
// counts, the first later row at phase 0 ends the count, and a clip whose one
// row sits at phase 0 counts none. So clip 80's event 55 and clip 82's event 54
// never fire, and neither clip is here.
//
// Phases are the exe's own, 0..4095 through the clip. A row carrying two of
// these events is two entries at one phase, in the row's own order (clip 56's
// 50 and 48). The events of a row that belong to another family stay with it:
// the footsteps 11 and 12 beside the scramble's scrapes (lib/game/footsteps.ts),
// the pant 25 (lib/game/panting.ts), the draw 45 (lib/game/weaponDraw.ts).
//
// Pure data.

import type { KeyRow } from './keyFrames'

/** The arms of the 74-way switch 0x4736A0 built here, by event id. */
export enum ClipEvent {
  /** 0x473999: a snort, `P_SNORT2`, every time. Of the four clips that carry it,
   * 7, 13, 14 and 28, the doorway's 7 is fired by lib/game/doorRows.ts. */
  NoseSnort = 16,
  /** 0x473A9D: a groan, `P_MOAN`, one in eight. */
  Groan = 20,
  /** 0x473B71: the brush-off's groan, `P_MOAN`, every time. */
  BrushGroan = 21,
  /** 0x473C2A: a sniff, `P_SNIFF`, at the body. */
  Sniff = 23,
  /** 0x473C75: a snort, `P_SNORT1` or `P_SNORT2`. */
  Snort = 24,
  /** 0x473D4A: a tired pig's sigh, `P_BREAT1`. */
  Sigh = 26,
  /** 0x473E62: the hot idle's pant, `P_PANT`. */
  HotPant = 29,
  /** 0x473EB2: the cold idle's shiver, `P_BRRR`. */
  Shiver = 30,
  /** 0x473F0A: a whimper, half the time, one of `P_COWER1..3`. */
  Whimper = 31,
  /** 0x474023: a mutter, half the time, `P_MUTTER`. */
  Mutter = 32,
  /** 0x4741BA: a whoop, `P_WHOHO` or `P_WHOOPE`, and fatigue. */
  Whoop = 36,
  /** 0x4742CD: a hiss from the first ear, `L_FLAME`. */
  EarHiss = 37,
  /** 0x4744B0: a thud on the ground under the body, `I_PICKUP`. */
  GroundThud = 44,
  /** 0x4746CB: a brush at the first hand, `P_BRUSH`. */
  BrushFirst = 47,
  /** 0x474723: a brush at the second hand. */
  BrushSecond = 48,
  /** 0x47477B: a brush at the second hand, dust at both. */
  BrushBoth = 49,
  /** 0x4747D3: a scratch at the first hand, `P_ITCH`. */
  Scratch = 50,
  /** 0x474883: a scrape of sand at the first hand, `FT_SAND`. */
  ScrapeFirst = 52,
  /** 0x4748DB: a scrape of sand at the second hand. */
  ScrapeSecond = 53,
  /** 0x4749D3: a flap at the second hand, `P_FLAP1`. */
  Flap = 56,
  /** 0x474B6F: a clap at the first hand, `P_CLAP`. */
  Clap = 59,
  /** 0x474C11: the trotters rubbed at the first hand, `P_HAND1`. */
  Rub = 60,
  /** 0x474DC5: the body down, `I_PICKUP` on the ground, then a breath. */
  BodyDown = 66
}

export interface ClipNoiseRow extends KeyRow {
  event: ClipEvent
}

const row = (phase: number, event: ClipEvent): ClipNoiseRow => ({ phase, event })

/**
 * Every counted row of these events, clip by clip, clip 7's left out (`node
 * anim/clip-event-sounds.js 16 20 21 23 24 26 29 30 31 32 36 37 44 47 48 49 50
 * 52 53 56 59 60 66`, and `rawClip` for the phases).
 */
export const CLIP_NOISE_ROWS: Readonly<Record<number, readonly ClipNoiseRow[]>> = {
  // 0 run, 3 backwards, 16 punch draw, 18 blade draw: the sigh.
  0: [row(3120, ClipEvent.Sigh)],
  // 1 wounded run, 2 more wounded run: the groan, twice and once a stride.
  1: [row(408, ClipEvent.Groan), row(2244, ClipEvent.Groan)],
  2: [row(1680, ClipEvent.Groan)],
  3: [row(2040, ClipEvent.Sigh)],
  // 11 SCRAMBLE: a scrape at each hand, each beside a bare step.
  11: [row(1024, ClipEvent.ScrapeFirst), row(3072, ClipEvent.ScrapeSecond)],
  // 13 a rifle, a shotgun or a dart gun drawn, 14 the bayonet, the cattle prod, a
  // machine gun or the flame thrower (`anim/draw-clips.py`): the snort. The
  // pistol's 12 has none.
  13: [row(2730, ClipEvent.NoseSnort)],
  14: [row(2457, ClipEvent.NoseSnort)],
  16: [row(2816, ClipEvent.Sigh)],
  18: [row(3900, ClipEvent.Sigh)],
  // 27 STANDING 1, 30 FLASH-HEART: the sigh.
  27: [row(3729, ClipEvent.Sigh)],
  // 28 STANDING 2: the snort (`node anim/key-events.js 28`).
  28: [row(1485, ClipEvent.NoseSnort)],
  // 29 VERY WOUNDED: two groans a pass.
  29: [row(1020, ClipEvent.Groan), row(3060, ClipEvent.Groan)],
  30: [row(3422, ClipEvent.Sigh)],
  // 31 LOOKING AROUND: the mutter.
  31: [row(1273, ClipEvent.Mutter)],
  // 32 LOOKING GORMLESS: three groans a pass.
  32: [row(1072, ClipEvent.Groan), row(2278, ClipEvent.Groan), row(3283, ClipEvent.Groan)],
  // 33 COWERING: three whimpers a pass.
  33: [row(714, ClipEvent.Whimper), row(2040, ClipEvent.Whimper), row(3366, ClipEvent.Whimper)],
  // 34..36, the three BRUSHOFFS.
  34: [
    row(960, ClipEvent.BrushFirst),
    row(1520, ClipEvent.BrushSecond),
    row(2480, ClipEvent.BrushFirst),
    row(2640, ClipEvent.BrushSecond),
    row(3120, ClipEvent.BrushBoth)
  ],
  35: [
    row(339, ClipEvent.BrushGroan),
    row(1469, ClipEvent.BrushGroan),
    row(2599, ClipEvent.Scratch),
    row(2938, ClipEvent.Scratch),
    row(3390, ClipEvent.Scratch)
  ],
  36: [
    row(546, ClipEvent.BrushFirst),
    row(1001, ClipEvent.BrushSecond),
    row(1274, ClipEvent.BrushBoth),
    row(3276, ClipEvent.Mutter)
  ],
  // 37 SNEEZE: four sniffs and a snort (its row at 1040 is event 13, the face).
  37: [
    row(480, ClipEvent.Sniff),
    row(1680, ClipEvent.Snort),
    row(2240, ClipEvent.Sniff),
    row(2800, ClipEvent.Sniff),
    row(3280, ClipEvent.Sniff)
  ],
  // 38 FLYING, 8 frames for ever: a flap every pass.
  38: [row(2048, ClipEvent.Flap)],
  // 39 BOUNCING ON B-HIND, 20 frames for ever: a thud every pass.
  39: [row(204, ClipEvent.GroundThud)],
  // 41..43, the three CELEBRATIONS of the thirteen the winners pick from.
  41: [row(1116, ClipEvent.Whoop), row(3348, ClipEvent.EarHiss)],
  42: [row(2112, ClipEvent.Whoop)],
  43: [row(1800, ClipEvent.Whoop)],
  // 55, a human pig's turn opening: two flaps (its bare steps are footsteps).
  55: [row(1274, ClipEvent.Flap), row(2639, ClipEvent.Flap)],
  // 56, the itch: five scratches and two brushes.
  56: [
    row(680, ClipEvent.Scratch),
    row(1360, ClipEvent.Scratch),
    row(2040, ClipEvent.Scratch),
    row(2040, ClipEvent.BrushSecond),
    row(2720, ClipEvent.Scratch),
    row(3944, ClipEvent.Scratch),
    row(3944, ClipEvent.BrushSecond)
  ],
  // 57..59, three of the land deaths, and 74 drowning.
  57: [row(1008, ClipEvent.Sigh), row(2688, ClipEvent.BodyDown)],
  58: [row(198, ClipEvent.Sigh)],
  59: [row(1140, ClipEvent.Sigh), row(3420, ClipEvent.BodyDown)],
  74: [row(531, ClipEvent.Sigh)],
  // 75 IDLE COLD: two shivers, the sigh, the rub, the mutter.
  75: [
    row(438, ClipEvent.Shiver),
    row(1460, ClipEvent.Sigh),
    row(1679, ClipEvent.Rub),
    row(2701, ClipEvent.Shiver),
    row(3431, ClipEvent.Mutter)
  ],
  // 76 IDLE HOT: the pant, then the fanning flap.
  76: [row(620, ClipEvent.HotPant), row(2542, ClipEvent.Flap)],
  // 78, HEALING HANDS' attack clip: the clap.
  78: [row(220, ClipEvent.Clap)]
}

/** What a clip's rows of these events are, or nothing at all. */
export const clipNoiseRowsOf = (clip: number | null): readonly ClipNoiseRow[] =>
  clip === null ? [] : (CLIP_NOISE_ROWS[clip] ?? [])
