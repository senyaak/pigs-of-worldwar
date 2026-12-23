// A VEHICLE: the keys drive the hull and the pig rides it (lib/game/drive.ts),
// a pig, a crate or another hull in its way stops it (lib/game/hullBody.ts),
// and a pig it touches is run over or taken aboard (lib/game/ram.ts).

import { driveStep, hullTurn, hullTurnShare } from '../drive'
import { MotorAxis } from '../gunMotor'
import { hullContacts } from '../hullBody'
import { HULL_SHAPES } from '../vehicles'
import type { HullContact } from '../hullBody'
import { leanDriven, leanDrivenTo } from '../hullLean'
import { colliderBox, colliderPose } from '../hullCollider'
import { boxOnGround } from '../hullGround'
import { setDownBody, setDownGround } from '../hullSetDown'
import { cellsOf } from '../mapCells'
import type { Pig } from '../game'
import type { Building } from '../indoors'
import { mountCentre } from '../mountCentre'
import { ramOver, ramWasAttack } from '../ram'
import { hullOthers } from './bodies'
import type { BattleCore } from './core'
import { fling } from './flight'
import { meetCrates } from './hullCrates'
import { scuffPieces, shovePieces } from './pieceBump'
import { tossFrom } from './toss'

/** One frame of the hull the acting pig is driving. */
export const driveHull = (
  core: BattleCore,
  acting: Pig,
  driving: Building,
  delta: number
): void => {
  const { game, query, scenery, indoors, tumbles, emit, everyone, intent, state, reaction } = core
  // **A drive or turn request raises the engine's key**, the motion register's
  // bits 0x0F, before the motion and whatever it does: the drive slot for any
  // walk (0x49B9A4, 0x49B9BD), the turn slot for a turn that halves to more
  // than nought (0x49B9E9..0x49B9FF). The engine reads it (lib/game/hullEngine.ts).
  if (intent.walk !== 0 || hullTurnShare(intent.turn) !== 0) driving.motorKeys.add(MotorAxis.Drive)
  // **THE HULL IS WHAT MOVES**, and the pig is carried by it. The box in
  // the collision world moves too, or a driven tank would go on blocking
  // the tile it was parked in and pass through everything else
  // (lib/game/obstacles.ts, `moveTo`). Its height is its BODY's, which its
  // collider is centred on (lib/game/hullCollider.ts).
  const centre = mountCentre(driving).y
  const hull = {
    kind: driving.kind,
    x: driving.box.x,
    y: centre,
    z: driving.box.z,
    // The box's yaw is the model's, a quarter turn off the heading this
    // engine walks along — `hullTurn` is the pair of them.
    heading: driving.box.turn + Math.PI / 2,
    // …and leaning the way it has so far: the step goes through it.
    lean: { pitch: driving.lean.pitch, roll: driving.lean.roll }
  }
  // The hull's BODY, its kind's box about the body, turned by the yaw and the
  // lean it is tested at, against anything solid that is not the hull itself —
  // the map's boxes, the other hulls' own boxes, the crates and the pigs
  // (lib/game/hullBody.ts)…
  const shape = HULL_SHAPES[driving.kind]
  const ground = (x: number, z: number): number => query.height(x, z)
  // The set-down's probes stand on the exe's own whole ground (0x49E529,
  // 0x49E52E); the lean's corners still ask the plane (lib/game/hullLean.ts).
  const probed = setDownGround(cellsOf(query))
  const others = hullOthers(core)
  // …and what it touched, with where it stood when it did: the touch that takes
  // the frame back is the one whose contacts reach the pigs' and the pieces'
  // `OnHit` (0x49E913), so at most one test a frame finds any.
  const met: { contact: HullContact; x: number; y: number; z: number }[] = []
  const frame = driveStep(
    hull,
    {
      query,
      blocked: (x, y, z, heading, lean) => {
        const contact = hullContacts(scenery.obstacles, others, driving.id, shape, {
          x,
          y,
          z,
          turn: hullTurn(heading),
          pitch: lean.pitch,
          roll: lean.roll
        })
        if (contact.touched) met.push({ contact, x, y, z })
        return contact.touched
      },
      // …and SET DOWN on the ground under its five probes, turned by its yaw
      // and the lean it has so far: the exe sets it down before that frame's
      // lean (0x49E7FC, then 0x49E808; lib/game/hullSetDown.ts).
      // The height it is set down from is the one the frame began with: the
      // box has not moved yet (0x49E720 reads the body's own height).
      setDown: (x, z, heading) =>
        setDownBody({ x, z, turn: hullTurn(heading) }, driving.lean, shape, probed, centre),
      // …and LEANED there, before the box is tested again (0x49E808, then
      // 0x49E82A; lib/game/hullLean.ts).
      lean: (x, z, heading, from) => leanDrivenTo(from, { x, z, turn: hullTurn(heading) }, shape, ground, delta)
    },
    { walk: intent.walk, turn: intent.turn },
    delta
  )
  const turned = hullTurn(hull.heading)
  // Whoever is inside, the driver too, is seated at the hull's new place and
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
  // …and it LEANS as the drive left it: with the ground where it now stands,
  // or as it was when something solid took the frame back (lib/game/hullLean.ts).
  // A frame with a key down is a frame the drive ran, moved or not: the exe's
  // motion register.
  if (intent.walk !== 0 || intent.turn !== 0) {
    leanDriven(driving.lean, hull.lean)
    // **…and its ground contact is what the frame's LAST gather met**, the
    // gate of the water sink (lib/game/hullWater.ts). `[exe]`
    // objects/vehicle-collision.md § Where it runs, 0x49E7A0: a frame the
    // drive ran gathers where it moved to (0x49E7AC) and, if that touched
    // nothing, again once set down and leaned (0x49E81B). A gather that meets
    // another body leaves `[veh+0x105]` at 0 (0x49E28D, 0x49E335 → 0x49E351)
    // and undoes the frame (0x49E7CE, 0x49E82A); one that meets none writes 1
    // only if the heightfield counted a corner of the box, as it stands after
    // that set-down and lean (0x49E337; lib/game/hullGround.ts).
    driving.onGround = !frame.undone && boxOnGround(colliderPose(driving), shape, probed)
  }
  // Its body in the collision world goes with it, leaned as it now is: what a
  // pig walks into and a round stops in (lib/game/obstacles.ts).
  scenery.obstacles.moveTo(driving.id, colliderBox(driving))
  // **A pig the hull touched is run over or taken aboard**, and the frame is
  // taken back all the same (lib/game/ram.ts). Only a frame the drive RAN
  // reaches here — a key down, the exe's own `[veh+0xC0]` (0x478092) — and
  // the settle's touches never do (lib/game/battle/lean.ts).
  for (const { contact, x, y, z } of met) {
    // A piece of scenery something has loosened is knocked loose and shoved
    // (lib/game/battle/pieceBump.ts), and pays for the touch…
    shovePieces(core, driving.id, { x, y, z }, contact.solids)
    scuffPieces(core, driving.id, contact.solids, { inUpdate: true })
    // …and a crate is the driver's, or goes up (lib/game/battle/hullCrates.ts).
    meetCrates(core, driving, contact.solids)
    // **…but one on its way home from past the edge throws the HULL**, and is
    // not run over: its `OnHit` takes the state-2 arm and returns before the ram
    // (0x477539, lib/game/battle/toss.ts).
    const tossed = tossFrom(core, driving, contact.pigs)
    const touched = everyone().filter((pig) => contact.pigs.includes(pig.id) && !tossed.includes(pig))
    const over = ramOver(
      { x, z },
      driving.kind,
      acting,
      touched,
      {
        training: core.training,
        // …through the battle's seam, which hands a corpse got up the spin a
        // blast left on it (lib/game/battle/flight.ts).
        fling: (pig, velocity) => fling(core, pig, velocity, false, true),
        revive: core.revival.revive,
        friendly: (pig) => game.currentPlayer.pigs.includes(pig),
        taken: (pig) => reaction.taken(pig.id),
        // …its disguise shed first (0x478236; lib/game/hide.ts).
        board: (pig) => {
          core.hides.reveal(pig.id)
          core.ejects.climbIn(pig, driving)
        }
      },
      emit
    )
    // **RUNNING SOMEBODY OVER IS AN ATTACK.** Play: "если наехать на когото
    // — будет урон и конец хода — считается атакой." So it ends the turn,
    // exactly as firing a weapon does —
    // and it needs saying here because nothing else about it goes through
    // `attack.ts`: there is no skill in hand, no `used` answer, and the
    // ladder never runs. Twenty points arrive from the hull instead.
    //
    // **Picking a chum up does NOT**, and the manual is why: "the troop
    // carriers can be handy for picking up a group of your chums and
    // driving them all across the map in one go." A group, in one go — so
    // the first pickup cannot be the end of the turn. Only the knock is a
    // blow. `[play]` + `[manual]`.
    if (ramWasAttack(over)) state.spent = true
  }
}
