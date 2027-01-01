// WHAT THE HANDS DO once the pig is placed — the blade, the heal, the tiptoe,
// the disguise, the last resort, the gauge and the fuse, the weapon coming out
// and the sights — all of it after the move, because it comes off the HAND bone.

import { barrelCamFor } from '../barrelCam'
import type { Pig } from '../game'
import { switchedRow } from '../handRow'
import { isDead } from '../health'
import { NOTHING_HIT, scopeAnswer } from '../scopeRay'
import { yawOfHeading } from '../targeting'
import { drawSeconds } from '../weaponDraw'
import { weaponOf } from '../weapons'
import type { Weapon } from '../weapons'
import { zoomsIn } from '../zoom'
import type { BattleCore } from './core'
import { dressArms } from './dress'
import { useWeapon } from './firing'
import { readyBarrel } from './gun'
import { drawsAtOnce, pigMayAct } from './mayAct'
import { drawWeapon, followSights, lastRoundAway, stowWeapon } from './weaponOut'

/** One frame of a draw under way, whose end settles the aim; the splash ends it at
 * once, the weapon in the hand and the aim left as it is (0x4702B1..0x470313). */
const drawOn = ({ sights, state }: BattleCore, delta: number): void => {
  if (state.readying === 0) return
  state.readying = state.loco.swimming ? 0 : Math.max(0, state.readying - delta)
  if (state.readying === 0 && !state.loco.swimming) sights.drawEnds(state.holding)
}

/** …and all the hands do in a beat nobody drives that leaves the weapon in them, the
 * settle beat and the one after a blow: the draw runs on and the arms go with the pig,
 * whose update runs in every mode (0x4A8982; the draw is asked before its flight,
 * 0x46E76E). A dead pig's arms are its dying clip's (0x46F711). */
export const restHands = (core: BattleCore, acting: Pig, delta: number): void => {
  if (isDead(acting)) return
  drawOn(core, delta)
  dressArms(core, acting, weaponOf(core.state.holding))
}

/** The hands' frame; answers the weapon in hand. */
export const advanceHands = (
  core: BattleCore,
  acting: Pig,
  delta: number,
  turning: number,
  barrel: readonly [number, number] | null
): Weapon => {
  const { anim, swings, heals, pockets, hides, sacrifice, firstAid, shockwave, emit, sights, attack, state } =
    core
  // The swing, after the pig has been placed: the blade's own points come off
  // the HAND bone, so where the pig is standing has to be settled first. It
  // may put the weapon away on the way out — the last bayonet.
  swings.update(delta, acting)
  // …and the heal's clip running out, which may put the hands away the same
  // way (lib/game/healing.ts).
  heals.update(delta, acting)
  // …and the tiptoe's, whose end is where the steal lands
  // (lib/game/pickpocket.ts).
  pockets.update(delta)
  // …and the disguise's, whose end is where the pig becomes the bush
  // (lib/game/hide.ts).
  hides.update(delta)
  // …and the gesture that ends the pig (lib/game/suicide.ts). It takes no
  // actor: the pig it is spending is the one it was begun with, and by the
  // time this lands the turn may already have moved on.
  sacrifice.update(delta)
  // …and the first-aid kit's fuse and clip, whose end is where the points go
  // back on (lib/game/firstAid.ts).
  firstAid.update(delta)
  // …and the shockwave's, whose end is where it bursts on the pig
  // (lib/game/shockwave.ts).
  shockwave.update(delta)
  // …and an air strike's, whose end is where the airship is sent
  // (lib/game/airStrike.ts).
  core.airStrike.update(delta)

  // The gauge and the fuse, after the pig has been placed for the same reason
  // a swing is: a shot starts by the HAND bone (lib/game/attack.ts).
  // A gauge let go is the weapon used.
  const used = acting.holding
  if (attack.update(delta, acting, state.holding)) useWeapon(core, acting, used)
  // …and the last round away takes the weapon out of the hand, each its own way.
  lastRoundAway(core, acting)
  // …and the sequence is over when there is nothing left in the air. The
  // camera comes back off the bullet by TELEPORTING behind the pig rather
  // than flying home from wherever it ended up.
  if (attack.settled()) emit({ kind: 'cameraReset' })

  // The weapon in hand, and where it points. Choosing one out of the menu is
  // what starts it: the exe plays the getting-it-out clip and only puts the
  // model in the hand once that has run (`Pig::ReadyWeapon` 0x469090).
  const weapon = weaponOf(acting.holding)
  const housing = core.indoors.inside(acting)
  if (acting.holding !== state.holding) {
    // The weapon-in-hand handler stamps mode 4's row: a player's change puts
    // the old skill away first, the computer's does not (lib/game/handRow.ts).
    state.handRow = switchedRow(state.holding, acting.holding, core.computerTurn(), state.handRow)
    // …and 34 opens its targeting view from mode 4 on that row, anything else
    // closes it (0x493BB0, lib/game/homingAim.ts). 34 stamps nothing, so the
    // row is the one the put-away left.
    core.homingAim.hand(acting, acting.holding, state.handRow)
    // The old one goes away before the new one comes out.
    stowWeapon(core, acting)
    state.holding = acting.holding
    if (state.holding !== null) drawWeapon(core, acting)
    // A weapon comes up pointing where its own record says: a rifle level, a
    // grenade already lobbing at 45°, one that does not aim at 0 — and no
    // further than the mount it is bolted to allows.
    sights.rearm(state.holding, barrel, housing !== null)
    // …and a building's barrel jumps to it, which keys the gun's motor
    // (lib/game/battle/gun.ts).
    readyBarrel(core, acting)
    // On foot only: `ReadyWeapon` puts no draw clip on a pig inside a mount, off
    // the ground or in the water, whose weapon is out at once
    // (0x4690D5..0x4690E7, 0x4691B1..0x4691D2), so nothing of the clip is heard
    // there and nobody heaves (lib/game/heave.ts).
    state.readying = drawsAtOnce(core) ? 0 : drawSeconds(acting.holding, core.clips)
    if (state.readying > 0) {
      anim.playOnce(acting, weapon.readyClip)
      sights.drawBegins(state.holding)
    }
  }
  drawOn(core, delta)

  // The rifle camera follows the hand while the view is down the barrel
  // (lib/game/scopeEye.ts)…
  const mayAct = pigMayAct(core)
  const scoped = sights.scoped(state.holding, mayAct) && !core.dropIn.running()
  core.scopeEye.update(acting, scoped)
  // …and the barrel cam takes the barrel it looks along off the picture, until
  // the key is let go (lib/game/hiddenBarrel.ts, 0x492E5D, 0x49290C)…
  core.hiddenBarrel.aim({
    held: core.intent.sighting,
    barrelCam: scoped && barrelCamFor(state.holding),
    carrier: housing === null ? null : housing.id
  })
  // …and the zooming two ask how far down the sights they may zoom: a ray from
  // the camera along its pitch and yaw, the aim and the pig's heading the
  // camera is drawn along (lib/game/scopeRay.ts, 0x495E64..0x495E75 →
  // 0x44F790 → 0x4A0550). No camera, no ray: the answer a miss gives.
  const eye = core.scopeEye.at()
  const ray =
    eye !== null && zoomsIn(state.holding)
      ? scopeAnswer(core.scopeWorld, { eye, pitch: sights.angle(), yaw: yawOfHeading(acting.heading) })
      : NOTHING_HIT

  // The aim, the zoom and the stick, at the END of the frame — so a shot
  // fired above left along the angle the player last saw (lib/game/sights.ts).
  sights.advance({
    holding: state.holding,
    mayAct,
    firing: attack.firing() !== null,
    turning,
    // …and the stick, which down the sights is read only on a pass no walk
    // key is down (0x495E7A, lib/game/scopeStick.ts).
    walkKeys: core.intent.walkKeys,
    pairs: core.intent.pairs,
    stick: core.stick.now,
    barrel,
    inside: housing !== null,
    delta,
    ray
  })
  // …and the pig's own aim with them (lib/game/ownAim.ts).
  followSights(core, acting, mayAct)
  return weapon
}
