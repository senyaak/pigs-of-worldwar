// A HURT PIG SMOKES: the countdown a blast or a flame-thrower round leaves on a
// pig, and the puffs it lets go while the countdown runs.
//
// `[exe]` `effects/hurt-smoke.md` in the disasm repo. The pig carries a word,
// `[pig+0x1B4]`, that three hits raise and never lower:
//
// - a blast, to `points·25/30` (the general damaging arm of `Pig::OnHitObject`,
//   0x477C7B..0x477C90, `weapons/fire/blast-throw-not-in-onhit.md`);
// - a round of kind 0x17 or 0x2D — 14 FLAME THROWER and the pillbox's 46 — to
//   125 (`Pig::HitByProjectile`, cases 2 and 4 of the table 0x478B00,
//   0x478773..0x478781, `weapons/fire/hit-by-projectile.md`);
// - the touch of kind 0x15, the FIRE-RAIN DROPLET, to 125 (0x477E05..0x477E13,
//   `weapons/fire/contact-toss.md`; lib/game/droplet.ts). The arm takes kind
//   0x16 too, whose id 0x19A is built nowhere.
//
// Each write is a `max`: a smaller hit never shortens a longer smoke. While the
// word is above zero the pig's own update (0x46CC0A..0x46CD01) takes one in
// sixteen frames at random to leave a puff, effect 0x26, somewhere in a box
// about the body's point, and the word falls by one every frame. It is zeroed
// when the pig is taken off the map (0x46823C, the death dispatcher setting
// state 8): a dying pig smokes on until then.
//
// A pig INSIDE a building or a vehicle runs the same block: no test of its state
// stands before it. Its body's point is the mount's, which seats it there every
// frame (`objects/inside-update.md`, 0x4400B0, 0x49A490; lib/game/indoors.ts,
// `seatedAt`), so the puffs come up about the mount's middle. Nothing raises the
// word in there: the body is out of the physics (0x406A3F), so no blast, round
// or droplet reaches it (lib/game/wreck.ts, `Wrecks.sheltered`; lib/game/
// bodyTouch.ts, `bodied`).
//
// The hits ANNOUNCE what they raise it to (`scorched`, lib/game/events.ts), and
// this module keeps the count, as the engine's listener hands them over. The
// puff is announced too (`smoked`); what it looks like is lib/game/hurtPuff.ts,
// drawn by the scene. The gate and the box are rolled from the battle's own
// stream: the exe rolls them from its one `rand` (0x4AE3E0).
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { FRAME_SECONDS } from './ballistics'
import { originY } from './body'
import type { Emit } from './events'
import type { Pig } from './game'
import type { Point } from './pose'
import type { Projectile } from './projectile'
import type { Random } from './random'
import { fromExeY } from './terrain'

/** The blast arm's share: the points TakeDamage was handed, times 25, over 30,
 * rounded toward zero (0x477C6A..0x477C8A). */
export const blastSmoke = (points: number): number => Math.trunc((points * 25) / 30)

/** What a flame-thrower round, or a fire-rain droplet's touch, raises the word
 * to (0x478781, 0x477E13). */
export const ROUND_SMOKE = 125

/** The round kinds `Pig::HitByProjectile` sends to the smoke case 0x478773:
 * 0x17, 14 FLAME THROWER's, and 0x2D, the pillbox's 46 (byte map 0x478B18). */
export const SMOKING_ROUNDS: readonly Projectile['kind'][] = [0x17, 0x2d]

/** Whether a round of this kind leaves its pig smoking. */
export const roundSmokes = (kind: Projectile['kind']): boolean => SMOKING_ROUNDS.includes(kind)

/** The gate: a puff on a frame whose `rand() & 0xF` is 0 (0x46CC19). */
export const PUFF_GATE = 0xf
/** The box about the body's point: `rand() & mask − half` on each axis, x
 * (0x46CC63), y (0x46CC7F, +y up) and z (0x46CC9E). */
export const PUFF_BOX = {
  x: { mask: 0x7f, half: 0x40 },
  y: { mask: 0xff, half: 0x80 },
  z: { mask: 0x7f, half: 0x40 }
} as const

/** The effect a puff is (0x46CCE0, `push 26h`). */
export const HURT_PUFF_ID = 0x26

/** What the smoke needs of the battle. */
export interface HurtSmokeWorld {
  pigs: () => Pig[]
  /** The body's point of a pig inside a building or a vehicle, or null for one
   * outside (lib/game/indoors.ts, `seatedAt`). */
  seatedAt: (pig: Pig) => Point | null
  /** The battle's stream (lib/game/random.ts). */
  random: Random
}

export interface HurtSmoke {
  /** A hit raised this pig's word to at least `frames`. */
  raise(pig: Pig, frames: number): void
  /** The frames this pig has still to smoke: the word itself. */
  left(pig: Pig): number
  /** Step every pig's word in whole exe frames. */
  update(delta: number): void
}

/** `rand() & mask`, off a stream that hands out [0, 1). */
const roll = (random: Random, mask: number): number => Math.floor(random() * (mask + 1))

/** Where a puff goes: the body's point cut to whole units (0x4AE390) and the box
 * added, three rolls in the exe's order — x, y, z. The vertical goes through
 * `fromExeY` and turns its sign, game space being Y-down. */
export const puffSpot = (body: Point, random: Random): Point => {
  const x = Math.trunc(body.x) + roll(random, PUFF_BOX.x.mask) - PUFF_BOX.x.half
  const up = roll(random, PUFF_BOX.y.mask) - PUFF_BOX.y.half
  const z = Math.trunc(body.z) + roll(random, PUFF_BOX.z.mask) - PUFF_BOX.z.half
  return { x, y: Math.trunc(body.y) - fromExeY(up), z }
}

export function createHurtSmoke(world: HurtSmokeWorld, emit: Emit): HurtSmoke {
  /** The word, by pig; a pig not in it has 0. */
  const words = new Map<Pig['id'], number>()
  /** Exe frames owed and not stepped yet. */
  let carry = 0

  /** One exe frame of every pig's block in its update. */
  const frame = (): void => {
    for (const pig of world.pigs()) {
      // Off the map: the word is zeroed at the removal (0x46823C), and a
      // removed pig skips the block anyway (0x46CBF9..0x46CC05).
      if (pig.gone) {
        words.delete(pig.id)
        continue
      }
      const word = words.get(pig.id) ?? 0
      if (word <= 0) continue
      if (roll(world.random, PUFF_GATE) === 0) {
        const own = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
        const body = world.seatedAt(pig) ?? own
        emit({ kind: 'smoked', pig: pig.id, at: puffSpot(body, world.random) })
      }
      // Down by one on both paths, puff or none (0x46CCFA).
      if (word === 1) words.delete(pig.id)
      else words.set(pig.id, word - 1)
    }
  }

  return {
    raise(pig, frames) {
      if (frames > (words.get(pig.id) ?? 0)) words.set(pig.id, frames)
    },
    left: (pig) => words.get(pig.id) ?? 0,
    update(delta) {
      carry += delta / FRAME_SECONDS
      while (carry >= 1 - 1e-9) {
        carry -= 1
        frame()
      }
    }
  }
}
