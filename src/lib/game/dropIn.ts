// The level's opening: the pigs whose markers say so coming down under
// canopies onto their own spawn markers.
//
// `parachute.ts` is one descent and its derivation; this is the PHASE — who is
// up there, and the fact that NOTHING else in the battle runs until they are
// all down. That last part is the original's too: the pig update's parachute
// branch (exe 0x46ed23) advances the clip and returns, so there is no clock
// and no input while a pig is under a canopy. The battle asks `running()` every
// frame, which is why this cannot live behind a renderer.
//
// …and a pig that comes in later from OFF THE FIELD comes down through the
// same phase, at the top of the turn it is let in on (`arrive`;
// lib/game/battle/arrival.ts holds the turn while it does).
//
// Drop state lives HERE, keyed by pig, rather than as fields on the pig —
// arriving is a phase the battle passes through once, and nothing about
// standing and walking should carry a nullable canopy around forever.

import { ANIM, restingY } from './locomotion'
import { DropLift, createArrival, createDrop, cutChute, hangAt } from './parachute'
import type { DropState } from './parachute'
import { descendPig, loseCanopy, touchDown } from './canopyLanding'
import type { CanopyEnd, CanopyWorld } from './canopyLanding'
import type { Pig } from './game'
import type { Emit } from './events'

/** What a spec sees of the drop — a canopy coming down is not something an
 * assertion can watch. */
export interface DropInState {
  running: boolean
  pigs: { name: string; y: number; landed: boolean; canopy: boolean }[]
}

/** One pig on its way in. */
export interface Arrival {
  pig: Pig
  drop: DropState
  /** Whether a canopy is still over it. */
  chute: boolean
  /** Whether that canopy is one to be seen: not a generated level's
   * (`DropLift.Placed`). */
  drawn: boolean
  done: boolean
}

export interface DropIn {
  /**
   * One frame. Returns whether the phase is still going — while it is, the
   * battle does nothing else.
   *
   * `cut` is the player asking for the canopies to go: every one still up, on
   * every side, at once, which is what the exe's own button does — its
   * handler walks the whole pig list with no test of side (0x490C14,
   * 0x491154; `parachute/notes.md` § The player can cut the canopy). Whose
   * press it is does not matter: the player's FIRE reaches it on the
   * computer's turn too (lib/game/controls.ts, `machineTurnVerb`).
   */
  update(delta: number, cut: boolean): boolean
  /** Whether this pig is still on a canopy. */
  underCanopy(pig: Pig): boolean
  /** …and on one that is DRAWN, so that the camera looks it in the face rather
   * than following its shoulders. */
  canopyDrawn(pig: Pig): boolean
  /** A projectile in flight has touched this pig (lib/game/bodyTouch.ts,
   * `Canopies`): the canopy over it is lost, and true; nothing for a pig without one. */
  touched(pig: Pig): boolean
  /** Whether anyone is still coming down: what the opening card shows over. */
  running(): boolean
  /** Everyone still on their way in — what a renderer stands where the drop
   * says. A pig whose canopy has been CUT is still on this list: it is falling
   * free, and it still has to be drawn falling. */
  live(): readonly Arrival[]
  /**
   * Bring in a pig from OFF THE FIELD — the arrival 0x467820, read whole
   * (`parachute/drop-heights.md` § The arrival): lifted exactly 2560 above
   * where it waited (`createArrival`), the aeroplane at volume 70 (0x4678D6,
   * `anim/moment-sounds.md`), then `Pig::StartParachuting(1)` (0x4678DF), the
   * canopy WITH its sound.
   *
   * `rise` is how far over the ground under it the pig waited: nothing for a
   * pig the map started off the field, which waits on the ground it would
   * stand on; `RESPAWN_RISE` for one the score game sent back, which the
   * respawn left 0x40 over it (0x46767A, lib/game/respawn.ts).
   */
  arrive(pig: Pig, rise: number): void
  state(): DropInState
}

/**
 * Lift every pig that drops, each from the height its own lift means
 * (lib/game/parachute.ts, `DropLift`): the player's from the loader's pass,
 * everyone else's from the constructor's arm, 512 lower.
 *
 * Each lift is above where the pig was BUILT, read back off its body — its
 * marker, which may stand on a tower rather than the ground (0x466FF7..0x46701B,
 * 0x4a67a6; lib/game/muster.ts, `builtAt`).
 *
 * The spread is the exe's own `rand & 0x1ff`, rolled once per pig off the
 * battle's stream, so a squad arrives over a beat rather than all together.
 *
 * `dropOpened` hangs the canopy and nothing else: both lifts call
 * `StartParachuting` with 0, which plays no canopy sound
 * (parachute/drop-heights.md, 0x46702C; parachute/notes.md).
 *
 * A generated level's pig is not lifted: it stands under its canopy where the
 * first step lands it, ahead of the exe's first picture
 * (`parachute/generated-drop.md` § The landing). So no canopy is hung over it
 * and it is not posed under one; nothing is rolled for it either.
 *
 * `pigs` is who opens the level: none on a map with no canopy art, whose
 * squad stands on its markers. An arrival later comes down either way — a
 * pig that waited off the field has nowhere to have been standing.
 *
 * `world` is the landscape and every body a canopy can come down on, and what
 * becomes of the pig there (lib/game/canopyLanding.ts).
 */
export function createDropIn(pigs: Pig[], world: CanopyWorld, emit: Emit): DropIn {
  const { query } = world
  const arrivals: Arrival[] = []
  for (const pig of pigs) {
    if (pig.drop === null) continue
    if (pig.drop === DropLift.Placed) {
      arrivals.push({ pig, drop: hangAt(pig.position.y), chute: true, drawn: false, done: false })
      continue
    }
    const drop = createDrop(pig.position.y, world.random(), pig.drop)
    pig.position = { ...pig.position, y: drop.y }
    emit({ kind: 'dropOpened', pig: pig.id, sounded: false })
    emit({ kind: 'clip', pig: pig.id, index: ANIM.PARACHUTE, once: false })
    arrivals.push({ pig, drop, chute: true, drawn: true, done: false })
  }

  /** The phase is over for this pig the moment its canopy is: one thrown off
   * another, or fallen on past a side, is a flight of the battle's from here,
   * which the drop waits out (lib/game/battle/handover.ts). */
  const finish = (arrival: Arrival, end: CanopyEnd): void => {
    arrival.done = true
    touchDown(arrival.pig, end, arrival.chute, world, emit)
    arrival.chute = false
  }

  const under = (pig: Pig): Arrival | undefined => {
    const arrival = arrivals.find((one) => one.pig === pig)
    return arrival?.chute ? arrival : undefined
  }

  return {
    update(delta, cut) {
      if (cut) {
        for (const arrival of arrivals) {
          if (arrival.done || !arrival.drop.chute) continue
          cutChute(arrival.drop)
          arrival.chute = false
          emit({ kind: 'dropCut', pig: arrival.pig.id })
          // What 0x4678f0 plays: the flying clip, and it keeps it until
          // something stops the fall.
          emit({ kind: 'clip', pig: arrival.pig.id, index: ANIM.JUMP_MIDDLE, once: false })
        }
      }
      let busy = false
      for (const arrival of arrivals) {
        if (arrival.done) continue
        busy = true
        const end = descendPig(arrival.drop, world, arrival.pig, delta)
        if (end !== null) finish(arrival, end)
      }
      return busy
    },
    underCanopy: (pig) => under(pig) !== undefined,
    canopyDrawn: (pig) => under(pig)?.drawn === true,
    touched(pig) {
      const arrival = arrivals.find((one) => one.pig === pig && !one.done && one.chute)
      if (arrival === undefined) return false
      finish(arrival, loseCanopy(arrival.drop))
      return true
    },
    running: () => arrivals.some((arrival) => !arrival.done),
    live: () => arrivals.filter((arrival) => !arrival.done),
    arrive(pig, rise) {
      const drop = createArrival(restingY(query, pig.position.x, pig.position.z) - rise)
      pig.position = { ...pig.position, y: drop.y }
      // The aeroplane first (0x4678D6), then the canopy and its sound
      // (0x4678DF): `StartParachuting` with 1 plays P_CHUTE (0x471755).
      emit({ kind: 'arrived', pig: pig.id })
      emit({ kind: 'dropOpened', pig: pig.id, sounded: true })
      emit({ kind: 'clip', pig: pig.id, index: ANIM.PARACHUTE, once: false })
      arrivals.push({ pig, drop, chute: true, drawn: true, done: false })
    },
    state: () => ({
      running: arrivals.some((arrival) => !arrival.done),
      pigs: arrivals
        .filter((arrival) => !arrival.done)
        .map((arrival) => ({
          name: arrival.pig.name,
          y: arrival.pig.position.y,
          landed: arrival.drop.landed,
          canopy: arrival.chute
        }))
    })
  }
}
