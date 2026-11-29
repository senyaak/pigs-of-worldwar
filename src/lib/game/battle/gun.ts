// THE MOUNT'S GUN: a BIG_GUN or a PILLBOX turned whole by the keys
// (lib/game/gunTurn.ts), batting away the pigs it swings into and stopped by
// anything else (lib/game/gunSweep.ts), and the barrel of whatever the acting
// pig sits in tilted with its aim (lib/game/barrel.ts).

import { barrelOf, barrelTilt } from '../barrel'
import { hullTurn } from '../drive'
import type { Pig } from '../game'
import { gunTurnStep } from '../gunTurn'
import { sweepTurn } from '../gunSweep'
import type { Building } from '../indoors'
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
  const { game, scenery, indoors, tumbles, corpses, everyone, intent, emit } = core
  // Re-bucketing the collision world is only worth doing when it turned.
  if (intent.turn === 0) return
  // The box's yaw is the model's, a quarter turn off the heading this engine
  // walks along (lib/game/drive.ts, `hullTurn`).
  const turned = hullTurn(gunTurnStep(gun.box.turn + Math.PI / 2, intent.turn, delta))
  const swept = { ...gun.box, turn: turned }
  const { blocked } = sweepTurn(
    swept,
    {
      pigs: everyone,
      // Out of the physics, so never among the sweep's candidates (0x406A3C,
      // `movement/sweep.md` § The candidates): a pig inside a mount — the one
      // turning this gun among them — a pig in disguise, a corpse whose dying
      // plays (state 7, 0x46F6F4) and a pig gone from the map (state 8,
      // 0x4682D5). A corpse still riding its blow is not out.
      outOfReach: (pig) =>
        indoors.inside(pig) !== null || pig.hidden || pig.gone || corpses.playingOut(pig),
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
  indoors.driveTo(gun, gun.box.x, gun.box.z, turned, everyone())
  scenery.obstacles.moveTo(gun.id, gun.box.x, gun.box.z, turned)
}

/**
 * The barrel of the mount the acting pig is in, brought into line with what
 * it holds and where the sights point — once a frame, after the sights have
 * moved, so what is drawn is the angle the next shot leaves along.
 */
export const tiltBarrel = (core: BattleCore, acting: Pig): void => {
  const housing = core.indoors.inside(acting)
  if (!housing || !barrelOf(housing.mount, housing.kind)) return
  housing.tilt = barrelTilt(core.state.holding, core.sights.angle())
}
