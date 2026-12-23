// Pigs THROWN — the only pigs in this engine that move without being driven.
//
// Play: "мины не отбрасывают — как и тнт", and then "также мины и думаю гранаты
// тоже не отбрасывают — так что это общая проблемма." Right on both counts, and
// the reason was never the blast: the whole engine had exactly ONE locomotion
// state, the acting pig's (lib/game/battle.ts), so there was nowhere to put a
// velocity for anybody else. This module is that somewhere.
//
// It owns no physics of its own. A thrown pig is a pig in the AIR, which
// `updateLocomotion` already knows how to be — the flight, the obstacles, the
// bounce off the ground, the landing and the getting up are all in there
// (lib/game/locomotion.ts `fly`), and the exe agrees that the two are the same
// state: `UpdateMovement` returns at once when the pig's state is 5 (0x46b205),
// so a pig in the air gets no walking and no turning and the physics owns it
// until it lands.
//
// **The ACTING pig is not in here.** It has a locomotion state already and the
// battle drives it; a fling for that one goes straight onto `loco.airborne`,
// which is the same flight a jump takes. Two states for one pig would fight over
// its position, and the one that lost would drag it back to the ground.
//
// Pure, seconds and game space (Y-DOWN) like the rest of lib/game.

import { caughtGettingUp, createLocomotion, updateLocomotion } from './locomotion'
import type { LocomotionState } from './locomotion'
import { chargeLanding } from './falling'
import { tripOnContact } from './mineContact'
import type { Mines } from './mines'
import { crushWedged } from './crush'
import { fromExeSpeed } from './ballistics'
import type { Obstruction } from './obstacles'
import { isDead } from './health'
import type { Pig } from './game'
import type { Random } from './random'
import type { TerrainQuery } from './terrain'
import type { Emit } from './events'

export interface TumbleWorld {
  query: TerrainQuery
  /** Every pig on the field. */
  pigs: () => Pig[]
  /** The map's own objects — a flung pig hits a crate the way a jumping one
   * does. */
  obstacles: Obstruction
  /** The minefields: a flying body's touch on the landscape sets off the mine
   * in the tile under it (lib/game/mineContact.ts). */
  mines: Pick<Mines, 'tread'>
  /** The battle's stream: a bounce off a wall tile draws off it
   * (lib/game/landing.ts `bounceKick`). */
  random: Random
  /** The training ground spares a hard landing the way it spares any hit
   * (lib/game/falling.ts → health.ts). */
  training: boolean
  /**
   * Every crate that lies and every other pig this one's flight touches where the
   * step has just put it (lib/game/battle/crateMeeting.ts, pigMeeting.ts).
   * OPTIONAL — a spec about one flight has nobody to meet.
   */
  meets?: (flyer: Pig, flight: LocomotionState) => void
  /**
   * Whether this pig is mad and released, so a throw out of a wall turns it to
   * face the throw (`Pig::EjectFromWall`, 0x46FC85..0x46FCAB;
   * lib/game/locomotion.ts `loose`): the madness's to answer
   * (lib/game/madness.ts `loose`). OPTIONAL — a spec about one flight needs no
   * madness, and nobody is then turned.
   */
  facesThrow?: (pig: Pig) => boolean
}

/** A throw, as the velocity it starts with — game space, up is −Y. Built by
 * the THROWER: the melee's is `flingVelocity` (the exe's own 45°), a blast's
 * is `blastThrow` (lib/game/blast.ts: across along the bearing from the
 * burst, up twice as hard). */
export interface Velocity {
  vx: number
  vy: number
  vz: number
}

export interface Tumbles {
  /**
   * Throw this pig with `velocity` — whoever throws says HOW, this only owns
   * the flight. Throwing one that is already in the air REPLACES what it had:
   * a second blast catching a pig mid-flight is the last word on where it goes.
   *
   * `ejected` wears the FLYING clip for the whole arc (a melee hit, a wall's
   * throw-out); `struck` is a BULLET's knockdown — the exe plays clip 39
   * "Bouncing on B-Hind" AT the impact (0x478AC4), so the flight starts
   * already `touched` and wears the bounce from its first frame.
   */
  fling(pig: Pig, velocity: Velocity, ejected?: boolean, struck?: boolean): void
  /** One frame of every flight. */
  update(delta: number): void
  /** How many are in the air — what a turn cannot be handed over through
   * (lib/game/battle.ts `settling`). */
  live(): number
  /** Whether THIS pig is being thrown right now. */
  has(pig: Pig): boolean
  /** …and whether it is still in the AIR: `has` runs on through the get-up. */
  aloft(pig: Pig): boolean
  /**
   * Take over a flight somebody else started: a pig on its way home that has walked
   * off an edge (lib/game/walkHome.ts). It is not a throw, so it is not `hurled`.
   * Or one about to start: a passenger a carrier stood on a wall tile, on the wedge
   * clock past the throw, which the first frame here throws (lib/game/ejectPig.ts).
   */
  adopt(pig: Pig, state: LocomotionState): void
  /**
   * The state a flight is stepping, or undefined when this pig is not being thrown:
   * what the line's arm moves when it puts a body back (lib/game/walkHome.ts).
   */
  flight(pig: Pig): LocomotionState | undefined
  /** This flight is over where it stands: the body has left the world, killed past
   * the map's bound (lib/game/walkHome.ts). */
  drop(pig: Pig): void
  /** Where each one is, for a spec to measure — a flight is a thing nothing else
   * can see. */
  at(): { pig: number; y: number; vx: number; vy: number; vz: number }[]
  clear(): void
}

/**
 * **45° UP, along the bearing.** `0x200` of 4096, which is what the engine hands
 * `0x4a9100` at every site that throws a pig about: the melee's knockback
 * (0x4786c1, `weapons/melee.md`), a pig shoved by another body (0x477695,
 * 0x4781cd, 0x4783ff), and the map object at 0x44050c that pushes every pig
 * around it as it goes. Five call sites, one pitch.
 */
export const PITCH = Math.PI / 4

/**
 * **HOW HARD A PIG IS THROWN OFF THE HEAD IT CAME DOWN ON: 0x40 a frame**, 45°
 * up, SET over whatever it had: a jumping, falling or thrown pig on its own
 * facing (0x477842, lib/game/battle/pigMeeting.ts), one under a canopy any way
 * at all (0x477695, lib/game/canopyLanding.ts).
 */
export const OFF_A_PIG_SPEED = fromExeSpeed(0x40)

/** The velocity a throw of this speed and bearing comes to — spherical, the way
 * `0x4a9100` builds it, and up is −Y. `pitch` is the call's second argument,
 * radians up: the knocks' 45° unless a site hands another (the fire-rain
 * droplet's 0x384, lib/game/droplet.ts). */
export const flingVelocity = (speed: number, bearing: number, pitch: number = PITCH): Velocity => ({
  // Heading 0 faces +Z and x is its sine, which is the convention the walk and
  // the jump's own push already use (lib/game/locomotion.ts).
  vx: Math.cos(pitch) * speed * Math.sin(bearing),
  vy: -Math.sin(pitch) * speed,
  vz: Math.cos(pitch) * speed * Math.cos(bearing)
})

export function createTumbles(world: TumbleWorld, emit: Emit): Tumbles {
  const { query } = world
  /** One locomotion state per pig in the air, by id. */
  const flying = new Map<number, LocomotionState>()

  return {
    fling(pig, velocity, ejected = false, struck = false) {
      // Built where the pig IS, standing on whatever it is standing on — a pig
      // blown off a crate must not be measured from the ground under it
      // (lib/game/locomotion.ts `Footing`).
      const state =
        flying.get(pig.id) ??
        createLocomotion(query, pig.position.x, pig.position.z, pig.heading, {
          y: pig.position.y,
          obstruction: world.obstacles
        })
      state.x = pig.position.x
      state.z = pig.position.z
      state.y = pig.position.y
      // …facing the way the pig faces: the flight writes its heading back onto
      // the pig every frame (`update`), so whoever put the pig somewhere new
      // (lib/game/battle/flight.ts `airDrop`) is heard here.
      state.heading = pig.heading
      // The line holds the acting pig alone, and that one's flight is not in here
      // (`terrain/boundary.md`): this is how a blast throws a pig past it.
      state.heldAtLimit = false
      const { vx, vy, vz } = velocity
      // `bouncing` is what makes it read as being thrown rather than jumping:
      // the clip is the BOUNCE and the landing bounces on before it settles
      // (lib/game/locomotion.ts). `ejected` swaps that clip for the FLYING
      // one — which is what a MELEE hit wears, the exe putting a struck pig
      // through 0x470c70 and that arm calling for clip 38 (0x470cf5), the
      // same clip a pig thrown out of a wall gets.
      // …and `hurled`: every throw in the exe enters the FLYING state
      // (0x470c70), which is the one the ground can hurt on arrival
      // (lib/game/falling.ts).
      state.airborne = {
        vx,
        vy,
        vz,
        bouncing: true,
        pushIn: null,
        ejected,
        touched: struck,
        hurled: true,
        gettingUp: caughtGettingUp(state)
      }
      state.getUp = 0
      flying.set(pig.id, state)
      // Nothing is announced HERE: the clip the pig will wear is the one the first
      // frame of the flight picks, and `update` announces it the moment it
      // changes. Saying anything now would only be the standing clip again.
    },
    update(delta) {
      for (const [id, state] of [...flying]) {
        const pig = world.pigs().find((one) => one.id === id)
        if (!pig) {
          flying.delete(id)
          continue
        }
        const was = state.clip
        // A landing in a wall throws the pig out of it, which turns a mad one
        // (0x46FC85..0x46FCAB): asked every step, so a madness that ends in the
        // air is heard.
        state.loose = world.facesThrow === undefined ? false : world.facesThrow(pig)
        // Nothing is DRIVEN here: no walk, no turn, no jump. The exe skips the
        // whole movement update for a pig in the air and so does this.
        updateLocomotion(state, query, { walk: 0, turn: 0, jump: false }, delta, world.obstacles, world.random)
        pig.position = { x: state.x, y: state.y, z: state.z }
        // …and the way it faces: a blast's spin turns it in the air
        // (lib/game/spin.ts), and this is the pig's one owner while it flies.
        pig.heading = state.heading
        // …and what it makes of every crate and pig it is in now, where it now is.
        world.meets?.(pig, state)
        // Its touch on the landscape finds a mine before anything else is made of
        // it: the pig's ground contact reads the tile first (0x476D62), ahead of
        // the landing it hands on to (lib/game/mineContact.ts).
        tripOnContact(pig, state, world.mines, emit)
        // A hard arrival costs its flat four — a thrown pig is FLYING and the
        // ground charges it per qualifying contact (lib/game/falling.ts).
        chargeLanding(pig, state, world.training, emit)
        // …and a body skimming a wall tile with its feet down runs the wedge
        // clock, which can crush it (lib/game/crush.ts).
        crushWedged(pig, state, emit)
        // A dead pig still flies — it is a body, and the exe throws corpses about
        // as happily as anything else — but it must not be told to stand up out of
        // its own dying clip.
        if (state.clip !== was && !isDead(pig)) {
          emit({ kind: 'clip', pig: pig.id, index: state.clip, once: state.commit })
        }
        // Down for good — but NOT gone until it is back on its feet. The
        // landing hands out `getUp` (lib/game/locomotion.ts `fly`), and the
        // only thing that burns it and HOLDS the get-up clip is `ground()`,
        // which nothing else runs for a pig that is not acting. Deleting on
        // the landing frame was the invisible knockdown play reported ("свин
        // даже не шелохнулся"): the very next battle frame found
        // `tumbles.has(pig)` false and stamped IDLE over a get-up that had
        // lived one step. So the record stays — and both dressing loops keep
        // skipping the pig — until the get-up has run down. A DEAD body keeps
        // none: its dying clip is not a stand-up (the `isDead` guard above),
        // and the corpse flow waits on `tumbling` (lib/game/corpses.ts).
        if (state.airborne === null && (state.getUp <= 0 || isDead(pig))) flying.delete(id)
      }
    },
    live: () => flying.size,
    has: (pig) => flying.has(pig.id),
    aloft(pig) {
      const state = flying.get(pig.id)
      return state !== undefined && state.airborne !== null
    },
    adopt(pig, state) {
      flying.set(pig.id, state)
    },
    flight: (pig) => flying.get(pig.id),
    drop(pig) {
      flying.delete(pig.id)
    },
    at: () =>
      [...flying].map(([pig, state]) => ({
        pig,
        y: state.y,
        vx: state.airborne?.vx ?? 0,
        vy: state.airborne?.vy ?? 0,
        vz: state.airborne?.vz ?? 0
      })),
    clear() {
      flying.clear()
    }
  }
}
