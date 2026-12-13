// What a pig STANDING ABOUT plays next: `Pig::ChooseIdleAnim`, 0x472040, read
// whole (`anim/idle.md` in the disasm repo).
//
// Its tests run in order and the first that holds picks the clip:
//
//   1. hidden in a bush (`[pig+0x3B2]`): clip 27, and one pick in 32 the bush
//      sneezes (0x47204D);
//   2. the acting pig of a COMPUTER side whose brain has no plan yet
//      (`[team+0x10C]`, the AI's plan byte): clip 27 with something in hand,
//      else clip 56 (0x4720C4);
//   3. a weapon drawn that aims (`[pig+0x2FD]` and the record's +0x15): clip
//      27 (0x472139);
//   4. cowering: clip 33, for the flinch from the acting pig close by with
//      its own side's mutter not had (`[pig+0x178]` up, `[pig+0x179]` clear,
//      0x472180; lib/game/flinch.ts) or the box round a projectile
//      (`[pig+0x180]`, 0x4721B7; lib/game/cowerBox.ts);
//   5. something in hand (`[pig+0x58]`, the weapon's model): clip 27
//      (0x4721CE);
//   6. a status bit up (`[pig+0x3A4]`): clip 37 SNEEZE when `rand & 0xF` is 2
//      or less, else clip 32 LOOKING GORMLESS (0x4721D9);
//   7. ten points or fewer, or winded (0x472210, 0x47221D): clip 29;
//   8. else `rand % 45` through the byte map 0x472310 (0x47222D): 0..2 a hero
//      class's pose (clip 30) or a coin between clips 28 and 31, 10 the map's
//      cold or hot stand (75 or 76), 15 clip 56, anything else clip 27.
//
// WHEN it is asked is lib/game/idleCycle.ts. Pure: facts and a roll in, a clip
// out.

import type { Pig } from './game'

/** Clip 27, STANDING AROUND 1 — what most picks come out as. */
export const STAND = 27

/** Clip 33, COWERING (0x4721AB, 0x4721C2). */
export const COWER = 33

/** One of the exe's `rand()`s: 0..0x7FFF. */
export type Roll = () => number

/** What the picker reads off one pig. */
export interface IdleFacts {
  /** Hidden in a bush (lib/game/hide.ts). */
  hidden: boolean
  /** The acting pig of a computer side, its brain not yet holding a plan. */
  thinking: boolean
  /** A weapon drawn whose record aims (lib/game/weapons.ts, `aims`). */
  aiming: boolean
  /** The acting pig close by, its own side's mutter not had
   * (lib/game/flinch.ts, `flinching`). */
  flinching: boolean
  /** In the box round a projectile (lib/game/cowerBox.ts). */
  boxed: boolean
  /** A model in its hand (lib/game/weapons.ts, `model`). */
  inHand: boolean
  /** A status bit up: the poison, the freeze, the madness. */
  afflicted: boolean
  /** Ten points or fewer, or winded (lib/game/exertion.ts, `standsWounded`). */
  wounded: boolean
  /** Of class 14, 15 or 16: the heroes. */
  hero: boolean
  /** The map's cold stand rather than its hot one (lib/game/sky.ts,
   * `idleColdFor`). */
  cold: boolean
}

/** What a pick comes to. */
export interface IdlePick {
  clip: number
  /** The bush sneezed with this pick (test 1). */
  sneeze: boolean
}

/** The byte map at 0x472310 that `rand % 45` runs through: its sixteen
 * entries, every draw past them taking arm 3. */
const DRAW_ARM = [0, 0, 0, 3, 3, 3, 3, 3, 3, 3, 1, 3, 3, 3, 3, 2] as const

/** The classes the pose arm picks out (0x472254..0x472261). */
const HEROES = new Set([14, 15, 16])

/** Whether a class is one of the three heroes. */
export const isHero = (pigClass: Pig['pigClass']): boolean => HEROES.has(pigClass)

/** The pick, in the exe's order. */
export function pickIdle(facts: IdleFacts, roll: Roll): IdlePick {
  if (facts.hidden) return { clip: STAND, sneeze: (roll() & 0x1f) === 0 }
  const clip = (): number => {
    if (facts.thinking) return facts.inHand ? STAND : 56
    if (facts.aiming) return STAND
    if (facts.flinching || facts.boxed) return COWER
    if (facts.inHand) return STAND
    if (facts.afflicted) return (roll() & 0xf) <= 2 ? 37 : 32
    if (facts.wounded) return 29
    const draw = roll() % 45
    switch (draw < DRAW_ARM.length ? DRAW_ARM[draw] : 3) {
      case 0:
        if (facts.hero) return 30
        return (roll() & 1) !== 0 ? 31 : 28
      case 1:
        return facts.cold ? 75 : 76
      case 2:
        return 56
      default:
        return STAND
    }
  }
  return { clip: clip(), sneeze: false }
}
