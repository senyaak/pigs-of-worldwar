// THE MOUNT'S GUN: a BIG_GUN or a PILLBOX turned whole by the keys
// (lib/game/gunTurn.ts), batting away the pigs it swings into and stopped by
// anything else (lib/game/gunSweep.ts), and the barrel of whatever the acting
// pig sits in tilted with its aim (lib/game/barrel.ts) or jumped by a weapon
// taken up. All three raise the gun's motor keys (lib/game/gunMotor.ts).

import { barrelOf, barrelTilt, isEmplaced } from '../barrel'
import { hullTurn } from '../drive'
import type { Pig } from '../game'
import { MotorAxis } from '../gunMotor'
import { gunTurnShare, gunTurnStep } from '../gunTurn'
import { sweepTurn } from '../gunSweep'
import type { Building } from '../indoors'
import { amountOf } from '../inventory'
import { weaponOf } from '../weapons'
import { outOfPhysics } from './bodies'
import type { BattleCore } from './core'

/**
 * One frame of a building the acting pig turns.
 *
 * The box at the new yaw is swept first (lib/game/gunSweep.ts): every pig in it
 * is batted away, and anything else in it keeps the old yaw (`objects/
 * buildings.md`, 0x4403F0..0x440571). A turn that stands moves the box, in the
 * engine's copy and the collision world's both, exactly as a driven hull's does
 * (lib/game/battle/hull.ts), and the pig inside comes round with it: moving a
 * mount seats whoever is in it at its new heading (lib/game/indoors.ts,
 * `driveTo`), the exe's per-frame seat 0x4400B0. The round does not ask the
 * pig: it leaves along the building's own heading (lib/game/barrel.ts,
 * `carrierHeading`), so the two always agree.
 */
export const turnGun = (core: BattleCore, gun: Building, delta: number): void => {
  const { game, scenery, indoors, tumbles, everyone, intent, emit } = core
  // Re-bucketing the collision world is only worth doing when it turned.
  if (intent.turn === 0) return
  // The motor's turn key: raised whenever the request over four is not nought,
  // before the sweep, so a blocked turn runs it too (`objects/buildings.md`,
  // 0x4402DD..0x4402F2).
  if (gunTurnShare(intent.turn) !== 0) gun.motorKeys.add(MotorAxis.Turn)
  // The box's yaw is the model's, a quarter turn off the heading this engine
  // walks along (lib/game/drive.ts, `hullTurn`).
  const turned = hullTurn(gunTurnStep(gun.box.turn + Math.PI / 2, intent.turn, delta))
  const swept = { ...gun.box, turn: turned }
  const { blocked } = sweepTurn(
    swept,
    {
      pigs: everyone,
      // Out of the physics, so never among the sweep's candidates
      // (lib/game/battle/bodies.ts) — the pig turning this gun among them.
      outOfReach: outOfPhysics(core),
      flying: (pig) => tumbles.aloft(pig),
      // The map's boxes — props, vehicles, the other buildings — and the
      // crates, which a pig walks through but the exe's sweep meets.
      others: (box) => [
        ...scenery.obstacles
          .around(box.x, box.z, Math.hypot(box.halfX, box.halfZ))
          .filter((one) => one.id !== gun.id),
        ...scenery.remaining().map((crate) => crate.body)
      ],
      fling: (pig, velocity) => tumbles.fling(pig, velocity, false, true),
      training: core.training,
      turner: game.currentPig.id
    },
    emit
  )
  // Blocked, the old yaw stands (0x440571) — and the pigs thrown stay thrown.
  if (blocked) return
  indoors.driveTo(gun, { ...gun.box, turn: turned }, everyone())
  scenery.obstacles.moveTo(gun.id, gun.box)
}

/**
 * The barrel of the mount the acting pig is in, brought into line with what
 * it holds and where the sights point — once a frame, after the sights have
 * moved, so what is drawn is the angle the next shot leaves along.
 *
 * A mount handed a change of aim raises its motor's aim key, at a stop as
 * much as anywhere: `Building::ChangeAim` raises it by the sign of the change
 * after its clamp, and only while the weapon in hand aims, which is when the
 * sights hand on anything at all (`objects/buildings.md` § The motor,
 * `weapons/emplaced.md`, 0x440200, 0x440258..0x44026D). A hull's
 * `Vehicle::ChangeAim` is the same shape, its bits 0x30 in the motion register
 * (`objects/vehicle-turret.md`, 0x49B6E7, 0x49B70E, 0x49B75C..0x49B771): a
 * TANK's or AM_TANK's turret motor (lib/game/hullEngine.ts).
 */
export const tiltBarrel = (core: BattleCore, acting: Pig): void => {
  const housing = core.indoors.inside(acting)
  if (!housing || !barrelOf(housing.mount, housing.kind)) return
  if (core.sights.handed() !== 0) housing.motorKeys.add(MotorAxis.Aim)
  housing.tilt = lastSpent(core, acting) ? 0 : barrelTilt(core.state.holding, core.sights.angle())
}

/**
 * Whether the pig's own weapon has gone with its last round: the exe puts it
 * away then, which lowers the barrel (0x469317) — the MEDIC DART in the step it
 * is fired, having no clip (0x46A4CB..0x46A4FB), the MEDICINE BALL at the end of
 * its throw (0x46E3EE..0x46E40D; `weapons/heal-from-vehicle.md`).
 */
const lastSpent = (core: BattleCore, acting: Pig): boolean => {
  const { holding } = core.state
  if (holding === null || isEmplaced(holding) || core.attack.striking()) return false
  return amountOf(acting.carrying, holding) === 0
}

/** The barrel of the pig whose weapon goes away with its turn: level, as putting
 * any weapon away leaves it (0x469317..0x46932B, 0x4692AE), and in silence. */
export const levelBarrel = (core: BattleCore, pig: Pig): void => {
  const housing = core.indoors.inside(pig)
  if (housing !== null && barrelOf(housing.mount, housing.kind)) housing.tilt = 0
}

/**
 * A weapon taken up or put away by the acting pig inside a building, `was`
 * being what it held before — called where the hand changes, after the sights
 * are rearmed and before `tiltBarrel` makes the jump.
 *
 * `Pig::ReadyWeapon` moves the barrel in one jump through `Building::ChangeAim`,
 * handing it the ready angle less where the barrel stands (`objects/barrels.md`
 * § What moves the angle: level for 45 and 46, 0x46927C; 45° up for anything
 * else, 0x469281). ChangeAim raises the motor's aim key by the sign of what it
 * is handed, and nothing for nought (`weapons/emplaced.md`, 0x4401D8,
 * 0x440258..0x44026D) — one frame's key, so a silent loop the next frame
 * stops, or a fading one lifted for a frame (lib/game/gunMotor.ts).
 *
 * Putting the weapon away levels the barrel and raises nothing: for the
 * acting pig the skill is set to 0 first (0x4944F0 at 0x469307), whose record
 * does not aim, so the level at 0x46934E takes ChangeAim's arm that zeroes the
 * angle with no key (0x440202). A change of weapon puts the old one away
 * before it takes the new one out (0x492A6E for a player, 0x49064F for the
 * computer), so the new one jumps from level: a BIG_GUN's shell raises the key
 * every time, the pillbox's 45 and 46 never.
 */
export const readyBarrel = (core: BattleCore, acting: Pig, was: Pig['holding']): void => {
  const housing = core.indoors.inside(acting)
  if (!housing || housing.mount !== 'building' || !barrelOf(housing.mount, housing.kind)) return
  // The put-away: levelled, in silence — only a record that aims can have
  // left it anywhere else.
  if (weaponOf(was).aims) housing.tilt = 0
  // The draw: only a record that aims jumps it (0x4691FF), by what it hands on.
  const holding = core.state.holding
  if (!weaponOf(holding).aims) return
  if (barrelTilt(holding, core.sights.angle()) !== housing.tilt) housing.motorKeys.add(MotorAxis.Aim)
}
