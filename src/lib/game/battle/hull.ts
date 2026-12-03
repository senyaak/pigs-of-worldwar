// A VEHICLE: the keys drive the hull and the pig rides it (lib/game/drive.ts),
// and a moving hull runs over whoever it meets (lib/game/ram.ts).

import { driveStep, hullTurn } from '../drive'
import { HULL_SHAPES, hullBlocked } from '../hullBody'
import { leanDriven } from '../hullLean'
import { boxHeight, setDownBox } from '../hullSetDown'
import type { Pig } from '../game'
import type { Building } from '../indoors'
import { createLocomotion } from '../locomotion'
import { ramOver, ramWasAttack } from '../ram'
import type { BattleCore } from './core'

/** One frame of the hull the acting pig is driving. */
export const driveHull = (
  core: BattleCore,
  acting: Pig,
  driving: Building,
  delta: number
): void => {
  const { game, query, scenery, indoors, tumbles, emit, everyone, intent, state } = core
  // **THE HULL IS WHAT MOVES**, and the pig is carried by it. The box in
  // the collision world moves too, or a driven tank would go on blocking
  // the tile it was parked in and pass through everything else
  // (lib/game/obstacles.ts, `moveTo`).
  const centre = (driving.box.top + driving.box.bottom) / 2
  const hull = {
    kind: driving.kind,
    x: driving.box.x,
    y: centre,
    z: driving.box.z,
    // The box's yaw is the model's, a quarter turn off the heading this
    // engine walks along — `hullTurn` is the pair of them.
    heading: driving.box.turn + Math.PI / 2,
    // …and leaning the way it has so far: the step goes through it.
    lean: driving.lean
  }
  // The hull's BODY, a box round the middle of its own, turned by the yaw it
  // is tested at and the lean it has so far, against anything solid that is
  // not the hull itself (lib/game/hullBody.ts)…
  const shape = HULL_SHAPES[driving.kind]
  const height = boxHeight(driving.box)
  const ground = (x: number, z: number): number => query.height(x, z)
  const went = driveStep(
    hull,
    {
      query,
      blocked: (x, y, z, heading) =>
        hullBlocked(scenery.obstacles, driving.id, shape, {
          x,
          y,
          z,
          turn: hullTurn(heading),
          pitch: driving.lean.pitch,
          roll: driving.lean.roll
        }),
      // …and SET DOWN on the ground under its five probes, turned by its yaw
      // and the lean it has so far: the exe sets it down before that frame's
      // lean (0x49E7FC, then 0x49E808; lib/game/hullSetDown.ts).
      setDown: (x, z, heading) => {
        const box = setDownBox({ x, z, turn: hullTurn(heading) }, driving.lean, shape, height, ground)
        return (box.top + box.bottom) / 2
      }
    },
    { walk: intent.walk, turn: intent.turn },
    delta
  )
  const turned = hullTurn(hull.heading)
  // Whoever is inside, the driver too, is seated at the hull's new middle and
  // heading by the move, and carried down or up with it (lib/game/indoors.ts,
  // `driveTo`): the exe's per-frame seat 0x49A490.
  const lowered = hull.y - centre
  indoors.driveTo(
    driving,
    {
      x: hull.x,
      z: hull.z,
      turn: turned,
      top: driving.box.top + lowered,
      bottom: driving.box.bottom + lowered
    },
    everyone()
  )
  scenery.obstacles.moveTo(driving.id, driving.box)
  // …and it LEANS with the ground where it now stands, unless something solid
  // took the frame back (lib/game/hullLean.ts). A frame with a key down is a
  // frame the drive ran, moved or not: the exe's motion register.
  if (intent.walk !== 0 || intent.turn !== 0) {
    leanDriven(driving.lean, driving.box, shape, ground, delta, went.undone)
  }
  // **Only a MOVING hull touches anybody** — the exe's own rule, and it is
  // one instruction there: the ram arm bails unless `[veh+0xC0]` is
  // non-zero (lib/game/ram.ts).
  if (went.moved) {
    const over = ramOver(
      driving.box,
      driving.kind,
      acting,
      {
        pigs: everyone,
        training: core.training,
        fling: (pig, velocity) => tumbles.fling(pig, velocity, false, true),
        friendly: (pig) => game.currentPlayer.pigs.includes(pig),
        board: (pig) =>
          indoors.board(
            pig,
            driving,
            createLocomotion(query, pig.position.x, pig.position.z, pig.heading)
          )
      },
      emit
    )
    // **RUNNING SOMEBODY OVER IS AN ATTACK.** Play: "если наехать на когото
    // — будет урон и конец хода — считается атакой." So it spends the
    // turn's one blow and ends the turn, exactly as firing a weapon does —
    // and it needs saying here because nothing else about it goes through
    // `attack.ts`: there is no skill in hand, no `used` answer, and the
    // ladder never runs. Twenty points arrive from the hull instead.
    //
    // **Picking a chum up does NOT**, and the manual is why: "the troop
    // carriers can be handy for picking up a group of your chums and
    // driving them all across the map in one go." A group, in one go — so
    // the first pickup cannot be the end of the turn. Only the knock is a
    // blow. `[play]` + `[manual]`.
    if (ramWasAttack(over)) {
      state.struck = true
      state.spent = true
    }
  }
}
