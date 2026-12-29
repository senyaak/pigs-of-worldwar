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
import { ANIM, dropGetUp, TURN_REQUEST, TURN_SPEED } from '../locomotion'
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
    const { indoors, state, anim } = core
    const turn = request / TURN_REQUEST
    const housing = indoors.inside(pig)
    if (housing !== null) {
      if (housing.mount === 'building' && buildingTurns(housing.kind)) turnGun(core, housing, turn, seconds)
    } else if (offTheGround(core)) return
    else {
      pig.heading += turn * TURN_SPEED * seconds
      if (stepsRound(core, pig)) {
        dropGetUp(state.loco)
        anim.drive(pig, ANIM.TURN, turn, seconds)
      }
    }
    // The camera and the legs read the walk's own heading in the beats that drive
    // nobody.
    state.loco.heading = pig.heading
  }
})

/**
 * Whether the turn of a burst moves the pig's feet: clip 4, TURN, run at the turn's
 * share of a held key's, backwards for a turn to the left (0x46C36F..0x46C406,
 * reached from the update after each turn, 0x46D55C).
 *
 * Not in the water, where a wet point with the feet down puts no clip on
 * (0x46C39B..0x46C3B7). Not off the ground, where `Pig::Turn` raises no bit
 * (0x46AF3E) and the update's walk leaves at its head (0x46B1FE..0x46B205). Nor in a
 * mount: there `Pig::Turn` hands the request to the mount and raises no bit for the
 * pig (0x46AF4C..0x46AF6C). The held view of a gun would stop it too, camera mode
 * 0x0E (0x46C388..0x46C395), but the press has put the camera in mode 4
 * (0x46946D..0x469477).
 *
 * What the pig wears is asked only whether it is clip 4 (0x46C3B9..0x46C3E7), so the
 * turn takes the place of any other clip, one that would play out included: the
 * get-up of a pig thrown mid-burst and down again (0x471544).
 */
const stepsRound = (core: BattleCore, pig: Pig): boolean =>
  !core.indoors.holdsBody(pig) && !offTheGround(core) && !core.state.loco.swimming

/** True while its burst has the pig's clip, which `Gunner.turn` puts on and moves:
 * nothing else is to dress it then. */
export const dressBurst = (core: BattleCore, pig: Pig): boolean =>
  core.shots.turning(pig.id) !== 0 && stepsRound(core, pig)

/**
 * One frame of a standing pig whose burst runs: its clip stands still on the frame
 * the press found it on, and no other is picked. True while it does.
 *
 * With the burst's flag up the pig's update runs the burst and leaves (0x46E438, then
 * 0x46E43D), ahead of the stand and its picker (0x46F237..0x46F4EA), so 8's three
 * rounds leave from one pose, the kick of the arms aside. Asked only of a pig that
 * stands: a flight's clip and a get-up's play on (`[gap]`
 * senyaak/pigs-of-worldwar#1803).
 */
export const standsInBurst = (core: BattleCore, pig: Pig): boolean => {
  if (!core.shots.inBurst(pig.id)) return false
  core.anim.hold(pig)
  return true
}
