// THE PRICE OF A SHOT — the scorer 0x4423B0's kind 1, read whole
// (`ai/scorer.md` § Kind 1, 0x4428BA..0x442D0A, with 0x443FDB..0x444051 and
// 0x44334C; `ai/inside.md` § Kind 1, the building's rounds).
//
// A shot is priced in the exe's own numbers: a quarter of the damage of its
// row, more for a kill, for the target's rank and for the range. A straight
// gun is the favourite close up (+5000 or +6000 within 1536, +1000 within
// 4096); a lobbed one is never offered within 2560 and gains 1000 for every
// other enemy near the target, 1000 less for every friend there. What the
// player sees is which weapon the computer takes; the price itself is never
// shown.
//
// One defect of the exe is built as it has it (docs/facts/exe-fixes.md): the
// probe 0x447110 reads the map's centre tile whatever it is asked, so its
// answer is the map's, not the target's (`centre` below; `ai/scorer.md`
// § The probe 0x447110 reads the map's centre).
//
// Pure: the pig, its target and the field in, a price out.

import type { FieldPig } from './ai'
import { exeBodyY } from './aiGround'
import { lobOf } from './grenade'
import { GUIDED_DAMAGE } from './guided'
import type { Slot } from './inventory'
import type { MountClass } from './mounts'
import { projectileOf } from './projectile'
import { tierOf } from './ranks'
import { crowd, exeDistance } from './targetPick'

/** What a shot is priced with. */
export interface ShotAsk {
  /** The skill, `+0xC` of the record. */
  skill: Slot['skill']
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  /** The building or vehicle it sits in, with the building's kind, or null
   * on foot (`[pig+0x2EC]` 4 or 3, `[pig+0x170]`). */
  inside: { mount: MountClass; kind: number } | null
  /** The target, `[ai+0x3C4]`: always a pig. */
  target: FieldPig
  /** The pig list in its order (0x447640 and 18's count walk it). */
  field: readonly FieldPig[]
  /** The round, `[game+0x410]`. */
  round: number
  /** The handovers so far, `[game+0x40C]`. */
  handovers: number
  /** How many players the game is for, `[0x5206F0]`. */
  players: number
  /** The skill just picked up, `[ai+0x4E4]`, or null for none (0). */
  picked: Slot['skill'] | null
  /** The probe 0x447110's answer: whether map tile (32, 32) is water, lava,
   * a wall or a mine (`AiFacts.centre`). */
  centre: boolean
  /** The word 24 FREEZE's +450 reads, `[esp+0x80]`: the bearing an earlier
   * straight shot of the same listing left there, or null when none has. */
  word: number | null
}

/** A shot priced, and the bearing a straight shot on foot leaves in
 * `[esp+0x80]` for the next record of the listing (0x444015). */
export interface ShotPrice {
  price: number
  word: number | null
}

/** **Lobbed**: 19..34, 39..44 and 47..49 (0x4428E4..0x44292C; the same set
 * 0x447640 uses, 0x44764E..0x447677). */
export const isLobbedShot = (skill: number): boolean =>
  (skill >= 19 && skill <= 34) || (skill >= 39 && skill <= 44) || (skill >= 47 && skill <= 49)

/**
 * The damage of a skill's row, `[0x4C203C + (id − 388)·40]` with the row id at
 * `+8` of its record 0x4D7308 + skill·80 (0x4428BA..0x4428F5), in 128ths:
 * the projectile rows the engine flies (lib/game/projectile.ts,
 * lib/game/grenade.ts, lib/game/guided.ts) and, for the rows the remake does
 * not fly, the exe's own. A gun of many bullets is priced by one bullet's row.
 * The late drop's list prices by the same rows (lib/game/standPrice.ts).
 */
export function rowDamage(skill: Slot['skill']): number {
  const gun = projectileOf(skill)
  if (gun !== null) return gun.damage
  const lob = lobOf(skill)
  if (lob !== null) return lob.damage
  if (skill === 16) return GUIDED_DAMAGE
  const other = OTHER_ROWS.get(skill)
  if (other === undefined) throw new RangeError(`skill ${skill} has no row a shot is priced by`)
  return other
}

/**
 * The rows of the shots the remake does not fly, read off the exe by the
 * scorer's own path (`ai/scorer-shot.py --rows` for 23; the same reads,
 * 0x4D7308 + skill·80 + 8 then 0x4C203C + (id − 388)·40, for 40, 42..44):
 * 23 CONFUSION shares POISON's row 416, and the BIG_GUN's shells 40, 42, 43
 * and 44 are rows 395, 393, 397 and 396. 39 and 41 fly, so their rows are
 * `lobOf`'s (lib/game/grenade.ts). 52 HEALING HANDS, which the late
 * drop's list prices (lib/game/standPrice.ts), carries the GRENADE's row 412
 * (`dwords 4D8350 1`; `ai/late-drop.md` § 52 HEALING HANDS through the aim),
 * whose damage is 0xF00 (`dwords 4C23FC 1`).
 */
const OTHER_ROWS: ReadonlyMap<number, number> = new Map([
  [23, 1920],
  [52, 3840],
  [40, 3200],
  [42, 2560],
  [43, 12800],
  [44, 1920]
])

/** The building kind of a BIG_GUN in the remake's count (lib/game/buildings.ts,
 * `BUILDING_NAMES`, from 1); the exe's `[bld+0xD4]` 0 (0x4429C0). */
export const BIG_GUN = 1

/** 0x44E8A0: `atan2(b, a)` in 4096ths of a turn, truncated and masked to
 * 0..0xFFF (`objects/door-scan.md`, 0x44E8BD..0x44E8CA). */
const angleOf = (a: number, b: number): number => Math.trunc((Math.atan2(b, a) * 4096) / (2 * Math.PI)) & 0xfff

/**
 * **0x44E8E0(pig, target)**: the bearing `0x44E8A0(dx, dz)` and the pitch
 * `0x44E8A0(flat, dy)` from the pig to the target, each on the positions' whole
 * words (0x4AE390), heights the exe's, up-positive, at the body
 * (lib/game/aiGround.ts, `exeBodyY`).
 */
const bearingAndPitch = (me: FieldPig, target: FieldPig): { bearing: number; pitch: number } => {
  const dx = Math.trunc(target.x) - Math.trunc(me.x)
  const dy = exeBodyY(target.y) - exeBodyY(me.y)
  const dz = Math.trunc(target.z) - Math.trunc(me.z)
  const flat = Math.hypot(dx, dz)
  if (dx === 0 && dy === 0 && dz === 0) return { bearing: 0, pitch: 0 }
  return { bearing: angleOf(dx, dz), pitch: angleOf(flat, dy) }
}

/**
 * **18 TRANQUILLISER DART's count** (0x442A05..0x442A6B): the pigs of the
 * list not dead, not of this side, not off the field, not hidden and not the
 * pig set aside by a laid charge — the enemy test of `ai/walk-choice.md`.
 * The pig list holds no dead pig and no pig off the field; no charge sets one
 * aside in the remake yet (`[ai+0x3C8]`, #439).
 */
const enemiesInSight = (field: readonly FieldPig[], me: FieldPig): number =>
  field.filter((pig) => pig.side !== me.side && !pig.hidden).length

/** **0x447940**'s price (0x447940..0x447A37): with the target's feet down
 * and its class not 4 and under 14, `(4 − step) × 525` when the probe finds,
 * which reading tile (32, 32) it does at step 0 — 2100 — or not at all. */
const HAZARD = 4 * 525

/** **The price of kind 1**, 0x4428BA..0x442D0A. 0 or less is not kept. */
export function priceShot(ask: ShotAsk): ShotPrice {
  const { skill, me, target, inside } = ask
  const dmg = rowDamage(skill)
  const lobbed = isLobbedShot(skill)
  // `d`, the head's 3-D distance pig to target, masked to 16 bits
  // (0x4424BA..0x4424CA).
  const d = exeDistance(me, target)
  let word = ask.word
  // The straight shot on foot: a target 22.5° to 90° below a pig whose feet
  // are up is not shot at (0x443FDB..0x444051).
  if (!lobbed && inside === null) {
    const { bearing, pitch } = bearingAndPitch(me, target)
    word = bearing
    if (pitch >= 0xc00 && pitch <= 0xf00 && !me.feetDown) return { price: 0, word }
  }
  // A lob at 2560 or nearer (0x442952..0x442958).
  if (lobbed && d <= 0xa00) return { price: 0, word }
  // The airbursts in the campaign before round 15, unless just picked up
  // (0x44296C..0x442994).
  if ((skill === 31 || skill === 32) && ask.picked !== skill && ask.round < 15 && ask.players === 1) {
    return { price: 0, word }
  }
  let price = 0
  // In a building: a BIG_GUN's 39 beyond 7680 and its other shells nearer,
  // +1500; elsewhere 46 nearer than 3584, +1000 (0x4429A5..0x442A01).
  if (inside !== null && inside.mount === 'building') {
    if (inside.kind === BIG_GUN) {
      if (skill === 39 ? d > 0x1e00 : d < 0x1e00) price += 1500
    } else if (skill === 46 && d < 0xe00) price += 1000
  }
  // 18: exactly one enemy in sight, +250 (0x442A5E..0x442A63).
  if (skill === 18 && enemiesInSight(ask.field, me) === 1) price += 250
  // 0x447640: n = 1 + E − F round the target; a lob gains 1000 × (E − F)
  // (0x447803, 0x447891), and a straight gun of 6..18 with n ≤ 0 gets +1000
  // (0x442A9B..0x442AA5).
  const n = crowd(ask.field, me, target)
  if (lobbed) price += 1000 * (n - 1)
  if (n <= 0 && skill < 19) price += 1000
  // The gases, on the target's status (0x442AB3..0x442BA1).
  if (skill === 24) {
    if (word === 1 && !target.frozen) price += 450
  } else if (skill === 25) {
    if (ask.centre && !target.mad) price += 350
  } else if (skill === 26) {
    if (ask.round < 24 && !target.poisoned) price += 2 * (125 - ask.handovers)
  } else if (skill > 19 && skill !== 23 && skill !== 45 && skill !== 46) {
    // 0x447940 (0x442BA1..0x442BC2).
    if (target.feetDown && target.rank !== 4 && target.rank < 14 && ask.centre) price += HAZARD
  }
  // 23..26 at a pig inside a building or a vehicle: nothing (0x442BC7..0x442BEE).
  if (skill >= 23 && skill <= 26 && target.inside !== null) return { price: 0, word }
  // 11 from a pig of class 8..10, +250 (0x442BF3..0x442C0A).
  if (skill === 11 && me.rank >= 8 && me.rank <= 10) price += 250
  // Just picked up, +500 (0x442C1A..0x442C28).
  if (ask.picked !== null && ask.picked === skill) price += 500
  // A kill, +1500; +1000 more with a gun of 6..18 (0x442C3A..0x442C4F).
  if (Math.round(target.health * 128) <= dmg) {
    price += 1500
    if (skill >= 6 && skill <= 18) price += 1000
  }
  // 60 × the target's tier (0x442C5C..0x442C69).
  price += 60 * tierOf(target.rank)
  // The damage / 4, or / 2 for the airbursts, to zero (0x442C73..0x442C8B).
  price += skill === 31 || skill === 32 ? Math.trunc(dmg / 2) : Math.trunc(dmg / 4)
  // A pig inside anything, +400 (0x442C95..0x442CA5).
  if (inside !== null) price += 400
  // A straight gun of 6..18 but 15: +6000 for 8, 9, 10, 13 and 14 within 1536,
  // +5000 for the rest; and within 4096, which 1536 also is, +1000
  // (0x442CA9..0x442D06: the +5000 / +6000 falls through to the 4096 test).
  if (skill >= 6 && skill <= 18 && skill !== 15) {
    if (d <= 0x600) price += [8, 9, 10, 13, 14].includes(skill) ? 6000 : 5000
    if (d <= 0x1000) price += 1000
  }
  return { price, word }
}
