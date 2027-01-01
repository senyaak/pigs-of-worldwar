// The puff a hoof throws — effects 0x27..0x2D, `effects/hoof-puff.md` in the
// disasm repo.
//
// `[exe]` Every call of the footstep routine (0x475010) ends by building one
// effect (0x475421, the parented constructor 0x487620) at the same point the
// step's sound plays from, and the ground's switch picks its id — the third
// register each arm loads (0x4750f9..0x47519f). The id reads no parameter row
// (Init's slot 0x1F, arm 0x4890A6, keeps `[+0xDC]` at −1), so none of the twelve
// stages runs; what it has is the TRAIL cloud Init gives ids 0x1D..0x34
// (0x489228): twenty records for ids 0x27..0x2B and none at all for 0x2C and
// 0x2D. The one particle the arm also spawns has a size of 0 and is not drawn.
//
// So a step on grass, sand, water, snow or ice kicks up twenty little flat
// sprites in the ground's colour, gone in five frames, and a step on stone or the
// lava tile shows nothing — but makes its effect all the same, which stands in the
// list, and holds its slot, for the same five.
//
// On a NIGHT map (moods 2..4) Init fills only the water's id, 0x27 (0x48936c..
// 0x489396). Ids 0x28..0x2B have their records and never the fill, so they roll
// nothing; what they show is whatever the memory held, nothing where it held
// zeroes (`effects/hoof-puff.md`). Here they show nothing: the leftovers are
// senyaak/pigs-of-worldwar#763.
//
// The second register the switch loads (0x0B..0x0D) goes to the controller on a
// LANDING only (0x47549d, gated on argument 3, which every key-frame step passes
// as 0) and is not built here.
//
// The effect is an entry of the battle's list (lib/game/effectField.ts, `hoof`),
// made as the step is heard, and drawn by three/hoofPuffs.ts.
//
// Pure: a surface and a point in, a puff out. The cloud is the stage spawner's
// own kind of record (lib/game/cloud.ts), stepped and drawn by the same laws.

import { spawnCloud } from './cloud'
import type { Cloud, CloudColour, CloudStage } from './cloud'
import type { BattleEvent } from './events'
import type { Point } from './pose'
import type { Random } from './random'

/** What the step event says the hoof landed on: a terrain type. */
export type HoofSurface = Extract<BattleEvent, { kind: 'stepped' }>['surface']

/** An effect id the footstep routine builds, 0x27..0x2D. */
export type HoofPuffId = number

/**
 * Terrain type → effect id, the `edi` column of the routine's twelve-way switch
 * (0x4750f9..0x475193, table 0x4754B8).
 */
export const HOOF_PUFF_OF_TYPE: Readonly<Record<HoofSurface, HoofPuffId>> = {
  0: 0x2a,
  1: 0x28,
  4: 0x27,
  7: 0x29,
  8: 0x2b,
  9: 0x2b,
  10: 0x2a,
  11: 0x2c
}

/** Types 2, 3, 5 and 6, anything past 11, and any step with the feet not down
 * take the default arm: 0x2D (0x475195..0x47519f). */
export const HOOF_PUFF_DEFAULT: HoofPuffId = 0x2d

/** The effect id a step on this surface builds. */
export const hoofPuffOf = (surface: HoofSurface): HoofPuffId =>
  HOOF_PUFF_OF_TYPE[surface] ?? HOOF_PUFF_DEFAULT

/**
 * The colour each id's records wear, five bits a channel, red in bits 10..14
 * (the (id, colour) pairs Init lays on the stack at 0x4892e5..0x48934d).
 *
 * Only the ids with a cloud are here. 0x2C has 0x3D44 and 0x2D 0x0C40 in the
 * same table, and neither ever gets a record to wear it: their entries in the
 * count table 0x4896F4 give no count (0x489276).
 */
export const HOOF_PUFF_COLOURS: Readonly<Record<HoofPuffId, CloudColour>> = {
  0x27: [13, 13, 16],
  0x28: [0, 4, 0],
  0x29: [7, 5, 0],
  0x2a: [10, 8, 3],
  0x2b: [15, 15, 15]
}

/**
 * The cloud, the same for every id: twenty records (0x489268), aimed in the 44°
 * cone at up 1 and out 1 with a gravity of 10 (`0x489740(1, 1, 10, colour, 0, 0)`,
 * 0x48939c..0x48946a), and a size of 2 (0x489475). `at` is 1 because Init fills
 * the records when the effect is built and the first update steps them.
 */
export const HOOF_PUFF_CLOUD: Omit<CloudStage, 'colour'> = {
  at: 1,
  count: 20,
  up: 1,
  out: 1,
  gravity: 10,
  size: 2
}

/** What the age steps a frame, `[+0x76] = 0x14` (0x48946f): five frames, where a
 * stage's cloud has twenty. The effect's one undrawn particle has the same age step
 * (0x4890be), and the effect ends when that does, cloud or none. */
export const HOOF_PUFF_STEP = 20

/** The one id a night map still fills (0x489396). */
const NIGHT_FILLED: HoofPuffId = 0x27

/** One hoof's puff: the effect, and the records it shows, if any. */
export interface HoofPuff {
  id: HoofPuffId
  cloud: Cloud | null
}

/**
 * The puff a step on `surface` throws at `at`. It has no cloud, and rolls nothing, on
 * stone, metal, wood and the lava tile, and at `night` on anything but water. The
 * cloud's records are rolled here, three draws each (0x489890), as Init fills them.
 * `place` asks the memory for them, filled or not (0x489289); with no place there is no
 * cloud either (0x48929E).
 */
export function throwHoofPuff(
  surface: HoofSurface,
  at: Point,
  night: boolean,
  random: Random,
  place: (records: number) => boolean = () => true
): HoofPuff {
  const id = hoofPuffOf(surface)
  const colour = HOOF_PUFF_COLOURS[id]
  if (colour === undefined || !place(HOOF_PUFF_CLOUD.count) || (night && id !== NIGHT_FILLED)) return { id, cloud: null }
  return { id, cloud: { ...spawnCloud({ ...HOOF_PUFF_CLOUD, colour }, at, random), step: HOOF_PUFF_STEP } }
}
