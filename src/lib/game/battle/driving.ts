// THE ACTING PIG PLACED: walked, turned with a gun or carried by a hull, then
// crates collected and mines found underfoot.

import { aimRadians } from '../aim'
import { FRAME_SECONDS } from '../ballistics'
import { offItsFeet } from '../doorway'
import type { Pig } from '../game'
import { winded } from '../exertion'
import { isDead, woundBand } from '../health'
import { leans } from '../hullLean'
import { TURN_REQUEST, feetDownAt, heldOffGround, updateLocomotion } from '../locomotion'
import type { LocomotionState } from '../locomotion'
import { buildingTurns } from '../gunTurn'
import { mountArmed, mountBarrel } from '../mounts'
import { withPigs } from '../obstacles'
import { total } from '../scopeKeys'
import { outOfPhysics } from './bodies'
import type { BattleCore } from './core'
import { climbingToAirship, glideOn, inTheDoor } from './doorClip'
import { turnGun } from './gun'
import { stepIntoWalkers } from './homeThrow'
import { driveHull } from './hull'
import { pigMayAct } from './mayAct'
import { meetPigs } from './pigMeeting'
import { endAfterMove } from './runOut'
import { dryInside } from './swimmer'
import { committed } from './waits'
import { walkGrantFor } from '../walkGrant'

/** The pig moved for this frame; answers the turn and the barrel the sights need. */
export const drivePig = (
  core: BattleCore,
  acting: Pig,
  delta: number
): { turning: number; barrel: readonly [number, number] | null } => {
  const {
    game,
    query,
    scenery,
    indoors,
    mineTread,
    tumbles,
    emit,
    everyone,
    intent,
    sights,
    attack,
    state
  } = core
  // **COMMITTED takes the whole of input, and it starts at the FIRE press.**
  // Play: "после нажатия стрелять должно отключаться полностью управление — а
  // не только прыжок, вообще всё."
  if (committed(core)) {
    state.jumpRequested = false
    sights.push(0)
  }
  // …and a pig INSIDE a building is not driven at all: not the walk, not the
  // turn, and the jump above has already been spent on the door. The exe
  // switches its body off outright (`[body+0x44] |= 1`). The FIRE key still
  // reaches it, because SKIP TURN is the whole of what a shelter offers and it
  // is used like any other skill.
  // Nobody DRIVES through a door: in, out, or already inside.
  const sheltered =
    indoors.holdsBody(acting) || state.climbing === acting || state.leaving?.pig === acting
  // **…and at a gun the keys turn the GUN.** A PILLBOX puts a weapon in the
  // hands of whoever is inside it (lib/game/buildings.ts, `buildingSkills`),
  // and left and right turn the whole building, a BIG_GUN's too — the barrel
  // has no yaw of its own and the pig inside is seated at the building's
  // heading (lib/game/gunTurn.ts, lib/game/battle/gun.ts). Nobody WALKS in
  // there: there is nowhere to walk to.
  const housing = indoors.inside(acting)
  const emplaced = housing && mountArmed(housing.mount, housing.kind) ? housing : null
  const gun = housing?.mount === 'building' && buildingTurns(housing.kind) ? housing : null
  /**
   * …and a VEHICLE is the one mount that goes somewhere. The keys drive the
   * HULL rather than the pig: the walk is the throttle and the turn is the
   * tracks, and the pig's own heading follows the hull (lib/game/drive.ts).
   * The gun does not ask the pig: it points where the hull and its barrel do,
   * the hull's lean included (lib/game/barrel.ts, `barrelBearing`).
   *
   * A flying airship is the exception: the keys raise its request byte and its
   * flight never reads it (0x49A81E..0x49A826; `objects/airship-boarding.md`).
   */
  const driving = housing !== null && leans(housing) ? housing : null
  /** How far this mount's gun elevates — half a pig's in a pillbox, and a
   * tank's turret twice that but only upwards (lib/game/mounts.ts). */
  const barrel = emplaced ? mountBarrel(emplaced.mount, emplaced.kind) : null
  const walking = committed(core) || sheltered ? 0 : intent.walk
  // A pig inside anything does not turn itself: the GUN turns, or the HULL,
  // and the pig comes round with it.
  const turning = committed(core) || sheltered ? 0 : intent.turn
  // The SIGHTS are a different control set, not a locked one. The one thing
  // the aim view does take away is the JUMP: the exe routes input through its
  // own branch while the aim bit is down (0x4928dc).
  const mayAct = pigMayAct(core)
  const scoped = sights.scoped(state.holding, mayAct)
  if (scoped) state.jumpRequested = false

  // Down the sights the turn keys drive the SCOPE, and so does the stick
  // (lib/game/scopeStick.ts): both come back out of the sights as the requests
  // `Pig::Turn` gets, and it hands them to the pig on its feet or to the
  // PILLBOX it sits in (0x46AF56..0x46AF63), so the camera, the model and the
  // shot read them off one heading and cannot disagree (lib/game/sights.ts).
  const scoping = scoped && attack.firing() === null
  const asked = sights.turnStep({
    holding: state.holding,
    mayAct,
    firing: attack.firing() !== null,
    turning: gun !== null && !committed(core) ? intent.turn : turning,
    pairs: intent.pairs,
    barrel,
    delta
  })

  state.loco.x = acting.position.x
  state.loco.z = acting.position.z
  state.loco.heading = acting.heading + aimRadians(gun === null ? total(asked) : 0)
  // Its steps into objects are remembered on the pig itself (lib/game/sidestep.ts).
  state.loco.steps = acting.steps
  // The WOUND rides the drive: the stride, the run cycle and the unarmed
  // stand all key on it (lib/game/locomotion.ts, WOUND_SPEED). Written
  // every frame because a mine can move the band mid-walk.
  state.loco.wounded = woundBand(acting.health)
  // …and so does the GRANT, the record's share of the walk
  // (lib/game/walkGrant.ts): one state serves every pig of the turn.
  state.loco.walkGrant = walkGrantFor(acting.record)
  state.loco.armed = state.holding !== null
  // …and so does the WIND: 250 on the counter stands it in the same clip
  // (lib/game/exertion.ts).
  state.loco.winded = winded(acting)
  let tried: LocomotionState['tried'] = null
  /** Whether it left the ground by a jump just now, its feet down up to there. */
  let offItsStep = false
  // **A pig on its climb to a flying airship, or hanging where that ended, takes
  // no step**: the walk would stand it on the ground, or swim it in the water,
  // thousands of units below, and `state.loco` is what the camera follows. In any
  // other mount the step only keeps a pig nobody sees on the ground at the mount.
  if (climbingToAirship(state, acting) || indoors.hanging(acting)) {
    offItsFeet(state.loco)
  } else {
    // The squad is in the way too: every pig but the acting one, as the body
    // its own spawn marker measured (lib/game/obstacles).
    //
    // **…but not one out of the physics.** `Pig::TryMove`'s sweep meets no body with
    // bit 0 of `[body+0x44]` (`movement/sweep.md`, 0x406A3F), and nor does the look
    // ahead: a pig in a mount or on its way in, a hidden one, a dying one
    // (`outOfPhysics`, lib/game/battle/bodies.ts). A corpse still lying,
    // the one a lost turn left, is in the way like anyone.
    //
    // **WALKING ONLY.** In the air the pigs it meets are answered by its flight's
    // own contacts, below, its jump's as much as a throw's.
    const walks = state.loco.airborne === null
    const out = outOfPhysics(core)
    const bodies = walks ? everyone().filter((pig) => pig !== acting && !out(pig)).map((pig) => ({ ...pig.position })) : []
    const { x, y, z, jumpReadyIn } = state.loco
    updateLocomotion(
      state.loco,
      query,
      { walk: walking, turn: scoping ? 0 : turning, jump: sheltered ? false : state.jumpRequested },
      delta,
      walks ? withPigs(scenery.obstacles, bodies, { x, y, z }) : scenery.obstacles,
      core.random,
      // …and the look ahead meets the pigs it stands in as well.
      walks ? withPigs(scenery.obstacles, bodies) : scenery.obstacles
    )
    tried = state.loco.tried
    const { airborne } = state.loco
    offItsStep =
      walks && airborne !== null && airborne.pushIn !== null && feetDownAt(query, state.loco.x, state.loco.y, state.loco.z)
    // The count to the next jump starts where this one's mode 11 (0x492BA2) is over: at
    // the launch (0x47084B), and at the end of its step when that is in the water or off
    // an edge and there is none (0x4951DB; lib/game/battle/runOut.ts).
    if (state.loco.jumpReadyIn > jumpReadyIn) endAfterMove(core)
  }
  state.jumpRequested = false
  // …and the DOOR overrules all of it. The exe adds its own step to the body's
  // position every frame the clip runs (0x46e1a1), after the movement update
  // and regardless of what the ground said, which is what carries the pig into
  // the middle and back up out of it (lib/game/doorway.ts).
  glideOn(state, delta)
  // A mount standing on water has its pig out of it (lib/game/battle/swimmer.ts).
  if (indoors.holdsBody(acting)) dryInside(state.loco)
  // A pig going THROUGH a door is not being driven and is still MOVING: the
  // clip carries it, so its position follows `loco` for the whole of the glide.
  // Only one that is actually inside stops — it is not on the map at all then.
  if (!indoors.holdsBody(acting)) {
    game.moveCurrentPig(state.loco.x, state.loco.y, state.loco.z, state.loco.heading)
  } else if (driving && driving.flight === null && !committed(core) && !state.spent) {
    // …and one in the air answers no key: its update runs the airborne arm
    // instead of the drive (0x49A86D → 0x49A873, lib/game/battle/toss.ts). Nor
    // does one whose turn is over: running a pig over is `Game::EndTurn` there
    // and then (0x4781DF), and mode 13 reads no keys (0x49518A).
    driveHull(core, acting, driving, delta)
  } else if (gun && !committed(core)) {
    // Down the barrel cam by the sights' ramp or stick, a pass's request at a
    // time, and by the ordinary turn otherwise.
    if (scoping) {
      for (const { units, passes } of asked) turnGun(core, gun, units / TURN_REQUEST, passes * FRAME_SECONDS)
    } else turnGun(core, gun, intent.turn, delta)
  }
  // …and what it makes of every pig it is in now, its own jump included
  // (lib/game/battle/pigMeeting.ts).
  meetPigs(core, acting, state.loco)
  // …and a pig walking home that the step ran into throws it, unless the step took
  // it off its feet (lib/game/battle/homeThrow.ts).
  if (tried !== null && state.loco.airborne === null) stepIntoWalkers(core, acting, tried)
  // Walking INTO a crate is how one is collected; there is no button — and a
  // pig standing in a shelter is not walking into anything.
  if (!sheltered) {
    scenery.collect(acting, {
      computer: core.computer(game.players.indexOf(game.currentPlayer)),
      falling: new Set(core.airDrops.live().map((one) => one.id))
    })
  }

  // …and walking onto a MINE is how one is found. Every pig, not just the one
  // being driven — the exe asks it in the per-pig ground update — and only with
  // its feet DOWN: the tile under a pig in the air is not the tile it is
  // standing on (`[pig+0x382]`, lib/game/mines.ts). The trigger is one-shot, so
  // standing on the spot is safe once it has gone off, and the noise is the
  // whole warning the player gets.
  //
  // Which steps count is lib/game/mineTread.ts.
  for (const pig of everyone()) {
    // Nor does one standing INSIDE a building find any, which is where the
    // exe's own `[pig+0x382]` (feet down) would say the same thing.
    if (isDead(pig) || indoors.inside(pig)) {
      mineTread.forget(pig)
      continue
    }
    // …nor does a pig a blast has THROWN find one in mid-air: the tile under a
    // flying pig is not the tile it is standing on (lib/game/tumble.ts). What
    // its body TOUCHES on the way is its flight's contact, which finds a mine
    // the frame it touches (lib/game/mineContact.ts).
    // …nor one the door's clip carries: the arm is in the walk's own update, run only
    // for a pig that was asked to move (`[pig+0x318]`, 0x46D550..0x46D55C,
    // 0x46D728..0x46D734), and nobody is while a door's clip runs.
    const carried = inTheDoor(state, pig) || core.ejects.has(pig)
    // …nor one a slide beside a slope has left over it (lib/game/sidestep.ts).
    const over = heldOffGround(query, pig.steps, pig.position)
    // …but the step a jump was asked on ends on its feet, and the launch comes behind the
    // mine (0x46BFD9..0x46C169, 0x46C199; `movement/jump.md`).
    const inTheAir = pig === acting && state.loco.airborne !== null && !offItsStep
    const down = !carried && !over && !inTheAir && !tumbles.has(pig)
    if (mineTread.step(pig, down)) {
      emit({ kind: 'mineTripped', at: { ...pig.position } })
    }
  }
  return { turning, barrel }
}
