// The numbers floating off whatever has just been hurt, or healed.
//
// It is the original's own effect, not a flourish: `Pig::TakeDamage`
// (0x467b5b) and the dummy's (0x48da5c) both call **0x487b90** with the body's
// position and the damage — and they pass it `amount >> 7`, which is the whole
// reason health is worth counting in POINTS (lib/game/health.ts). That
// function makes effect **0x35** and hangs the value on it at `+0xd4`, with a
// style at `+0xd8`; a hit's colour is picked out of a 16-byte record per team at
// 0x4cf1e4. `damage/notes.md`.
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
// Not built, and the remake's own instead: its glyphs and their size, and the hearts,
// for which the dashboard draws one standing beside the number (ui/hud/numbers.ts).
// The hearts are laid and rolled all the same, since the stream moves on by them.
//
// Where a number ends up ON SCREEN is a projection and belongs to whatever holds the
// camera; this is what there is, in game space (Y-down).

import type { Effect } from './effects'
import { layMote, particleAt, stepSlots } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Mote, MoteKind } from './motes'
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
 * high five bits that is (25, 0, 5) of 31 — a hot pink-red, which is what play
 * remembers of a heal: "сердечки рядом с цифрами, покрашено всё в розовый цвет".
 */
export type NumberStyle = 'damage' | 'heal'

/** What effect 0x35 carries: its particles, the number first, then a heal's hearts. */
export interface DamageNumber extends ParticleArray {
  /** The damage, in points — what the exe puts on the effect. */
  value: number
  style: NumberStyle
}

/** The effect's Init (0x488E4F). */
export function beginNumber(at: Point, value: number, style: NumberStyle, array: ParticleArray): DamageNumber {
  layMote(array, () => particleAt(NUMBER_MOTE, at, { x: 0, y: -NUMBER_CLIMB, z: 0 }))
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

/** One as a renderer projects it. */
export interface FloatingDamage extends Point, Pick<DamageNumber, 'value' | 'style'> {
  /** Its particle's age: 0 at the hit, `PARTICLE_DEAD` as it goes out. */
  age: Mote['age']
}

export interface DamageNumbers {
  /** Something took `value` points at this spot — or got them back, which is
   * the same number in the exe with one argument changed. */
  show(at: Point, value: number, style?: NumberStyle): void
  /** Every one still floating, oldest first — what a renderer projects. */
  all(): FloatingDamage[]
  /** How many the beat after a blow still waits for — "the last damage"
   * (lib/game/aftermath.ts). */
  live(): number
}

/** The part of the battle's list this needs (lib/game/effectField.ts). */
export interface NumberField {
  number(at: Point, value: number, style: NumberStyle): void
  all(): readonly Effect[]
}

export function createDamageNumbers(field: NumberField): DamageNumbers {
  return {
    show(where, value, style = 'damage') {
      if (value > 0) field.number(where, value, style)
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
