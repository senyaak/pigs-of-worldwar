// What the battle answers when asked — the scene's reading of a frame, and the
// input layer's of which control set is live.

import type { Battle, BattleView } from '../battle'
import { wholeHundredths } from '../battleClock'
import { layerSights, weaponLayer } from '../controls'
import { isGun } from '../projectile'
import type { Pig } from '../game'
import { isDead } from '../health'
import type { Visited } from '../passCamera'
import { pigMiddle } from '../pigBox'
import type { Spot } from '../pressCamera'
import type { BattleCore } from './core'
import { actingBarrel, actingCarried } from './doorClip'
import { waitLook } from './endTurnCamera'
import { pigMayAct } from './mayAct'
import { pigMayHaveMenu } from './menuGate'
import { selecting } from './selection'
import { clockShown } from './vehicleBlow'
import { committed, dropHolds } from './waits'

/** What a camera looks at for a pig, in the camera's frame: the ground plane and
 * height up (lib/game/pressCamera.ts). The exe looks at the pig's body: the
 * middle of its box, 160 over its feet (0x479860, `damage/dying-camera.md` § The
 * cut), or the mount's own for a pig that sits in one (0x440124..0x44018D,
 * 0x49A5F2..0x49A64D, `damage/dying-inside.md`). */
export const bodyOf = ({ indoors }: BattleCore, pig: Pig): Spot => {
  const body = indoors.seatedAt(pig) ?? pigMiddle(pig.position)
  return { x: body.x, y: -body.y, z: body.z }
}

/** Camera mode 3's subject (lib/game/passCamera.ts). */
const visitedOf = (core: BattleCore): Visited | null => {
  const { game, indoors, state } = core
  const pig = state.visited
  if (pig === null) return null
  return {
    pig: pig.id,
    body: bodyOf(core, pig),
    heading: pig.heading,
    fallen: isDead(pig),
    inside: actingCarried(core),
    returns: state.cameraReturns,
    look: state.leftLook,
    lying: state.hitLying === pig
  }
}

export const viewOf = (core: BattleCore): BattleView => {
  const { game, indoors, dropIn, intent, sights, attack, homingAim, state } = core
  const inside = indoors.inside(game.currentPig)
  const mayAct = pigMayAct(core)
  return {
    loco: state.loco,
    aimAngle: sights.angle(),
    scoped: sights.scoped(state.holding, mayAct) && !dropIn.running(),
    sighting: sights.sighting(state.holding) && !dropIn.running(),
    magnify: sights.magnify(),
    eye: core.scopeEye.at(),
    hiddenBarrel: core.hiddenBarrel.carrier(),
    readying: state.readying,
    mayAct,
    holding: state.holding,
    clockTick: state.clockTick.now,
    clockShown: clockShown(core),
    driving: intent.walk !== 0 || intent.turn !== 0,
    // The press view, until the sergeant's beat: that one puts the camera in
    // a mode of its own, 3, on the pig that earned the remark
    // (lib/game/sergeant.ts) — the end of a MEDIC's or a HIDE's hold.
    pressing: state.press !== null && state.sarge === null,
    pressCut: state.pressCut,
    firing: attack.firing(),
    target: homingAim.pose(),
    handRow: state.handRow,
    aftermath: waitLook(core),
    walkAway:
      state.walkAway === null ? null : { swimming: core.everyone().filter((pig) => core.drowning.soaked(pig) > 0).length },
    // The sergeant's beat, so the scene can hold the camera on the pig he is
    // talking about rather than snapping to the next turn's.
    sergeant: state.sarge !== null,
    missing: state.missed !== null,
    pregame: state.pregame,
    hurtWatch: state.hurtWatch === null ? null : state.hurtWatch.pig,
    visited: visitedOf(core),
    ending: state.ending,
    clock: wholeHundredths(state.clock),
    turnClock: wholeHundredths(state.clock - state.turnFrom),
    inside,
    carried: actingCarried(core),
    barrel: actingBarrel(core),
    aboard: inside === null ? 0 : indoors.occupants(inside.id),
    doorway: indoors.reachable(game.currentPig)
  }
}

/**
 * **The skill menu does not open** (`turns/kept-turn.md` § The skill menu
 * opens again): its opening asks the gate 0x468B90 (0x492A29;
 * lib/game/battle/menuGate.ts), which refuses a pig off the ground, wedged, in
 * the water or acting a skill out, and `[game+0x519]`, up from a planted
 * charge's wait to the turn's end (0x492A36; `chargeWait`) — 37 TNT, 38 SUPER
 * TNT, and a mine whose wait was forced.
 */
export const menuShut = (core: BattleCore): boolean =>
  !pigMayHaveMenu(core) || core.state.chargeWait

export const situationOf = (core: BattleCore): ReturnType<Battle['situation']> => {
  const { game, grenades, jetpack, guided, homingAim, dropIn, computerTurn, sights, attack, state } = core
  return {
    // Over everything: a mission that has ended has ended.
    ending: state.ending !== null,
    // …and the pregame card, under which the canopies come down uncut.
    pregame: state.pregame !== null,
    // …and under that, the opening DROP, which answers one key and no other
    // (lib/game/controls.ts). It is above `starting` because the beat's own
    // clock does not run while the squad is in the air.
    dropping: dropHolds(core),
    // …and a side MISSING its turn, whose card is not GET READY: the game's
    // own beat is set by the handover all the same, and no turn starts.
    missing: state.missed !== null,
    // …and the camera on a pig the turn's end left dying or badly hurt, mode
    // 15 or 16, whose arm takes any key past half its watch
    // (lib/game/hurtWatch.ts).
    watching: state.hurtWatch !== null,
    starting: game.starting && state.missed === null,
    // …and PIG SELECTION after it, under the SELECT PIG option
    // (lib/game/battle/selection.ts).
    selecting: selecting(core),
    // A gauge filling is its OWN control set rather than a hole in the lock,
    // which is what it was for a commit and what play corrected.
    charging: attack.charging(),
    // A GUIDED MISSILE in flight: the walk keys fly it and FIRE blows it up
    // (0x494829, lib/game/guided.ts).
    // …and so do 34's TARGETING VIEW: the walk keys move its cursor and FIRE
    // places the target (0x4916DA → 0x495690, lib/game/homingAim.ts).
    // …and a let-go JETPACK pilot under its canopy: the walk keys and the
    // stick drift it (0x494945, lib/game/canopySteer.ts).
    steering: guided.live() || homingAim.open() || jetpack.steerable(),
    // A shot is PARKED on the pig, and a second press of fire goes to it —
    // "пока граната летит, не могу взорвать её." The pointer and not what is
    // in the air: the battle input handler hands the press to the parked
    // shot and, with that nil, to the pig's own controls (0x494829,
    // lib/game/lobs.ts `parked`) — an AIRBURST's sub-shells falling with
    // nothing parked are not armed, a sinking grenade still parked is.
    // …and so does a JETPACK being ridden: the press lets go of it.
    armed: grenades.parked(game.currentPig.id) || jetpack.bailable(),
    // …and the camera a BLAST took: in the wait, the aim-view key and the
    // walk keys turn it by hand (0x495275 → 0x49647C, lib/game/blastCamera.ts).
    looking: core.blastCamera.open(),
    // …and the beat at the END of a turn takes control away too: mode 13 is
    // not a mode anybody drives in (lib/game/walkAway.ts). So does a turn a
    // weapon has SPENT: the blow is over, the handover has not happened yet,
    // and those few frames are not a last chance to walk (lib/game/spend.ts).
    // …and so does a DOOR: the clip carries the pig through it and nothing may
    // be driven, chosen or fired while it runs (`doorPlaying`, in `committed`;
    // lib/game/battle/waits.ts). Play found the hole by spamming the key —
    // "запрыгивание и выпрыгивание не блокирует ввод".
    locked:
      committed(core) ||
      // …and a skill the menu has fired, from the choice on (mode 11,
      // lib/game/battle/menuFire.ts).
      state.menuFire !== null ||
      state.spent ||
      state.aftermath !== null ||
      state.walkAway !== null ||
      state.hurtWatch !== null ||
      // …and so does the wade of a doused jetpack's pilot (lib/game/battle/wade.ts).
      state.wade !== null ||
      // …and the settle beat of a drop point or a vehicle's way out, owed or
      // running (lib/game/battle/settleBeat.ts).
      state.settle !== null ||
      state.settleOwed ||
      state.sarge !== null,
    sights: layerSights(weaponLayer(game.currentPig.holding)) && !dropIn.running(),
    downBarrel: isGun(game.currentPig.holding),
    // The input layer does not open the skill menu then (input/battleInput.ts).
    menuShut: menuShut(core),
    // The machine is playing: the input layer reads this and drives nothing
    // (input/battleInput.ts). ESCAPE still pauses — it never reaches the
    // rules to begin with.
    computerTurn: computerTurn(),
    othersWait: game.players.some((player, side) => player !== game.currentPlayer && !core.computer(side))
  }
}
