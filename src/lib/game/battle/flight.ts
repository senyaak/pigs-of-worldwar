// The acting pig's own FLIGHT. Everybody else's is `tumbles`
// (lib/game/tumble.ts); the acting pig's lives on `state.loco`, so the battle
// steps it, and starts it when a blow throws the pig.

import { PIG_DROP_SPEED } from '../airship'
import { fromExeSpeed } from '../ballistics'
import { crushWedged } from '../crush'
import { chargeLanding } from '../falling'
import type { Pig } from '../game'
import { isDead } from '../health'
import { ANIM, caughtGettingUp, isFlying, updateLocomotion, wedgedAt } from '../locomotion'
import type { LocomotionState } from '../locomotion'
import { tripOnContact } from '../mineContact'
import type { Point } from '../pose'
import type { Spin } from '../spin'
import type { Velocity } from '../tumble'
import type { BattleCore } from './core'
import { dropDoorClip, inTheDoor } from './doorClip'
import { meetCrates } from './crateMeeting'
import { meetPigs } from './pigMeeting'

/**
 * The acting pig's own FLIGHT, advanced wherever the frame happens to be.
 *
 * Its walk lives at the bottom of `update`, past three branches that return
 * early — the beat after a blow, the beat that ends the turn, and the turn a
 * weapon has spent — and a blast can throw the pig inside any of them. Play saw
 * both halves of that: "сначала взрыв… а потом толчёк" (the flight frozen for
 * the length of the beat, then finished afterwards) and "динамит не толкает" (a
 * charge whose fuse runs out during the end-of-turn beat, where the flight was
 * dropped outright).
 *
 * Nothing is DRIVEN here — no walk, no turn, no jump — which is the same rule
 * `tumble` follows for everybody else and the exe's own (0x46b205).
 */
export const flyOn = (core: BattleCore, delta: number): void => {
  const { state } = core
  // …and the LANDING is part of the flight. This used to return the moment
  // `airborne` cleared — but `fly()` clears it on the very frame the pig
  // touches down, leaving `getUp` (0.44 s) with nobody to burn it: outside
  // the driving frame `ground()` was never reached, so a pig flung late in
  // a turn lay in the landing pose until the handover re-dressed it (play:
  // "остаётся в позе полёта на земле, пока ход не перейдёт к другому").
  // The null intent of `stepUndriven` is what `tumble.ts` feeds everybody
  // else's get-up.
  if (flying(core)) stepUndriven(core, delta)
}

/**
 * The ACTING pig's last ground contact: a mine under it first
 * (lib/game/mineContact.ts), then charged if it qualifies — a flying arrival
 * over the gate costs its flat four (lib/game/falling.ts) — and its wedge
 * clock, past 250 frames: crushed, which ends its turn the way any death of the
 * acting pig does (lib/game/crush.ts). The contact sits on `loco` from the last
 * frame's flight and is cleared by the charge, or by the next locomotion frame.
 */
export const answerContact = ({ game, mines, training, emit, state }: BattleCore): void => {
  tripOnContact(game.currentPig, state.loco, mines, emit)
  chargeLanding(game.currentPig, state.loco, training, emit)
  crushWedged(game.currentPig, state.loco, emit)
}

/** Whether anybody is in the air — the acting pig's flight or another's, a
 * get-up after one not counted: that pig is asleep in the exe, and no wait is
 * for it. */
export const anyoneAloft = ({ tumbles, everyone, state }: BattleCore): boolean =>
  state.loco.airborne !== null || everyone().some((pig) => tumbles.aloft(pig))

/** Whether the acting pig is in the air or getting up after a landing. */
const flying = ({ state }: BattleCore): boolean => state.loco.airborne !== null || state.loco.getUp > 0

/**
 * **THE WALL THROUGH START OF TURN**: the acting pig wedged under its card
 * (`wallThrow`); true while it is in the air or getting up, and then the card
 * does not stand it about.
 */
export const wallAtTurnStart = (core: BattleCore, delta: number): boolean =>
  core.game.starting && wallThrow(core, delta)

/**
 * One step of the acting pig in a beat nobody drives, when it is wedged or
 * already thrown; true while it is in the air or getting up.
 *
 * The exe's world step runs every pig's update in every mode (0x4A8982), so the
 * wedge count goes on under the card and in the settle beat, and the throw past
 * 25 comes then (`movement/walls.md`, 0x46D8A9..0x46D901). The walk that counts
 * it here is the driving frame's, which those hold off
 * (lib/game/battle/dress.ts, `startingBeat`; lib/game/battle/settleBeat.ts).
 *
 * Not a pig inside something, nor a dead one, whose count the update skips
 * (0x46D755..0x46D77C), nor one whose own legs are stepping it
 * (lib/game/madRun.ts, lib/game/walkHome.ts).
 */
export const wallThrow = (core: BattleCore, delta: number): boolean => {
  const { game, query, scenery, indoors, madRun, walkHome, state } = core
  const pig = game.currentPig
  if (isDead(pig) || indoors.inside(pig) !== null) return false
  if (madRun.running(pig) || walkHome.walking(pig)) return false
  const { x, y, z } = state.loco
  if (!flying(core) && !wedgedAt(query, scenery.obstacles, x, y, z)) return false
  stepUndriven(core, delta)
  return flying(core)
}

/** One step of the acting pig with nobody driving it, dressed for a flight or a
 * get-up when it is in one. */
const stepUndriven = (core: BattleCore, delta: number): void => {
  const { game, query, scenery, anim, state } = core
  const wasFlying = flying(core)
  updateLocomotion(
    state.loco,
    query,
    { walk: 0, turn: 0, jump: false },
    delta,
    // The map's objects; the pigs it meets are answered below.
    scenery.obstacles,
    core.random
  )
  game.moveCurrentPig(state.loco.x, state.loco.y, state.loco.z, state.loco.heading)
  // …and what it makes of every crate and every pig it is in now: this pig's flight
  // is the one lib/game/tumble.ts does not step.
  meetCrates(core, game.currentPig, state.loco)
  meetPigs(core, game.currentPig, state.loco)
  // …and a pig only standing wedged keeps the clip it is standing in.
  if (!wasFlying && !flying(core)) return
  // The driving frame's own rule (further down `update`): a COMMITTED clip
  // — the landing's get-up — is started once and left to play out; worn as
  // a loop it never reads as finished, which both froze the pose and let
  // `settling()` hand the turn over on top of it.
  if (state.loco.commit) {
    if (!anim.animating(game.currentPig)) anim.playOnce(game.currentPig, state.loco.clip)
  } else if (!anim.animating(game.currentPig)) {
    anim.setClip(game.currentPig, state.loco.clip)
  }
}

/** This pig's flight, wherever it is stepped; null for one not in the air, a
 * get-up after a landing included. */
export const flightOf = ({ game, state, tumbles }: BattleCore, pig: Pig): LocomotionState | null => {
  const flight = pig === game.currentPig ? state.loco : tumbles.flight(pig)
  return flight === undefined || flight.airborne === null ? null : flight
}

/** The velocity a pig is moving at (`Battle.motion`): its flight's — the acting
 * pig's on `state.loco`, anybody else's in `tumbles` — and none for a body on
 * the ground, the get-up after a landing included. What a bullet's knock adds
 * to (lib/game/bullets.ts `Knock`). */
export const motionOf = (core: BattleCore, pig: Pig): Velocity => {
  const { game, tumbles, state } = core
  const flight = pig === game.currentPig ? state.loco : tumbles.flight(pig)
  if (flight === undefined || flight.airborne === null) return { vx: 0, vy: 0, vz: 0 }
  const { vx, vy, vz } = flight.airborne
  return { vx, vy, vz }
}

/** A pig THROWN by a blow (`Battle.fling`): the acting pig's flight goes on
 * `state.loco`, anybody else's to `tumbles`. */
export const fling = (
  core: BattleCore,
  pig: Pig,
  velocity: Velocity,
  ejected = false,
  struck = false,
  /** Where the flight STARTS, when the pig was put somewhere the walk did not
   * take it — the jetpack's pilot thrown off the top of its pack
   * (lib/game/jetpack.ts), a pig put out of a broken building
   * (lib/game/wreck.ts). */
  from?: Point
): void => {
  const { game, tumbles, emit, state } = core
  // A round's knockdown is for a pig not FLYING yet: one that is keeps its clip
  // and takes the velocity alone (0x478AA6..0x478AAE).
  const flight = pig === game.currentPig ? state.loco : tumbles.flight(pig)
  const flew = flight === undefined ? null : flight.airborne
  if (struck && flew !== null && isFlying(flew)) {
    ejected = flew.ejected === true
    struck = flew.touched === true
  }
  emit({
    kind: 'flung',
    pig: pig.id,
    at: { x: pig.position.x, y: pig.position.y, z: pig.position.z },
    vx: velocity.vx,
    vy: velocity.vy,
    vz: velocity.vz
  })
  if (pig !== game.currentPig) {
    tumbles.fling(pig, velocity, ejected, struck)
    showKeptSpin(core, pig)
    return
  }
  // The acting pig's flight is `loco`'s, and `bouncing` is what tells the
  // clip chain it was thrown rather than jumped (lib/game/locomotion.ts);
  // `struck` starts it already touched, the bullet's own knockdown clip.
  const { vx, vy, vz } = velocity
  if (from) {
    // A pig put out of a mount it was still climbing to climbs no more: the
    // putter-out clears `[pig+0x2FC]` and shoots nothing (0x46A5B0,
    // `objects/airship-boarding.md`), and it flies in the tumbling clip.
    if (inTheDoor(state, pig)) {
      dropDoorClip(state)
      state.doorSkill = null
      core.anim.setClip(pig, ANIM.EJECTED)
    }
    state.loco.x = from.x
    state.loco.y = from.y
    state.loco.z = from.z
    // …facing the way it was put: the flight writes its own heading back onto
    // the pig every frame (`flyOn`), so the pig's alone would not last. A pig put
    // out of a wreck faces the way it was moved (lib/game/wreck.ts); the
    // jetpack's pilot is put where it already faces.
    state.loco.heading = pig.heading
  }
  // `hurled` — a thrown body is FLYING and the ground can hurt it on
  // arrival, the acting pig no less than anyone (lib/game/falling.ts).
  state.loco.airborne = {
    vx,
    vy,
    vz,
    bouncing: true,
    pushIn: null,
    ejected,
    touched: struck,
    hurled: true,
    gettingUp: caughtGettingUp(state.loco)
  }
  state.loco.getUp = 0
  showKeptSpin(core, pig)
}

/**
 * **Into the flying state from where it is** (0x470C70): the tumbling clip 0x26 at
 * once (0x470CF5), whichever beat dresses the pig next, and no velocity written
 * (0x470C70..0x470D0E), so it goes on with the `velocity` it is handed as its own.
 */
export const tumbleInPlace = (core: BattleCore, pig: Pig, velocity: Velocity): void => {
  core.anim.setClip(pig, ANIM.EJECTED)
  fling(core, pig, velocity, true)
}

/** The spin blasts left on it while it lay dead turns a pig that is up and flying
 * (0x46EACA; lib/game/corpses.ts, `keepSpin`). A corpse is only thrown. */
const showKeptSpin = (core: BattleCore, pig: Pig): void => {
  if (!isDead(pig)) spin(core, pig, core.corpses.takeSpin(pig))
}

/**
 * A SPIN added to a pig a blast has thrown (`Battle.spin`, lib/game/spin.ts):
 * onto the flight that carries it, the acting pig's on `state.loco`, anybody
 * else's in `tumbles`. The exe keeps it on the pig and adds every blast's to
 * what is there (0x40A3F4..0x40A414); a corpse is not flying, and only the flying
 * arm ever reads it (0x46EACA), so its is kept for when it is
 * (lib/game/corpses.ts, `keepSpin`).
 */
export const spin = (core: BattleCore, pig: Pig, amount: Spin): void => {
  const { game, tumbles, corpses, state } = core
  if (isDead(pig)) {
    corpses.keepSpin(pig, amount)
    return
  }
  const flight = pig === game.currentPig ? state.loco : tumbles.flight(pig)
  if (flight === undefined) return
  flight.spin += amount
}

/**
 * A body's flight STOPPED where it is (`Battle.still`): the acting pig's on
 * `state.loco`, anybody else's in `tumbles`. What a corpse's dying in the water
 * asks for when it starts, the exe's 0x4A9EE0 handing the body zero vectors
 * (0x46F614, `damage/dying-body.md`; lib/game/corpses.ts).
 */
export const still = (core: BattleCore, pig: Pig): void => {
  const { game, tumbles, state } = core
  if (pig !== game.currentPig) {
    tumbles.drop(pig)
    return
  }
  state.loco.airborne = null
  state.loco.getUp = 0
}

/**
 * A pig LET GO by a SPECIAL OPS airship (`Battle.airDrop`): put with its soles
 * `at`, facing `heading`, and falling at the ten a frame straight down that
 * `Pig::DropFromAirship` sets (0x471640, `objects/airship.md`;
 * lib/game/airship.ts). The acting pig's fall goes on `state.loco`, wearing
 * the drop's clip until it first touches; anybody else's to `tumbles`.
 */
export const airDrop = (core: BattleCore, pig: Pig, at: Point, heading: number): void => {
  const { game, tumbles, state } = core
  pig.position.x = at.x
  pig.position.y = at.y
  pig.position.z = at.z
  pig.heading = heading
  const vy = fromExeSpeed(PIG_DROP_SPEED)
  if (pig !== game.currentPig) {
    tumbles.fling(pig, { vx: 0, vy, vz: 0 })
    return
  }
  state.loco.x = at.x
  state.loco.y = at.y
  state.loco.z = at.z
  state.loco.heading = heading
  // `hurled`: the drop's `[pig+0x224]` lands through the FLYING branch, fall
  // damage and all (0x477179 → 0x47724B, lib/game/falling.ts).
  state.loco.airborne = {
    vx: 0,
    vy,
    vz: 0,
    bouncing: true,
    pushIn: null,
    touched: false,
    hurled: true,
    dropped: true
  }
  state.loco.getUp = 0
}
