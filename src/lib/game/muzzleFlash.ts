// THE MUZZLE EFFECTS, 7, 8, 9 and 0x0C: what every shot of a gun or a launcher makes at
// its muzzle.
//
// `[exe]` `effects/muzzle.md` (the disasm repo). The last thing the fire routine does is
// make one effect (0x47CD88), and which is the skill's own:
//
// - **7**, the pistol, the rifles and the darts: a streak of small flames along the barrel,
//   three a step for four steps after the shot's own three (0x4885C3, 0x48B3C7);
// - **8**, the machine guns, once a round: the same for a step longer, and with it two
//   smaller flames a step thrown from the muzzle, one up and one down (0x4886E6, 0x48B4B7);
// - **0x0C**, the launchers, the missiles and every mounted gun: 7's streak in large flames
//   (0x488A10, 0x48B76C);
// - **9**, the shotguns, once for all the pellets, and the rocket: four grey puffs on the
//   muzzle, rising, and no direction (0x488B33).
//
// It has no parent: it stays where it was made, along the way it was given, whatever the
// pig, the gun or the tank does after. It rolls nothing as it lays a particle; the shake of
// each is the particle pass's (lib/game/motes.ts).
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { cosWord, sinWord } from './effectTrig'
import type { Pig } from './game'
import type { MoteKind } from './motes'
import { layMote, particleAt, stepSlots } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import type { Random } from './random'
import { ANGLE_UNITS, yawOfHeading } from './targeting'

/** The effect's id. */
export enum MuzzleId {
  Flash = 7,
  Burst = 8,
  Smoke = 9,
  Blast = 0x0c
}

/** Which skill makes which (0x47CD88's four arms; `effects/muzzle.md` § Who makes which). */
const BY_EFFECT: readonly [MuzzleId, readonly number[]][] = [
  [MuzzleId.Flash, [6, 7, 8, 11, 17, 18]],
  [MuzzleId.Burst, [9, 10]],
  [MuzzleId.Smoke, [12, 13, 15]],
  [MuzzleId.Blast, [16, 28, 29, 30, 31, 32, 34, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]]
]
const MUZZLE_OF: ReadonlyMap<number, MuzzleId> = new Map(
  BY_EFFECT.flatMap(([id, skills]) => skills.map((skill): [number, MuzzleId] => [skill, id]))
)

/** The effect a shot of this skill makes, or null for one that makes none: the flame
 * thrower in the hand, a throw, a charge laid, and whatever fires nothing. */
export const muzzleOf = (skill: number): MuzzleId | null => MUZZLE_OF.get(skill) ?? null

/** How many particles each has room for (the count table, 0x487D34..0x488088). */
export const MUZZLE_ROOM: Readonly<Record<MuzzleId, ParticleArray['room']>> = {
  [MuzzleId.Flash]: 15,
  [MuzzleId.Burst]: 35,
  [MuzzleId.Smoke]: 4,
  [MuzzleId.Blast]: 15
}

/** Type 9 (0x486D6D): a small flame of the streak. */
export const STREAK_MOTE: MoteKind = {
  type: 9,
  size: 1,
  growth: -1,
  ageStep: 0x13,
  jitter: 3,
  gravity: 0,
  colour: [16, 16, 16],
  brightness: 0x10
}

/** Type 0x0A (0x486D93): what a machine gun throws up and down, half its life gone at
 * birth (0x486DAE). */
export const SIDE_MOTE: MoteKind = { ...STREAK_MOTE, type: 0x0a, ageStep: 9 }
const SIDE_BIRTH_AGE = 0x32

/** Type 0x0E (0x486DFA): a large flame of the streak. */
export const LARGE_MOTE: MoteKind = { ...STREAK_MOTE, type: 0x0e, size: 4, growth: -4, jitter: 0x0a }

/** Type 0x0B (0x486E20): a grey puff, climbing faster every step. */
export const SMOKE_MOTE: MoteKind = {
  type: 0x0b,
  size: 2,
  growth: 0,
  ageStep: 0x14,
  jitter: 0x0a,
  gravity: -5,
  colour: [16, 16, 16],
  brightness: 0x10
}

/** Where a shot's effect stands and the way it lies: a heading of this engine's, and an
 * elevation in 4096ths, positive up. The round's own, but for a tank's gun on a slope
 * (lib/game/battle/mountedShot.ts). */
export interface Muzzle {
  at: Point
  heading: Pig['heading']
  aim: number
}

/** One of them, up. */
export interface MuzzleFlash extends ParticleArray {
  id: MuzzleId
  /** The way it lies, 128 long: `[+0xB8]`, `[+0xBA]` and `[+0xBC]`, y down. */
  along: Point
}

/** The length the constructor gives a direction (0x487872). */
const REACH = 128
/** 4096 stands for 1. */
const ONE = 0x1000

/**
 * The constructor's direction (0x487780..0x48789A, `effects/coloured-puffs.md`): the
 * cosines and sines at 4096 and made whole, their products too, put to a length of 128 and
 * each part cut toward zero.
 */
export function muzzleDirection({ heading, aim }: Pick<Muzzle, 'heading' | 'aim'>): Point {
  const yaw = yawOfHeading(heading)
  const pitch = Math.round(aim) & (ANGLE_UNITS - 1)
  const flat = cosWord(pitch)
  const x = Math.trunc((cosWord(yaw) * flat) / ONE)
  const up = sinWord(pitch)
  const z = Math.trunc((sinWord(yaw) * flat) / ONE)
  const length = Math.trunc(Math.hypot(x, up, z))
  const word = (part: number): number => Math.trunc((part * REACH) / length) || 0
  return { x: word(x), y: word(-up), z: word(z) }
}

/** The place it is made at, three words (0x47CDDD..0x47CDEB). */
export const muzzleSpot = ({ at }: Pick<Muzzle, 'at'>): Point => ({
  x: Math.trunc(at.x) || 0,
  y: Math.trunc(at.y) || 0,
  z: Math.trunc(at.z) || 0
})

/** `of` over `by`, each part cut toward zero. */
const share = (of: Point, by: number): Point => ({
  x: Math.trunc(of.x / by) || 0,
  y: Math.trunc(of.y / by) || 0,
  z: Math.trunc(of.z / by) || 0
})

const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })

/** Three flames at 0, a sixth and a third of the way along, each going a third of it a step
 * (0x4886A7, 0x488AEE). */
function layStreak(flash: MuzzleFlash, at: Point, kind: MoteKind): void {
  const { along } = flash
  const speed = share(along, 3)
  for (let n = 0; n < 3; n++) {
    const out = share({ x: along.x * n, y: along.y * n, z: along.z * n }, 6)
    layMote(flash, () => particleAt(kind, plus(at, out), speed))
  }
}

/** …and a machine gun's two at the muzzle: the first goes up 16 a step, the second down,
 * both a twelfth of the way along (0x488804..0x4888AC). */
function laySides(flash: MuzzleFlash, at: Point): void {
  const drift = share(flash.along, 12)
  for (const climb of [-16, 16]) {
    const speed = plus(drift, { x: 0, y: climb, z: 0 })
    layMote(flash, () => ({ ...particleAt(SIDE_MOTE, at, speed), age: SIDE_BIRTH_AGE }))
  }
}

/** The streak's three, and the machine gun's two: what Init lays, and the arm again on each
 * of the first steps. */
function layFlames(flash: MuzzleFlash, at: Point): void {
  layStreak(flash, at, flash.id === MuzzleId.Blast ? LARGE_MOTE : STREAK_MOTE)
  if (flash.id === MuzzleId.Burst) laySides(flash, at)
}

/** One as Init leaves it at `at`, not yet stepped. */
export function beginMuzzle(id: MuzzleId, at: Point, along: Point, array: ParticleArray): MuzzleFlash {
  const flash = Object.assign(array, { id, along: { ...along } })
  if (id !== MuzzleId.Smoke) layFlames(flash, at)
  else for (let n = 0; n < MUZZLE_ROOM[id]; n++) layMote(flash, () => particleAt(SMOKE_MOTE, at))
  return flash
}

/** The arm lays more while the counter is under this (0x48B3C7, 0x48B4B7, 0x48B76C). */
const LAYING_TICKS = 6

/** One exe frame, `tick` being the effect's counter after it has gone up: the arm, then
 * every particle's step. */
export function advanceMuzzle(flash: MuzzleFlash, tick: number, at: Point, random: Random): void {
  if (tick < LAYING_TICKS && flash.id !== MuzzleId.Smoke) layFlames(flash, at)
  stepSlots(flash, random)
}
