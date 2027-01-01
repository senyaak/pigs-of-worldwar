// The numbers floating off whatever has just been hurt, or healed.
//
// It is the original's own effect, not a flourish: `Pig::TakeDamage`
// (0x467b5b) and the dummy's (0x48da5c) both call **0x487b90** with the body's
// position and the damage — and they pass it `amount >> 7`, which is the whole
// reason health is worth counting in POINTS (lib/game/health.ts). That
// function makes effect **0x35** and hangs the value on it at `+0xd4`, with a
// style at `+0xd8`; a hit's colour is picked out of a 16-byte record per team at
// 0x4cf1e0. `damage/notes.md`.
//
// So a number is an entry of the battle's one list of effects like the rest
// (lib/game/effectField.ts, `number`), and one the pool KEEPS (0x488E6D): it is never
// the one that goes for want of a slot, and holds one until it is out.
//
// `[exe]` Its Init lays ONE particle, type 0x23, which is the number itself
// (0x488E4F; the draw prints it as digits, 0x489DAF): it climbs 10 a frame, is shaken
// by −10..+9 on every axis (y up), three rolls a frame, and lives a hundred frames, four
// seconds (setter 0x4870F5, 0x48A6D6). The shake's mean is −0.51, so it ends about 950 up
// and has drifted about 50 toward −x and −z. A heal's lays a small heart round it too, every
// sixth of its first sixty frames (0x48B92D).
//
// What is here is in game space (Y-down). How its digits lie on the screen is
// lib/game/numberDigits.ts, and the digits and the hearts are drawn by
// three/damageNumbers.ts.

import type { Effect } from './effects'
import { layMote, particleAt, stepSlots } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Mote, MoteKind } from './motes'
import { TEAM_COLOURS } from './nations'
import type { Point } from './pose'
import type { Random } from './random'

/** Type 0x23, the number (setter 0x4870F5). Its colour, 0x6739 = (25,25,25), is written
 * over by the style's (0x487C19, 0x487C73). Its draw does not use the brightness: it fades
 * by `100 − age` alone (0x489DDE..0x489E06). */
export const NUMBER_MOTE: MoteKind = {
  type: 0x23,
  size: 1,
  growth: 1,
  ageStep: 1,
  jitter: 10,
  gravity: 0,
  colour: [25, 25, 25],
  brightness: 0x40
}

/** Type 5, a heart (setter 0x486CF3): born at no size, twenty frames, its gravity −1, so
 * it climbs the faster the longer it is up. */
export const HEART_MOTE: MoteKind = {
  type: 5,
  size: 0,
  growth: 2,
  ageStep: 5,
  jitter: 3,
  gravity: -1,
  colour: [25, 0, 5],
  brightness: 0x1f
}

/** How far the number climbs a frame, the 0xA its Init passes (0x488E53), and a heart as
 * it is laid (0x48B995). */
export const NUMBER_CLIMB = 10
export const HEART_CLIMB = 5

/** The number's room, itself included: id 0x35's in the count table (0x487D34..0x488088). */
export const NUMBER_ROOM = 10

/** A heart is laid on every sixth frame up to the sixtieth (0x48B933, 0x48B94A), 100 over
 * the number (0x48B973) and −50..+49 from it on x and on z. */
export const HEART_EVERY = 6
export const HEARTS_UNTIL = 60
export const HEART_OVER = 100
export const HEART_SPREAD = 100

/** How many frames the beat after a blow waits for a number: a second. The remake's own,
 * until #1189 says what the exe waits on. */
export const NUMBER_WAIT = 25

/**
 * Which of the two a number is — the exe's own fifth argument to 0x487B90, and
 * the only difference between a hit's number and a heal's.
 *
 * Style 0 builds its colour out of the 16-byte record per team at 0x4CF1E0
 * (0x487c33); style 1 takes the fixed word 0x6405 (0x487c19). Read as r in the
 * high five bits that is (25, 0, 5) of 31, the hearts' own colour.
 */
export type NumberStyle = 'damage' | 'heal'

/** The colour a heal's number is in, the word 0x6405 (0x487C19). */
const HEAL_COLOUR: MoteKind['colour'] = [25, 0, 5]

/** The record everything hurt but a pig has its number in, the first: the dummy and the
 * targets (0x48DA5A, 0x48DAF8), a building (0x43F75D) and a vehicle (0x49A2A5). */
export const NO_PIGS_SKIN = 0

/** The colour a hit's number is in, by the hurt pig's skin: its words' record with each
 * channel cut to five bits (0x487C33..0x487C73). */
const hitColour = (skin: number): MoteKind['colour'] => {
  const [r, g, b] = TEAM_COLOURS[skin]
  return [r >> 3, g >> 3, b >> 3]
}

/** What effect 0x35 carries: its particles, the number first, then a heal's hearts. */
export interface DamageNumber extends ParticleArray {
  /** The damage, in whole points — what the exe puts on the effect. */
  value: number
  style: NumberStyle
}

/** The effect's Init (0x488E4F). */
export function beginNumber(
  at: Point,
  value: number,
  style: NumberStyle,
  skin: number,
  array: ParticleArray
): DamageNumber {
  const kind: MoteKind = { ...NUMBER_MOTE, colour: style === 'heal' ? HEAL_COLOUR : hitColour(skin) }
  layMote(array, () => particleAt(kind, at, { x: 0, y: -NUMBER_CLIMB, z: 0 }))
  return Object.assign(array, { value, style })
}

/** One update, its `frame`-th: a heal's heart, and then the particle pass. */
export function advanceNumber(one: DamageNumber, frame: number, random: Random): void {
  if (one.style === 'heal' && frame <= HEARTS_UNTIL && frame % HEART_EVERY === 0) {
    const [number] = one.slots
    // Rolled ahead of the spawn, which can refuse it (0x48B966, 0x48B980).
    const off = (): number => Math.floor(random() * HEART_SPREAD) - HEART_SPREAD / 2
    const at = { x: number.x + off(), y: number.y - HEART_OVER, z: number.z + off() }
    layMote(one, () => particleAt(HEART_MOTE, at, { x: 0, y: -HEART_CLIMB, z: 0 }))
  }
  stepSlots(one, random)
}

/** One that is up. */
export interface FloatingDamage extends Point, Pick<DamageNumber, 'value' | 'style'> {
  /** Its particle's age: 0 at the hit, `PARTICLE_DEAD` as it goes out. */
  age: Mote['age']
}

export interface DamageNumbers {
  /** Something took `value` points at this spot — or got them back, which is
   * the same number in the exe with one argument changed. `skin` is the hurt pig's
   * (lib/game/nations.ts), and where none is given there is no pig. */
  show(at: Point, value: number, style?: NumberStyle, skin?: number): void
  /** Every one still floating, oldest first. */
  all(): FloatingDamage[]
  /** How many the beat after a blow still waits for — "the last damage"
   * (lib/game/aftermath.ts). */
  live(): number
}

/** The part of the battle's list this needs (lib/game/effectField.ts). */
export interface NumberField {
  number(at: Point, value: number, style: NumberStyle, skin?: number): void
  all(): readonly Effect[]
}

export function createDamageNumbers(field: NumberField): DamageNumbers {
  return {
    show(where, value, style = 'damage', skin = NO_PIGS_SKIN) {
      // It is handed the whole points (0x467B68, 0x46807A). A hit of under one has no number
      // (0x467B4B, 0x48D9B6), and a heal of any has (0x46806E).
      const points = Math.trunc(value)
      if (style === 'heal' ? value > 0 : points > 0) field.number(where, points, style, skin)
    },
    all: () =>
      field.all().flatMap(({ number }) => {
        if (number === null) return []
        const { value, style, slots } = number
        // The draw prints the value for a particle of this type and no other (0x489DAF), and
        // with no place in the memory for its particles it has none.
        const shown = slots.find(({ kind }) => kind.type === NUMBER_MOTE.type)
        return shown === undefined ? [] : [{ x: shown.x, y: shown.y, z: shown.z, value, style, age: shown.age }]
      }),
    live: () => field.all().filter(({ number, frame }) => number !== null && frame < NUMBER_WAIT).length
  }
}
