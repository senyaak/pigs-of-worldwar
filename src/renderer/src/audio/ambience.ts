// THE BATTLE GOING ON SOMEWHERE ELSE, and the birds over it: the exe's
// ambience routine 0x491B00, run once a battle step (`anim/ambience.md`).
//
// Eight files of the bank, in three families: the two beds `AMB_1D`/`AMB_2D`
// (bank 0 and 1), the large guns `BATT_L1..3` (2..4) and the small guns
// `BATT_S1..3` (5..7). Nothing on the field makes them and nothing announces
// them: the routine keeps three counters on the game object, all −1 when the
// battle is built (0x48F3B4..0x48F3C2), and each step tests ONE of them — the
// first that is due, in the order of `FAMILIES` — tosses that family's coin,
// zeroes it whether the coin fell for it or not (0x491C13, 0x491D21, 0x491E2E),
// and then steps all three by one (0x491E35..0x491E43).
//
// **It counts the BATTLE's steps**, 25 a second (`scale/frame-rate.md`,
// 0x48F02B): whatever does not step the battle — the pause, the battle being
// left — holds the counters where they are, which is the exe's skip of modes
// 7..9 and 17..20 (0x4907BD..0x4907DD, 0x48FCCE..0x48FCF0). The end-of-game
// beat, mode 2, steps, and so does this.
//
// **A play is a point 10000 units from the camera** in a random direction
// (0x44E620 at 0x491B55), so `Sound::Play` gives it the falloff of 10000
// units and the pan of its bearing (audio/ears.ts), both fixed for the
// play's life: a 2D sound is never re-placed (0x43C2D6..0x43C2F5). It takes
// the ring at priority 0 like the rest (0x491C0E, 0x491D1C, 0x491E29).
//
// **Nothing keeps the handle in the exe**, and a play runs to its own end —
// unless the pause opens, which releases every 2D channel for good (0x43A5F0
// at 0x491FB0), or the battle ends, which stops all of them (audio/ears.ts).
// The remake keeps the handles for the first (`silence`).
//
// The rolls are the exe's `rand()` arithmetic on a 15-bit roll, but the roll
// is the wall clock's, not the battle's stream: ambience is not simulation and
// must never touch the lockstep's rng (docs/ai.md).

import { battleSteps } from './battleSteps'
import { Place } from './ears'
import type { Ears, Sounding } from './ears'

/** The exe's `rand()`: a whole number in 0..0x7FFF (0x4AE3E0). */
export type CrtRand = () => number

/** A 15-bit roll off the wall clock. */
const wallRand: CrtRand = () => Math.floor(Math.random() * 0x8000)

/** One family: when its counter is due, the coin it tosses, which of its
 * files a roll picks and how far its pitch spreads. */
export interface Family {
  /** Due once its counter is PAST this many steps (signed, `jle`). */
  due: number
  /** It plays when `rand & odds` is 0. */
  odds: number
  sounds: readonly string[]
  /** Which of `sounds`, off one roll. */
  pick: (roll: number) => number
  /** The pitch is `90 + (rand & spread)`, percent of as recorded. */
  spread: number
}

/**
 * The three families in the order they are tested. `anim/ambience.md` § The
 * three counters:
 *
 * - the beds: past 250 (0x491B0A), 1 in 16 (0x491B2D), `rand & 1`
 *   (0x491BFF..0x491C0D), pitch `& 0xF` (0x491BE9..0x491BF0);
 * - the large guns: past 100 (0x491C1F), 1 in 2 (0x491C32), `2 + rand % 3`
 *   (0x491D05..0x491D1B), pitch `& 0x1F` (0x491CEF..0x491CF6);
 * - the small guns: past 125 (0x491D2D), 1 in 2 (0x491D40), `5 + rand % 3`
 *   (0x491E12..0x491E28), pitch `& 0x1F` (0x491DFC..0x491E03).
 */
export const FAMILIES: readonly Family[] = [
  { due: 250, odds: 0xf, sounds: ['AMB_1D', 'AMB_2D'], pick: (roll) => roll & 1, spread: 0xf },
  { due: 100, odds: 1, sounds: ['BATT_L1', 'BATT_L2', 'BATT_L3'], pick: (roll) => roll % 3, spread: 0x1f },
  { due: 125, odds: 1, sounds: ['BATT_S1', 'BATT_S2', 'BATT_S3'], pick: (roll) => roll % 3, spread: 0x1f }
]

/** Every play's volume is `25 + (rand & 0xF)`, 25..40, the same for all three
 * (0x491BF3..0x491BFB, 0x491CF9..0x491D01, 0x491E06..0x491E0E). */
export const VOLUME_FLOOR = 25
export const VOLUME_SPREAD = 0xf
/** …and every pitch starts at 90 (`add al, 0x5A`). */
export const PITCH_FLOOR = 90
/** How far from the camera the point is (`push 0x2710`, 0x491B50). */
export const AMBIENT_DISTANCE = 10000

/** One play, as it was rolled. What the distance and the bearing make of it
 * is the ears' (`Ears.heard`). */
export interface AmbientPlay {
  /** The battle step it played on, counted from 1 (exe steps, 25 a second). */
  frame: number
  sound: string
  /** The volume asked for, 25..40. */
  rolled: number
  /** Percent of as recorded. */
  pitch: number
  /** The bearing from the camera, less its yaw, in 4096ths. */
  bearing: number
}

export interface Ambience {
  /** The battle has run this many of the ENGINE's steps (`snapshot.step`):
   * every battle step since the last call runs the routine once. */
  update(engineSteps: number): void
  /** Cut every play still sounding: the pause opening. */
  silence(): void
  /** Every play, in order — a spec's only ear. */
  heard(): AmbientPlay[]
}

export function createAmbience(
  ears: Ears,
  parts: {
    /** The exe's `rand()`; the wall clock's unless a spec pins it. */
    rand?: CrtRand
  } = {}
): Ambience {
  const rand = parts.rand ?? wallRand
  const counters = FAMILIES.map(() => -1)
  const plays: AmbientPlay[] = []
  let sounding: Sounding[] = []
  let frame = 0

  const play = (family: Family): void => {
    // The rolls in the exe's own order: the bearing, the pitch, the volume
    // (arguments 3 and 2, pushed right to left), then which file.
    const bearing = rand() & 0xfff
    const pitch = PITCH_FLOOR + (rand() & family.spread)
    const rolled = VOLUME_FLOOR + (rand() & VOLUME_SPREAD)
    const sound = family.sounds[family.pick(rand())]
    plays.push({ frame, sound, rolled, pitch, bearing })
    sounding = sounding.filter((one) => !one.done())
    sounding.push(
      ears.play({ sound, volume: rolled, pitch, place: Place.Point }, { distance: AMBIENT_DISTANCE, bearing })
    )
  }

  const step = (): void => {
    frame++
    const due = counters.findIndex((count, i) => count > FAMILIES[i].due)
    if (due >= 0) {
      if ((rand() & FAMILIES[due].odds) === 0) play(FAMILIES[due])
      counters[due] = 0
    }
    for (let i = 0; i < counters.length; i++) counters[i]++
  }

  return {
    update(engineSteps) {
      const to = battleSteps(engineSteps)
      while (frame < to) step()
    },
    silence() {
      for (const one of sounding) one.stop()
      sounding = []
    },
    heard: () => plays.map((one) => ({ ...one }))
  }
}
