// THE WEAPON OUT OF THE HANDS AND BACK: the acting pig's own aim
// (lib/game/ownAim.ts) and the barrel of the mount it sits in, as a weapon is
// drawn, aimed, spent and put away. How a barrel tilts is gun.ts beside this.

import { STRIKE_CARGO } from '../airStrike'
import { barrelOf, isEmplaced } from '../barrel'
import type { Pig } from '../game'
import { amountOf } from '../inventory'
import { isMine } from '../mines'
import { SKILL } from '../skills'
import { weaponOf } from '../weapons'
import type { BattleCore } from './core'

/** The skills thrown by the arm 0x47B1CA, which takes the weapon out of the hand
 * itself with the last round (0x47B287..0x47B298; the table 0x47CF8C, entries 13
 * to 16, 18 to 21 and 27; `weapons/heal-from-vehicle.md`). */
const THROWN: readonly number[] = [19, 20, 21, 22, 24, 25, 26, 27, SKILL.MEDICINE_BALL]

/** The two charges (0x47B423..0x47B42A). */
const CHARGES: readonly number[] = [37, 38]

/** The weapon in hand comes out (`Pig::ReadyWeapon(1)`). */
export const drawWeapon = (core: BattleCore, pig: Pig): void => {
  core.ownAim.draw(pig, pig.holding, core.indoors.inside(pig) !== null)
}

/**
 * The weapon goes away (`Pig::ReadyWeapon(0)`): on foot the pig's aim is levelled,
 * in a mount the barrel is, in silence (0x469317..0x46932B, 0x46934E). Nothing is
 * when the weapon was not out (0x46915C, 0x4692B6), so a gun the last MEDICINE
 * BALL was thrown under stays up.
 */
export const stowWeapon = (core: BattleCore, pig: Pig): void => {
  const housing = core.indoors.inside(pig)
  if (!core.ownAim.putAway(pig, housing !== null)) return
  if (housing !== null && barrelOf(housing.mount, housing.kind) !== null) housing.tilt = 0
}

/**
 * What the last round leaves, once it is away.
 *
 * Thrown, it takes the weapon out of the hand itself (`THROWN`). In a mount, a gun
 * with no clip is put away in the step it is fired, which lowers the barrel: the
 * tail of `Pig::Attack` (0x46A4CB..0x46A4FB) for the MEDIC DART and the mount's own
 * shells, the end of the burst (0x479E96..0x479EC3) for 45 and 46. On foot the
 * same put-away waits for the turn's end (lib/game/battle/turnEnd.ts).
 */
export const lastRoundAway = (core: BattleCore, acting: Pig): void => {
  const { holding } = core.state
  if (holding === null || !core.ownAim.out(acting)) return
  if (THROWN.includes(holding)) {
    if (amountOf(acting.carrying, holding) === 0) core.ownAim.letGo(acting)
    return
  }
  const housing = core.indoors.inside(acting)
  if (housing === null || !weaponOf(holding).aims || core.shots.bursting()) return
  if (amountOf(isEmplaced(holding) ? housing.magazine : acting.carrying, holding) === 0) stowWeapon(core, acting)
}

/** The uses that take the weapon out of the hand whatever is left: a charge laid, a
 * mine from the turn's second on (0x47B363..0x47B37F), and 58 and 59 called
 * (0x47CD3F, 0x47CD6B). Asked once the mines laid are counted. */
export const usedOutOfHand = (core: BattleCore, acting: Pig, pressed: Pig['holding']): void => {
  if (pressed === null) return
  const mine = isMine(pressed) && core.state.minesLaid >= 2
  if (mine || CHARGES.includes(pressed) || STRIKE_CARGO.has(pressed)) core.ownAim.letGo(acting)
}

/**
 * The pig's own aim after the sights have moved. On foot it is theirs, and a pitch
 * key pressed over a weapon that does not aim puts it to 0 (0x46A8E0, 0x46A942); in
 * a mount it takes the same change the barrel did (0x46A821, 0x46A8B6), and that key
 * levels the barrel (0x440202, 0x49B710).
 */
export const followSights = (core: BattleCore, acting: Pig, mayAct: boolean): void => {
  const { ownAim, sights, state, intent } = core
  if (!ownAim.out(acting)) return
  const housing = core.indoors.inside(acting)
  if (weaponOf(state.holding).aims) {
    if (housing === null) ownAim.set(acting, sights.angle())
    else if (sights.handed() !== 0) ownAim.move(acting, sights.handed())
    return
  }
  if (!mayAct || intent.aim === 0) return
  if (housing === null) ownAim.set(acting, 0)
  else housing.tilt = 0
}
