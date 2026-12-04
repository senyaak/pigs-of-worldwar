// THE PRICE OF THE LATE DROP'S LIST — the scorer 0x4423B0's kind 0x20000,
// read whole (`ai/late-drop.md` § What it lists, and the price,
// 0x443E32..0x443F5D).
//
// Kind 0x20000 is what a computer pig can use from where it stands: a heal of
// 17, 33 or 52 for a pig of its own side, or a shot of its kit's 6..32 (a
// mount's round inside) at an enemy (lib/game/lister.ts, `Kind.Stand`). Its
// price is simpler than a walking shot's (lib/game/shotPrice.ts): a quarter of
// the damage of the skill's row, 1000 more for a lob, and a hundred for every
// 512 the target stands nearer than 50 × 512. So the nearer the target, the
// dearer the deed, and a target far enough off prices every deed out. What the
// player sees is which weapon the computer takes; the price is never shown.
//
// Pure: the pig, its target and the skill in, a price out.

import type { FieldPig } from './ai'
import type { Slot } from './inventory'
import type { MountClass } from './mounts'
import { BIG_GUN, isLobbedShot, rowDamage } from './shotPrice'
import { exeDistance } from './targetPick'

/** 39 LONG RANGE SHELL, the BIG_GUN's shell the arm favours (0x443EFA). */
const LONG_RANGE_SHELL = 39

/** What a deed of kind 0x20000 is priced with. */
export interface StandAsk {
  /** The skill, `+0xC` of the record. */
  skill: Slot['skill']
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  /** The building or vehicle it sits in, with the building's kind, or null
   * on foot. */
  inside: { mount: MountClass; kind: number } | null
  /** The target, `[ai+0x3C4]`: an enemy for a shot, a pig of its side for a
   * heal. */
  target: FieldPig
  /** The skill just picked up, `[ai+0x4E4]`, or null for none (0). */
  picked: Slot['skill'] | null
  /** The round, `[game+0x410]`. */
  round: number
  /** How many players the game is for, `[0x5206F0]`. */
  players: number
}

/** **The price of kind 0x20000**, 0x443E32..0x443F5D. 0 or less is not kept
 * (0x443F7F..0x443F85). */
export function priceStand(ask: StandAsk): number {
  const { skill, inside } = ask
  // 31 AIRBURST or 32 SUPER not just picked up, before round 15, in a game of
  // one player: no price (0x443EAD..0x443ED8).
  if ((skill === 31 || skill === 32) && ask.picked !== skill && ask.round < 15 && ask.players === 1) return 0
  let price = 0
  // 39 in a BIG_GUN, +1500, at any range (0x443EDE..0x443F09).
  if (inside !== null && inside.mount === 'building' && inside.kind === BIG_GUN && skill === LONG_RANGE_SHELL) {
    price += 1500
  }
  // A lob, +1000 (0x443E54..0x443E8F, 0x443F0F..0x443F13).
  if (isLobbedShot(skill)) price += 1000
  // The damage of the skill's row / 4, or / 2 for 31 and 32, to zero
  // (0x443E39..0x443E69, 0x443F19..0x443F37).
  const dmg = rowDamage(skill)
  price += skill === 31 || skill === 32 ? Math.trunc(dmg / 2) : Math.trunc(dmg / 4)
  // (50 − d / 512) × 100, `d` the 3-D distance masked to 16 bits
  // (0x443F39..0x443F59; 0x4424BA..0x4424CA).
  price += (50 - Math.trunc(exeDistance(ask.me, ask.target) / 512)) * 100
  return price
}
