// A DART's flight: 17 MEDIC DART and 18 TRANQUILLISER DART, the two guns
// whose rounds water lets skim, flown frame by frame as the exe flies them
// (`weapons/fire/water-skip.md` § After the kick: where a dart goes).
//
// - Weightless and undragged at its launch speed until its age passes its
//   life, then plain gravity for good; the life never ends it. That, the
//   height clamp and the map's edge are every round's, lib/game/roundFlight.ts.
// - At each frame's end the ground test walks the frame's segment: a
//   crossing from above, or one up through the surface inside one tile from
//   under it. The physics' response runs on that contact first
//   (lib/game/contactResponse.ts), then the landscape handler: dry ground ends
//   the dart, water douses or skims it.
// - The update's height clamp and the map's edge after that.
//
// What a dart meets in the air — a pig, a box, a dummy — is the bullets'
// business (lib/game/bullets.ts), which hands it in as `meets`. When the frame has
// crossed the ground by then too, the ground's contact is answered first
// (`weapons/fire/body-and-ground.md`; `land` there).
//
// Pure, game space (Y-down), units a second like every speed in lib/game.

import { Approach, approachOf } from './approach'
import { FIXED, FRAME_SECONDS, groundMaterial } from './ballistics'
import type { Bounciness, Velocity } from './ballistics'
import { dragSpin, respondToSurface } from './contactResponse'
import type { FrameWay } from './frameWay'
import { waterSkipKick } from './grenade'
import { surfaceCrossing } from './groundSegment'
import { cellsOf } from './mapCells'
import type { Projectile, Shot } from './projectile'
import { clampHeight, fall, flyFrames, leftAt, pastEdge, putBack } from './roundFlight'
import { frameEnd } from './roundSweep'
import type { TerrainQuery } from './terrain'
import { WATER_DOUSE_SPEED, contactSpeed } from './waterContact'
import type { Mines } from './mines'
import { TrippedBy } from './trippedMine'
import type { Point } from './pose'
import type { Emit, RoundEnd, ShotEnd, Struck } from './events'

/**
 * The two darts' kinds, 0x24 (17 MEDIC DART) and 0x36 (18 TRANQUILLISER
 * DART): rows 0x4C25D0 and 0x4C28A0, both born in state 2 with no gravity
 * (row +0x24 = 0, 0x4C25F4 / 0x4C28C4, read by the body maker at
 * 0x4A8E4B..0x4A8E55) and both with the null point for a collider (the arm
 * 0x432243 of the switch at 0x432211). They are the only guns whose kind the
 * water arm lets skim (`dousedWhateverTheSpeed`, lib/game/waterContact.ts).
 */
const DART_KINDS: readonly Projectile['kind'][] = [0x24, 0x36]

/** Whether this gun's round is a dart, flown here. */
export const isDart = (row: Projectile): boolean => DART_KINDS.includes(row.kind)

/**
 * A dart's own material: rows +0x20 and +0x22 are 409 of 4096 on both, set on
 * the body through 0x416560 at 0x4323E2 (`weapons/medic-rows.py`). The
 * contact multiplies it with the surface's (0x414209..0x41422C).
 */
const DART_MATERIAL: Bounciness = { friction: 409 / FIXED, restitution: 409 / FIXED }

/** What ended a dart: a round's end, the map's edge (`'air'`), or DRY GROUND,
 * which plays its own sound (`roundGrounded`). */
export type DartEnd = ShotEnd | 'air' | 'ground'

/** A dart's flight, beside its `Shot`: what the frame step keeps. */
export interface DartFlight {
  /** Where this frame's travel began — the old position the step copies
   * aside and the ground test walks from (0x4167A0..0x4167D7, 0x40C03E). */
  from: Point
  /** The frames it has flown, `[proj+0xA4]`: zeroed by the constructor
   * (0x431FAE), counted once a frame (0x436727..0x436747). */
  frames: number
  /** The body's spin, `[body+0x94]`: zero at birth (0x412430..0x412448),
   * written only by a contact. */
  spin: Velocity
}

/** A dart as it leaves the hand. */
export const launchDart = (shot: Shot): DartFlight => ({
  from: { x: shot.x, y: shot.y, z: shot.z },
  frames: 0,
  spin: { x: 0, y: 0, z: 0 }
})

/** What a dart's flight needs of the world. */
export interface DartWorld {
  query: TerrainQuery
  mines: Pick<Mines, 'tread'>
  /** What it meets in the air where it now is, come there `from` in the frame
   * `way` — a pig, a box, a dummy — or null. The bullets' own test
   * (lib/game/bullets.ts), which asks `spent`, whether dry ground has ended the dart
   * already, once it has found a body and before it does anything to it. */
  meets: (shot: Shot, from: Point, way: FrameWay, spent: () => boolean) => Struck | null
  /** It has touched the ground or the water, ended there or not. */
  grounded: (shot: Shot) => void
  /** The longest step the air test may be asked across, in world units. */
  reach: number
}

/**
 * The ground or the water this frame of the dart's has crossed on its way from
 * `flight.from` to where the shot is now, answered. What ended it, or null when it
 * crossed neither or flies on.
 */
function meetGround(shot: Shot, flight: DartFlight, world: DartWorld, emit: Emit): 'ground' | 'water' | null {
  const { query } = world
  const at = surfaceCrossing(cellsOf(query), flight.from, shot)
  if (at) {
    world.grounded(shot)
    const velocity = { x: shot.vx, y: shot.vy, z: shot.vz }
    // The contact's speed and class, built from the velocity before the
    // response (0x418310 at 0x407808, 0x407772).
    // `ftol` truncates it (0x437C84; `contactSpeed`).
    const speed = contactSpeed(shot)
    const approach = approachOf(velocity)
    // The physics' response runs first (0x4A8945 before 0x4A8955): the crossing
    // lies `(1 − f)` of the frame's travel behind the dart, whose step has
    // already moved it (`weapons/fire/static-contact-response.md`).
    const ground = groundMaterial(query.tileType(at.x, at.z), false)
    const after = respondToSurface(
      { velocity, spin: flight.spin },
      { normal: query.normal(at.x, at.z), lever: { x: at.x - shot.x, y: at.y - shot.y, z: at.z - shot.z } },
      {
        friction: DART_MATERIAL.friction * ground.friction,
        restitution: DART_MATERIAL.restitution * ground.restitution
      }
    )
    shot.vx = after.velocity.x
    shot.vy = after.velocity.y
    shot.vz = after.velocity.z
    flight.spin = after.spin
    // Then the landscape handler: the mine arm first, for any projectile
    // (0x437A50, lib/game/mines.ts)…
    if (world.mines.tread(shot.x, shot.z, TrippedBy.Round)) {
      emit({ kind: 'mineTripped', at: { x: shot.x, y: query.height(shot.x, shot.z), z: shot.z } })
    }
    // …dry ground ends it, a rising contact out of it included: state 6
    // (0x437BED..0x437BF5, 0x437C7B, 0x437F31). The first per-kind switch
    // does nothing for either dart (0x437F4B); the second plays 0x1C I_BULIT1
    // at 100/100 on the spot (map 0x4381C4, 0x43806C..0x4380FC)…
    if (!query.isWater(shot.x, shot.z)) {
      emit({ kind: 'roundGrounded', at: { x: shot.x, y: shot.y, z: shot.z } })
      return 'ground'
    }
    const level = { x: shot.x, y: query.surface(shot.x, shot.z), z: shot.z }
    // …water douses a slow or plunging contact (0x437C8C, 0x437C92), as it
    // douses any round (lib/game/bullets.ts)…
    if (speed < Math.round(WATER_DOUSE_SPEED * FRAME_SECONDS) || approach === Approach.Plunging) {
      emit({ kind: 'doused', at: level })
      return 'water'
    }
    // …passes a rising one straight on, no sound, no spray, no kick
    // (0x437E70 → 0x437F10 → 0x438168)…
    if (approach === Approach.Grazing) {
      // …and SKIMS the rest: the spray and the mud sound (0x437E5D), and a
      // fifth of the contact's speed ADDED straight up by 0x4A9260
      // (0x437ED6..0x437F0B). The dart is not ended: state 2 returns at
      // 0x437F10.
      shot.vy -= waterSkipKick(speed)
      emit({ kind: 'skimmed', at: level })
    }
  }
  return null
}

/**
 * The end of one of the dart's frames: its step has carried it from
 * `flight.from` to where the shot is now. What ended it, or null when it flies
 * on.
 */
export function endDartFrame(shot: Shot, flight: DartFlight, world: DartWorld, emit: Emit): DartEnd | null {
  // Gravity from the frame after its age passed its life: the tail calls
  // 0x4AA0D0 once `[proj+0xA4]` is over the life (0x4368F5..0x436917), which
  // hands it plain gravity (0x4AA0EC) once and for good (0x4164FD..0x4164FF);
  // the step integrates the move with the old velocity and the force after it
  // (0x410EAD). The drag stays off (0x410DEA..0x410DF1).
  fall(shot, flight.frames + 1)
  flight.spin = dragSpin(flight.spin)
  const met = meetGround(shot, flight, world, emit)
  if (met !== null) return met
  flight.frames++
  clampHeight(shot)
  if (pastEdge(shot)) {
    // Put back, and over there (0x436110..0x43614C).
    putBack(shot, flight.from)
    return 'air'
  }
  flight.from = { x: shot.x, y: shot.y, z: shot.z }
  return null
}

/**
 * Fly a dart for `delta` seconds: along its frame's straight line, asking the
 * air test at steps no longer than `world.reach`, and ending each of the
 * exe's frames where the battle's clock passes it.
 */
export function flyDart(
  shot: Shot,
  flight: DartFlight,
  delta: number,
  world: DartWorld,
  emit: Emit
): RoundEnd<DartEnd> | null {
  return flyFrames<RoundEnd<DartEnd>>(
    shot,
    delta,
    world.reach,
    (from, way) => {
      /** Worked out before the ground's response turns the dart's velocity. */
      const left = leftAt(frameEnd(shot, way), way.from)
      /** The ground this frame has crossed already, answered once and only if a body is
       * met: with none it waits for the frame's end. */
      const ground: { met: ReturnType<typeof meetGround> | undefined } = { met: undefined }
      const body = world.meets(shot, from, way, () => {
        if (ground.met === undefined) ground.met = meetGround(shot, flight, world, emit)
        return ground.met === 'ground'
      })
      if (ground.met) return { end: ground.met, body, left }
      return body && { end: body, body: null, left }
    },
    () => {
      const end = endDartFrame(shot, flight, world, emit)
      if (end === null) return null
      // At the edge it is put back already.
      return { end, body: null, left: end === 'air' ? { x: shot.x, y: shot.y, z: shot.z } : leftAt(shot, flight.from) }
    }
  )
}
