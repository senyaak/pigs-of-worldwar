// THE ANIMALS — the FISH, BYRD2, BEE and BUTTFLY of the name table, one class
// in the exe: what one of them is, how it is born, which of the battle's start
// makes, and which model the draw shows for it.
//
// Read in `objects/animals.md` (the disasm repo): the constructor 0x4385F0, the
// draw 0x45E110, and `StartGame` 0x496850's ten rounds (0x496A19..0x496BAF,
// `turns/pregame-card.md` § PLAY THIS LEVEL). Each species' frame is a module
// of its own: lib/game/birdFlight.ts, lib/game/hoverFlight.ts (the bee and the
// butterfly, with what they go to in lib/game/animalSeek.ts) and
// lib/game/fishLeap.ts; lib/game/animalFlock.ts holds them in the battle.
//
// Units: x and z the exe's own, whole; y game space, Y-down. **A height over
// the ground is the exe's world units, whole**, as the ambient airship's is
// (lib/game/ambientAirship.ts): the remake keeps the ground at the PMG's own
// height where the exe doubles it (lib/game/terrain.ts, `HEIGHT_SCALE`), and an
// animal is drawn at the exe's own size, so its gap over the ground is kept in
// the units of the thing it moves and not halved. Angles 4096ths.
//
// Pure. The exe's `rand()` is handed in as `Rand`, drawn in the exe's order.

import type { Rand } from './ambientAirship'
import { ANGLE_UNITS } from './targeting'

/** `[obj+0x80]`, the kind less 0x17E (0x43869D..0x4386A9). */
export enum Species {
  Fish = 0,
  Bird = 1,
  Bee = 2,
  Butterfly = 3
}

/** The name table's rows (`objects/name-table.md` 382..385, and the second
 * models 0x4B, 0x4C, 0x4D): what `[obj+0x34]` holds. */
export enum KIND {
  FISH = 0x17e,
  BYRD2 = 0x17f,
  BEE = 0x180,
  BUTTFLY = 0x181,
  BYRD21 = 0x4b,
  BYRD22 = 0x4c,
  BUTTFLY1 = 0x4d
}

/** The model each kind is named by in a map's MAD. */
const MODEL_NAMES: Readonly<Record<KIND, string>> = {
  [KIND.FISH]: 'FISH',
  [KIND.BYRD2]: 'BYRD2',
  [KIND.BEE]: 'BEE',
  [KIND.BUTTFLY]: 'BUTTFLY',
  [KIND.BYRD21]: 'BYRD21',
  [KIND.BYRD22]: 'BYRD22',
  [KIND.BUTTFLY1]: 'BUTTFLY1'
}

/** Every model an animal can be drawn with: the art loads them though no map
 * record places them (lib/game/ammo.ts, `SPAWNED_MODELS`). BYRD22 is among them
 * only for the patch (`drawnModel`). */
export const ANIMAL_MODELS: readonly string[] = Object.values(MODEL_NAMES)

/** A target: `((rand % 0x30) − 0x18) << 9` on x and then z, a 512 grid over
 * [−12288, 11776] (0x43871E..0x438752, and the bird's every next one,
 * 0x438A3F..0x438A72). */
export const TARGET_CELLS = 0x30
export const TARGET_BIAS = 0x18
export const TARGET_SHIFT = 9

/** What the battle's start makes: ten rounds (0x496A27, the loop's `jne` at
 * 0x496BAF). */
export const START_ROUNDS = 10
/** A round's point is on the edge `±0x3700` on one axis (0x496A43..0x496A48)… */
export const START_EDGE = 0x3700
/** …and `rand % 0x7BFE − 0x3DFF` on the other (0x496A55..0x496A5E). */
export const START_SPAN = 0x7bfe
export const START_SPAN_BIAS = 0x3dff
/** …at `0x200 + (rand & 0x1FF)` over the map's ceiling `[[0x537FA0]+0x30]`
 * (0x496A92..0x496AAE), the highest ground (`TerrainQuery.peak`). */
export const START_HEIGHT = 0x200
export const START_HEIGHT_MASK = 0x1ff

/** A thing an animal goes to (lib/game/animalSeek.ts), named so it survives a
 * trip through the snapshot: `pig:<id>` or `object:<id>`. */
export type ThingKey = string

/** The turn the draw gives it: the last of its 3×3's builders, the birth's
 * 0x4A95A0 `Rx(x)·Ry(y)·Rz(z)` or the update's slot +0x4C 0x4A9660
 * `Ry(y)·Rx(x)·Rz(z)` (`movement/turned-bodies.md`). Each angle 4096ths, the
 * exe's own sense. */
export interface AnimalTurn {
  /** Which builder made it. */
  order: 'xyz' | 'yxz'
  y: number
  x: number
  z: number
}

/** One animal. */
export interface Animal {
  /** Its place on the animal list, the order the battle made them in. */
  id: number
  species: Species
  /** `[obj+0x34]`: the kind, which a bird's and a butterfly's wings rewrite. */
  kind: KIND
  /** The body's point: x and z whole, y game space. */
  x: number
  y: number
  z: number
  /** `[obj+0x88]`, the way it flies, forward `(cos a, sin a)`. */
  yaw: number
  /** `[obj+0x90]`, a bird's frames off course. */
  turning: number
  /** `[obj+0x8C]`: a bird's bank, a leaping fish's tumble rate. */
  bank: number
  /** `[obj+0x84]`, a leaping fish's tumble. */
  tumble: number
  /** `[obj+0x9C]`, a bird's wing count. */
  wings: number
  /** `[obj+0x9E..0xA2]`, where it is going: x and z whole, y game space. */
  target: { x: number; y: number; z: number }
  /** `[obj+0x96]`, the height a bee or a butterfly flies at, game space. */
  height: number
  /** `[obj+0xA8]`, the thing it follows, or null. */
  follows: ThingKey | null
  /** `[obj+0x30]`: whether it is drawn. */
  drawn: boolean
  /** `[obj+0xAC]`: a fish in the air. */
  aloft: boolean
  /** `[obj+0xAD]`, the leap point a fish is using. */
  point: number
  /** A leaping fish's body's velocity, a frame, game space. */
  velocity: { x: number; y: number; z: number }
  turn: AnimalTurn
}

/**
 * Whether a map's record is a FISH: never drawn where it stands. The first two
 * are fish hidden in the water (0x438845) and the rest no object at all, only
 * the points they leap from (0x4A5A87..0x4A5B31, `objects/animals.md` § Where
 * an animal comes from).
 */
export const isFishRecord = (name: string): boolean => name.toUpperCase() === MODEL_NAMES[KIND.FISH]

/** A random target on the constructor's grid. */
export const targetCell = (rand: Rand): number => ((rand() % TARGET_CELLS) - TARGET_BIAS) << TARGET_SHIFT

/**
 * The constructor 0x4385F0 (to 0x438893): `kind` at `at` (game space), turned
 * `yaw`. A bird, a bee or a butterfly takes its first target, x then z on the
 * grid and y its own start (0x43871E..0x438752); a FISH is hidden and in the
 * water (0x438845, 0x438848), its point the leap point the caller adds. The
 * birth's turn is `0x4A95A0(0, (yaw − 0x400) & 0xFFF, 0)` (0x43886E).
 */
export function makeAnimal(
  id: Animal['id'],
  kind: KIND,
  at: { x: number; y: number; z: number },
  yaw: Animal['yaw'],
  rand: Rand
): Animal {
  const species = (kind - KIND.FISH) as Species
  const animal: Animal = {
    id,
    species,
    kind,
    x: at.x,
    y: at.y,
    z: at.z,
    yaw,
    turning: 0,
    bank: 0,
    tumble: 0,
    wings: 0,
    target: { x: 0, y: at.y, z: 0 },
    height: at.y,
    follows: null,
    drawn: true,
    aloft: true,
    point: 0,
    velocity: { x: 0, y: 0, z: 0 },
    turn: { order: 'xyz', x: 0, y: (yaw - 0x400) & (ANGLE_UNITS - 1), z: 0 }
  }
  if (species !== Species.Fish) {
    animal.target.x = targetCell(rand)
    animal.target.z = targetCell(rand)
  } else {
    animal.drawn = false
    animal.aloft = false
  }
  return animal
}

/** What the battle's start knows of its map. */
export interface StartGround {
  /** The map's highest ground, game Y-down (`TerrainQuery.peak`). */
  ceiling: number
  /** The training ground, `[0x5207A8]` (0x496AF1). */
  training: boolean
  /** The mood's `[game+0x328]` is set, a cold map (lib/game/sky.ts,
   * `idleColdFor`; 0x496B06). */
  cold: boolean
  /** The battle is played between machines, `[game+0x320]` (0x496A19): it
   * gets none. */
  networkGame: boolean
}

/**
 * `StartGame`'s animals (0x496A19..0x496BAF): ten rounds, each at a point of
 * its own on the map's edge — the coin picks the axis, the other coin the
 * sign, the place along it `rand % 0x7BFE − 0x3DFF` — `0x200 + (rand & 0x1FF)`
 * over the highest ground, yaw 0: a BYRD2, and off the training ground and on a
 * map that is not cold a BEE and a BUTTFLY. In the order made, ids from
 * `first`.
 */
export function startAnimals(ground: StartGround, first: number, rand: Rand): Animal[] {
  if (ground.networkGame) return []
  const made: Animal[] = []
  const sign = (): number => ((rand() & 1) === 0 ? START_EDGE : -START_EDGE)
  const along = (): number => (rand() % START_SPAN) - START_SPAN_BIAS
  for (let round = 0; round < START_ROUNDS; round++) {
    let x: number
    let z: number
    if ((rand() & 1) === 0) {
      x = sign()
      z = along()
    } else {
      x = along()
      z = sign()
    }
    const y = ground.ceiling - (START_HEIGHT + (rand() & START_HEIGHT_MASK))
    const at = { x, y, z }
    made.push(makeAnimal(first + made.length, KIND.BYRD2, at, 0, rand))
    if (ground.training || ground.cold) continue
    made.push(makeAnimal(first + made.length, KIND.BEE, at, 0, rand))
    made.push(makeAnimal(first + made.length, KIND.BUTTFLY, at, 0, rand))
  }
  return made
}

/**
 * The model the draw 0x45E110 shows for a kind: the object's second model
 * `[obj+0x5C]` for 0x4D and 0x4B, its own `[obj+0x58]` for anything else
 * (0x45E1A8..0x45E1BA). The constructor loads a second model for a BYRD2
 * (BYRD21) and a BUTTFLY (BUTTFLY1) only (0x45E455..0x45E4E5), so a bird's 0x4C,
 * BYRD22, draws as BYRD2: **a defect of the exe**, built as it has it
 * (docs/facts/exe-fixes.md). `patched`, the patch `birdWings`
 * (lib/game/patches.ts): the third wing model shows.
 */
export function drawnModel(animal: Pick<Animal, 'species' | 'kind'>, patched: boolean): string {
  if (animal.kind === KIND.BYRD21 || animal.kind === KIND.BUTTFLY1) return MODEL_NAMES[animal.kind]
  if (animal.kind === KIND.BYRD22 && patched) return MODEL_NAMES[KIND.BYRD22]
  return MODEL_NAMES[(KIND.FISH + animal.species) as KIND]
}
