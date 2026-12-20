// WHAT A BEE OR A BUTTERFLY GOES TO — the choice 0x4395C0 (to 0x439898, read
// whole in `objects/animals.md` § What a bee or a butterfly goes to). One time
// in 32 that it arrives, the animal lets go of what it had and scores every
// object on the world list:
//
// - an outhouse (a breakable of kind 0x1F, BOG) 45;
// - a dead pig's boots (kind 1, BOOTS) 15;
// - a pig 15, or 25 in a game of one player when its side is the computer's,
//   +10 when it is not the pig on turn, less each point of health over 30 —
//   none for a pig waiting to come on or gone (states 1 and 8);
// - anything else none;
//
// and a score that is not 0 gets `rand & 0x3F` on top. The first of the
// highest above 0 is kept. Kept and free, it is claimed and followed; kept and
// already another animal's, it is visited once, not followed; nothing kept, a
// random spot. Either way the target is 256..383 over it.
//
// Pure. The things come in the world list's order (lib/game/animalFlock.ts);
// the exe's `rand()` is handed in as `Rand`.

import type { Rand } from './ambientAirship'
import { targetCell } from './animals'
import type { Animal, ThingKey } from './animals'

/** What a thing on the world list is, as the choice tells them apart. */
export enum ThingKind {
  /** 0x1357 (0x4395EB). */
  Pig,
  /** A breakable, 0x135A, of kind 1 (0x439601). */
  Boots,
  /** …of kind 0x1F (0x439604). */
  Bog
}

/** A thing on the world list that the choice scores. */
export interface Thing {
  key: ThingKey
  kind: ThingKind
  /** Its point: x and z whole, y game space. */
  x: number
  y: number
  z: number
  /** A pig's: waiting to come on or gone, states 1 and 8 (0x43961D, 0x439622). */
  out: boolean
  /** …its health, points (`[obj+0x4C] >> 7`, 0x43965F..0x43966F). */
  health: number
  /** …its side is the computer's in a game of one player (`[0x5206F0]` 1 and
   * the side's kind 2, 0x439627..0x439644). */
  computerInCampaign: boolean
  /** …it is the pig on turn, `[[game+0x4FC]+0x10]` (0x43964B..0x43965A). */
  acting: boolean
}

/** A pig's score, and the computer's in a game of one player (0x43962C,
 * 0x439646)… */
export const PIG_SCORE = 0xf
export const COMPUTER_PIG_SCORE = 0x19
/** …+10 when it is not the pig on turn (0x43965C)… */
export const NOT_ACTING_SCORE = 0xa
/** …less each point over 30 (0x439667..0x439679). */
export const HEALTHY = 0x1e
/** The boots' and the outhouse's (0x439610, 0x439609). */
export const BOOTS_SCORE = 0xf
export const BOG_SCORE = 0x2d
/** What a score that is not 0 gets on top: `rand & 0x3F` (0x43967F..0x439687). */
export const SCORE_JITTER = 0x3f
/** The target is `0x100 + (rand & 0x7F)` over what it goes to (0x4396F5..0x43970E,
 * 0x439769..0x439783, 0x439816..0x439836). */
export const HOVER = 0x100
export const HOVER_MASK = 0x7f

/** A thing's score before the jitter. */
export function scoreOf(thing: Thing): number {
  switch (thing.kind) {
    case ThingKind.Bog:
      return BOG_SCORE
    case ThingKind.Boots:
      return BOOTS_SCORE
    case ThingKind.Pig: {
      if (thing.out) return 0
      let score = thing.computerInCampaign ? COMPUTER_PIG_SCORE : PIG_SCORE
      if (!thing.acting) score += NOT_ACTING_SCORE
      const points = Math.floor(thing.health)
      if (points > HEALTHY) score += HEALTHY - points
      return score
    }
  }
}

/** What the choice reads beside the animal. */
export interface SeekWorld {
  /** Every thing the choice scores, in the world list's order. */
  things: readonly Thing[]
  /** Who has each thing claimed, `[obj'+0x14]`. */
  claims: Map<ThingKey, Animal['id']>
  /** The ground at (x, z), game Y-down (`Map::SampleHeight` 0x4A5140). */
  ground(x: number, z: number): number
}

/**
 * The choice 0x4395C0 for `animal`: its target, and what it follows. The
 * score's jitter is drawn for every thing that scores, in the list's order.
 * A score equal to the best so far does not replace it (0x439689, `jle`).
 */
export function seek(animal: Animal, world: SeekWorld, rand: Rand): void {
  // Let go of what it had (0x4395C9..0x4395D5).
  if (animal.follows !== null) world.claims.delete(animal.follows)
  let best = 0
  for (const thing of world.things) {
    let score = scoreOf(thing)
    if (score !== 0) score += rand() & SCORE_JITTER
    if (score > best) {
      best = score
      animal.follows = thing.key
    }
  }
  // Nothing kept, nor anything had: a random spot (0x4396AA..0x43970E).
  const kept = animal.follows === null ? undefined : world.things.find((thing) => thing.key === animal.follows)
  if (kept === undefined) {
    animal.follows = null
    animal.target.x = targetCell(rand)
    animal.target.z = targetCell(rand)
    animal.target.y = world.ground(animal.target.x, animal.target.z) - (HOVER + (rand() & HOVER_MASK))
    hold(animal)
    return
  }
  animal.target.x = Math.trunc(kept.x)
  animal.target.z = Math.trunc(kept.z)
  animal.target.y = Math.trunc(kept.y) - (HOVER + (rand() & HOVER_MASK))
  // Another's already: one visit, not followed (0x43971A..0x4397C4).
  if (world.claims.has(kept.key)) {
    animal.follows = null
  } else {
    // Claimed (0x4397C9..0x439860).
    world.claims.set(kept.key, animal.id)
  }
  hold(animal)
}

/** Every way out flies on at the body's own height: `[obj+0x96]` = its y
 * (0x439867..0x43988C). */
const hold = (animal: Animal): void => {
  animal.height = Math.trunc(animal.y)
}
