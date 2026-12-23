// THE ANIMALS IN THE BATTLE — the two fish a map's FISH records make, with the
// leap points the rest of them give, and the birds, bees and butterflies START
// OF GAME sends in (`start`); held for the battle and stepped a whole exe frame
// at a time (lib/game/animals.ts is one of them).
//
// The exe's world step runs the physics first and the objects' updates after
// it, one walk in the order they were made (`damage/dying-body.md` § The physics
// moves an awake body); the animals' update 0x438920 runs on every step, in
// every mode the world steps in (`objects/animals.md` § The update). The fish's
// leap asks the mode as well: the battle tells this module, every step it is
// in a mode that lets one leap (`leaping`, lib/game/battle/animalGate.ts).
//
// Nothing touches an animal and it touches nothing: no body of the physics, no
// hurt, no contact, no mark on the path search (`objects/animals.md` § What
// touches an animal: nothing; lib/game/bodiless.ts, lib/game/searchMarks.ts).
// Its only users are the world list's walk, the choice of the bees and the
// butterflies (lib/game/animalSeek.ts) and the draw: `view` is what whoever
// draws them needs.
//
// The animals roll from a stream of their own, seeded off the battle's seed as
// the brain's is (lib/game/engine.ts, `animalSeedFor`): a bee draws on every
// frame, and the battle's one stream is left as it was for everything else.
//
// Pure, seconds, like the rest of lib/game.

import { exeRand } from './random'
import { KIND, Species, drawnModel, makeAnimal, startAnimals } from './animals'
import type { Animal, AnimalTurn, StartGround, ThingKey } from './animals'
import type { Thing } from './animalSeek'
import { FRAME_SECONDS } from './ballistics'
import { stepBird } from './birdFlight'
import type { Emit } from './events'
import { LEAP_POINTS, flyFish, stepFish } from './fishLeap'
import type { LeapPoint } from './fishLeap'
import { stepHover } from './hoverFlight'
import type { Random } from './random'

/** A map makes an animal of only its first two FISH records (0x4A5A87..0x4A5AF9). */
export const MAP_FISH = 2

/** One animal as whoever draws it needs it. */
export interface AnimalView {
  /** Its place on the animal list. */
  id: Animal['id']
  /** The model the draw shows (`drawnModel`); the art draws nothing for one
   * the map's MAD lacks, as the exe's draw does (0x45E1BD). */
  model: string
  x: number
  y: number
  z: number
  /** The turn its model is drawn at. */
  turn: AnimalTurn
}

/** What the flock reads of the battle. */
export interface FlockWorld extends StartGround {
  /** Where the map's FISH records stand, in record order, game space. */
  fish: readonly { x: number; y: number; z: number; yaw: number }[]
  /** The ground at (x, z), game Y-down. */
  ground(x: number, z: number): number
  /** Every thing the bees' choice scores, in the world list's order. */
  things(): readonly Thing[]
  /** The patch `birdWings` (lib/game/patches.ts). */
  birdWings: boolean
  /** The animals' own stream. */
  random: Random
}

export interface AnimalFlock {
  /** START OF GAME: the birds, bees and butterflies come. */
  start(): void
  /** The battle is in a mode that lets a fish leap, this step. */
  leaping(): void
  /** Step them, a whole exe frame at a time. */
  update(delta: number): void
  /** Every animal, in the order made. */
  all(): readonly Readonly<Animal>[]
  /** The leap points. */
  points(): readonly Readonly<LeapPoint>[]
  /** …the drawn ones as whoever draws them needs them. */
  view(): AnimalView[]
}

export function createAnimalFlock(world: FlockWorld, emit: Emit): AnimalFlock {
  const rand = exeRand(world.random)
  const animals: Animal[] = []
  const points: LeapPoint[] = []
  // `Map::Load`: every FISH record's point, up to 32, and an animal of the first
  // two (0x4A5A87..0x4A5B31); their constructor draws nothing.
  for (const record of world.fish) {
    if (points.length >= LEAP_POINTS) break
    points.push({ x: Math.trunc(record.x), z: Math.trunc(record.z), busy: false })
    if (animals.length < MAP_FISH) animals.push(makeAnimal(animals.length, KIND.FISH, record, record.yaw, rand))
  }

  const claims = new Map<ThingKey, Animal['id']>()
  /** Time not yet stepped, against `FRAME_SECONDS`. */
  let carry = 0
  /** Whether this step's battle let a fish leap. */
  let leaping = false

  const frame = (canLeap: boolean): void => {
    const things = world.things()
    const byKey = new Map(things.map((thing) => [thing.key, thing]))
    // A thing gone from the world list takes its claim with it: the object
    // destructor zeroes its animal's `[+0xA8]` (0x4A7F24..0x4A7F31).
    for (const [key, id] of claims) {
      if (byKey.has(key)) continue
      claims.delete(key)
      const animal = animals[id]
      if (animal.follows === key) animal.follows = null
    }
    // The physics first: only a leaping fish's body is awake.
    for (const animal of animals) if (animal.species === Species.Fish) flyFish(animal)
    // …then each update, in the order made.
    const hover = {
      things,
      claims,
      ground: world.ground,
      where: (key: ThingKey) => byKey.get(key) ?? null
    }
    const fish = {
      points,
      ground: world.ground,
      leaping: canLeap,
      landed: (at: { x: number; y: number; z: number }) => emit({ kind: 'fishLanded', at })
    }
    for (const animal of animals) {
      if (animal.species === Species.Bird) stepBird(animal, rand)
      else if (animal.species === Species.Fish) stepFish(animal, fish, rand)
      else stepHover(animal, hover, rand)
    }
  }

  return {
    // `StartGame`'s (0x496A19..0x496BAF).
    start() {
      animals.push(...startAnimals(world, animals.length, rand))
    },
    leaping() {
      leaping = true
    },
    update(delta) {
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        frame(leaping)
      }
      leaping = false
    },
    all: () => animals,
    points: () => points,
    view: () =>
      animals
        .filter((animal) => animal.drawn)
        .map((animal) => ({
          id: animal.id,
          model: drawnModel(animal, world.birdWings),
          x: animal.x,
          y: animal.y,
          z: animal.z,
          turn: { ...animal.turn }
        }))
  }
}
