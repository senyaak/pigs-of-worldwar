// A TURNING GUN'S MOTOR — a BIG_GUN or a PILLBOX turned or tilted runs a
// tank-engine loop that rises while it moves and fades when it stops.
//
// `[exe]` `objects/buildings.md` § The motor, in the disasm repo. The building
// keeps its keys of the frame in `[+0xEC]`: the turn 0x4402B0 raises one of
// the bits 0x0F whenever its request over four is not nought (0x4402F2), and
// `Building::ChangeAim` one of the bits 0x30 for any change the aim hands it
// while the weapon in hand aims (0x44025C, 0x44026D). The building's update
// 0x43F970, for kinds 0 BIG_GUN and 3 PILLBOX only (0x43F99D), then runs one
// ramp for the turn bits (0x43F9A6) and another for the aim bits (0x43FBD0),
// each its own `EN_TANK` loop (lib/game/motorRamp.ts), and clears the keys for
// the next frame (0x43FDC7).
//
// The keys are the building's own (`Building.motorKeys`, lib/game/indoors.ts),
// raised by the battle's turn and tilt, and by the jump `Pig::ReadyWeapon`
// makes the barrel as a weapon comes out inside (0x46927C, 0x469281;
// `objects/barrels.md` § What moves the angle) — all three in
// lib/game/battle/gun.ts — and read here once an exe frame.
//
// Pure, seconds, like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'
import type { Emit } from './events'
import { buildingTurns } from './gunTurn'
import type { Building } from './indoors'
import { createMotorRamp, stepMotorRamp } from './motorRamp'
import type { MotorRamp } from './motorRamp'

/** Which of a mount's motors: a gun's turn, bits 0x0F of the building's
 * `[+0xEC]`; the aim, bits 0x30 of a building's or a hull's; or a hull's drive
 * and turn, bits 0x0F of its motion register `[veh+0xC0]`
 * (lib/game/hullEngine.ts). */
export enum MotorAxis {
  Turn = 'turn',
  Aim = 'aim',
  Drive = 'drive'
}

/** What the motor needs of the battle. */
export interface GunMotorWorld {
  /** Every mount still on the map (lib/game/indoors.ts, `Indoors.all`). */
  mounts: () => readonly Pick<Building, 'id' | 'mount' | 'kind' | 'motorKeys'>[]
}

export interface GunMotors {
  /** Run the motors once for every whole exe frame `delta` completes. */
  update(delta: number): void
}

/** Whether a mount runs the motor: a building of kind BIG_GUN or PILLBOX
 * (0x43F990..0x43F9A0, the same two that turn, lib/game/gunTurn.ts). */
export const hasMotor = (one: Pick<Building, 'mount' | 'kind'>): boolean =>
  one.mount === 'building' && buildingTurns(one.kind)

export function createGunMotors(world: GunMotorWorld, emit: Emit): GunMotors {
  /** Each gun's two ramps, by the gun's id. */
  const motors = new Map<Building['id'], Map<MotorAxis, MotorRamp>>()
  let carry = 0

  const rampOf = (gun: Building['id'], axis: MotorAxis): MotorRamp => {
    let axes = motors.get(gun)
    if (axes === undefined) {
      axes = new Map()
      motors.set(gun, axes)
    }
    let ramp = axes.get(axis)
    if (ramp === undefined) {
      ramp = createMotorRamp()
      axes.set(axis, ramp)
    }
    return ramp
  }

  /** One exe frame of the update's two ramps, for every gun on the map. */
  const frame = (): void => {
    for (const gun of world.mounts()) {
      // A hull's keys are its own drive wrapper's, which reads and clears them
      // (0x49DF1B; lib/game/hullEngine.ts): this is the building's update.
      if (gun.mount !== 'building') continue
      // Every building's keys go at the frame's end (0x43FDC7); only a gun
      // reads them first.
      if (hasMotor(gun)) {
        for (const axis of [MotorAxis.Turn, MotorAxis.Aim]) {
          const ramp = rampOf(gun.id, axis)
          const was = { playing: ramp.playing, volume: ramp.volume, pitch: ramp.pitch }
          stepMotorRamp(ramp, gun.motorKeys.has(axis))
          if (ramp.playing === was.playing && ramp.volume === was.volume && ramp.pitch === was.pitch) continue
          emit({ kind: 'gunMotor', gun: gun.id, axis, playing: ramp.playing, volume: ramp.volume, pitch: ramp.pitch })
        }
      }
      gun.motorKeys.clear()
    }
  }

  return {
    update(delta) {
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        frame()
      }
    }
  }
}
