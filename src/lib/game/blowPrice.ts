// THE PRICE OF A BLOW — the scorer 0x4423B0's kind 2, read whole
// (`ai/scorer-arms.md` § Kind 2, a blow, 0x442629..0x4428B5).
//
// A blow is worth its weapon's small number — TROTTER 100 up to CATTLE PROD
// 500 — and a few hundred for being near, and loses 100 for every 512 of
// distance, so a gun with rounds close up outprices it. A weak pig (under 30
// points) strikes less willingly, a COMMANDO a little more; a swimming target
// is never struck. What the player sees is whether the computer walks up and
// strikes; the price itself is never shown.
//
// The probe 0x447940 adds its hazard term the way a lob's price has it
// (lib/game/shotPrice.ts): it reads the map's centre tile whatever it is
// asked, an exe defect built as the exe has it (docs/facts/exe-fixes.md).
//
// Pure: the pig, its target and the field in, a price out.

import type { FieldPig } from './ai'
import type { Slot } from './inventory'
import type { MountClass } from './mounts'
import { tierOf } from './ranks'
import { crowd, exeDistance } from './targetPick'

/** What a blow is priced with. */
export interface BlowAsk {
  /** The skill, `+0xC` of the record: 1..5 on foot, 0x43 in a vehicle. */
  skill: Slot['skill']
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  /** The building or vehicle it sits in, or null on foot (`[esp+0x17]`,
   * `[pig+0x2EC]` = 3). */
  inside: { mount: MountClass } | null
  /** The target, `[ai+0x3C4]`: an enemy. */
  target: FieldPig
  /** The pig list in its order (0x447640 walks it). */
  field: readonly FieldPig[]
  /** The probe 0x447110's answer: whether map tile (32, 32) is water, lava,
   * a wall or a mine (`AiFacts.centre`). */
  centre: boolean
}

/**
 * **The blow's word W**, the word at 0x4C2EA8 + 4i (0x4427F1), `i` the
 * switch 0x4427BC's index for the skill record's `+4` (`ai/scorer-arms.md`
 * § Kind 2; `ai/scorer-arms.py`): 1 TROTTER 100, 2 KNIFE 200, 3 BAYONET 300,
 * 4 SWORD 400, 5 CATTLE PROD 500.
 */
const BLOW_WORDS: ReadonlyMap<number, number> = new Map([
  [1, 100],
  [2, 200],
  [3, 300],
  [4, 400],
  [5, 500]
])

/** The skill kind 2 lists for a pig in a vehicle (0x441D3E, 0x442729). */
const VEHICLE_BLOW = 0x43

/** The COMMANDO's class, 4 (0x447967, 0x44284C). */
const COMMANDO = 4

/** The heroes, class 14 and on (0x447970). */
const HEROES = 14

/** A pig under 0xF00, 30 points, strikes less willingly (0x442820). */
const WEAK = 0xf00

/** The hazard point's step from the target, 768 (`dwords 4BC6C0`, 0x4426AC). */
const HAZARD_STEP = 768

/** The hazard point's bounds: below −11775 or at 11775 and on, on x or z, the
 * term is dropped (0x4426FC..0x442718). */
const HAZARD_BOUND = 0x2dff

/** 0x4AE390 then `movsx`: a coordinate truncated to a signed word. */
const word = (value: number): number => (Math.trunc(value) << 16) >> 16

/**
 * **0x447940 as kind 2 calls it** (0x447940..0x447A4C; 0x442653..0x44271A):
 * with the target's feet down, not a COMMANDO or a hero, and the probe finding
 * — which, reading tile (32, 32), it does at ray 0 and step 0 or not at all —
 * `(4 − step) × 200` for a skill up to 5 and `(4 − step) × 525` above
 * (0x4479F3..0x447A27): 800 for a blow on foot, 2100 for the vehicle's 0x43.
 * Ray 0's pair `(0 − 4) & 7` = 4 is (0, −1) (`bytes 4C2F00`): the point 768
 * toward −z of the target; with it out of bounds on x or z the price, which
 * is this term alone so far, is set to 0 (0x44271A..0x442722).
 */
const hazard = (ask: BlowAsk): number => {
  const { target } = ask
  if (!ask.centre || !target.feetDown || target.rank === COMMANDO || target.rank >= HEROES) return 0
  const term = ask.skill <= 5 ? 4 * 200 : 4 * 525
  const x = word(target.x)
  const z = word(target.z) - HAZARD_STEP
  const out = (v: number): boolean => v <= -HAZARD_BOUND || v >= HAZARD_BOUND
  return out(x) || out(z) ? 0 : term
}

/** **The price of kind 2**, 0x442629..0x4428B5. 0 or less is not kept. */
export function priceBlow(ask: BlowAsk): number {
  const { skill, me, target } = ask
  // A target swimming, its clip 5, 6 or 0x4A: no price (0x442629..0x44263A).
  if (target.swimming) return 0
  // `d`, the head's 3-D distance pig to target, masked to 16 bits
  // (0x4424BA..0x4424CA), and `k` = d / 512.
  const d = exeDistance(me, target)
  let price = hazard(ask)
  let w: number
  if (skill === VEHICLE_BLOW) {
    // 0x447640 counts round the target and puts the price back for a skill
    // outside the lobbed set; n = 1 + E − F (0x442740). n ≤ 0 and d under
    // 1500: +1500, and W is the target's ceiling in 128ths (0x442749..0x442765).
    const n = crowd(ask.field, me, target)
    if (n <= 0 && d < 0x5dc) {
      price += 0x5dc
      w = Math.round(target.maxHealth * 128)
    } else {
      // Otherwise W = 30, + 20 × (tier(T) − tier(pig)) (0x44276A..0x442791).
      w = 30
      price += 20 * (tierOf(target.rank) - tierOf(me.rank))
    }
  } else {
    const blow = BLOW_WORDS.get(skill)
    if (blow === undefined) throw new RangeError(`skill ${skill} is no blow`)
    w = blow
    // On foot the tiers the other way: + 20 × (tier(pig) − tier(T))
    // (0x4427F9..0x442817).
    price += 20 * (tierOf(me.rank) - tierOf(target.rank))
    // The pig under 30 points, −500 (0x44281B..0x442827).
    if (Math.round(me.health * 128) < WEAK) price -= 500
  }
  // In a building or a vehicle, −250 (0x442831..0x442846).
  if (ask.inside !== null) price -= 250
  // The pig a COMMANDO, +100 (0x44284C..0x442853).
  if (me.rank === COMMANDO) price += 100
  // + W + 50 × tier(T) (0x442856..0x44286A).
  price += w + 50 * tierOf(target.rank)
  // Within 1536 +250, and within 4096, which 1536 also is, +100
  // (0x44286C..0x442884).
  if (d <= 0x600) price += 250
  if (d <= 0x1000) price += 100
  // − 100 × k (0x442887..0x44289E).
  price -= 100 * Math.trunc(d / 512)
  // The target at W or under, in 128ths, +750 (0x4428A2..0x4428AD).
  if (Math.round(target.health * 128) <= w) price += 750
  return price
}
