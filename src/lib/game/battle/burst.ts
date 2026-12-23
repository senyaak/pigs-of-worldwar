// THE SHOOTER BEHIND A BURST: what the burst routine 0x479BD0 does to the pig
// frame by frame (`weapons/fire/burst.md`) — 8 RIFLE BURST's kick, the machine
// guns' and flame throwers' sweep, of the pig on foot and of the pillbox round one
// — and what a pig it turns wears. When is lib/game/bullets.ts's, how much is
// `Cadence`'s (lib/game/projectile.ts).
//
// Nothing gives any of it back: the pig stays facing where the last turn left it,
// and the sights where the last kick did, a burst cut short included (0x467BD6).

import type { Gunner } from '../bullets'
import type { Pig } from '../game'
import { buildingTurns } from '../gunTurn'
import { ANIM, TURN_REQUEST, TURN_SPEED } from '../locomotion'
import type { BattleCore } from './core'
import { turnGun } from './gun'
import { offTheGround, pigMayAct } from './mayAct'
import { mountedShot } from './mountedShot'

/** The burst's hold on the acting pig: nobody else ever fires, and the turn waits
 * for the burst's end (lib/game/battle/waits.ts, `settling`). */
export const createGunner = (core: BattleCore): Gunner => ({
  line: (pig) => ({ aim: core.sights.angle(), mounted: mountedShot(core, pig) ?? undefined }),
  // `ChangeAimAngle(16)`, gated on `MayAct` like any change of the aim (0x46A803):
  // a pig knocked off its feet or into the water is not kicked, and fires on.
  kick(pig, units) {
    if (!pigMayAct(core)) return
    core.sights.kick(units, pig.holding)
    core.ownAim.set(pig, core.sights.angle())
  },
  // `Pig::Turn` (0x46AF30): the mount turned in a mount's seat, nothing in the air
  // (0x46AF3E), the heading on foot. Its other gate, the attack's clip (0x46AF43),
  // is never up here: no burst gun has one (0x469711..0x469718).
  turn(pig, request, seconds) {
    const { indoors, state } = core
    const turn = request / TURN_REQUEST
    const housing = indoors.inside(pig)
    if (housing !== null) {
      if (housing.mount === 'building' && buildingTurns(housing.kind)) turnGun(core, housing, turn, seconds)
    } else if (offTheGround(core)) return
    else pig.heading += turn * TURN_SPEED * seconds
    // The camera and the legs read the walk's own heading in the beats that drive
    // nobody.
    state.loco.heading = pig.heading
  }
})

/**
 * What a pig its burst turns wears: clip 4, TURN, run at the turn's share of a held
 * key's, backwards for a turn to the left (0x46C36F..0x46C406, reached from the
 * update after each turn, 0x46D55C). False when the burst turns it not at all.
 *
 * Not in the water or off the ground, where that arm puts no clip on
 * (0x46C39B..0x46C3B7), nor in a mount, whose pig's update runs none (0x46E112).
 */
export const dressBurst = (core: BattleCore, pig: Pig): boolean => {
  const { anim, shots, indoors, state } = core
  const request = shots.turning(pig.id)
  if (request === 0 || indoors.holdsBody(pig) || offTheGround(core) || state.loco.swimming) return false
  anim.setClip(pig, ANIM.TURN)
  anim.pace(pig, request / TURN_REQUEST)
  return true
}
