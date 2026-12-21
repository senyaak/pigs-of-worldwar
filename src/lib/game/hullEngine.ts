// A DRIVEN VEHICLE'S ENGINE — `EN_TANK` looped on the hull while a drive or
// turn key is held, rising for a second and winding down once it is let go; a
// second loop for a TANK's or AM_TANK's turret; and a splash where a driven
// hull crosses the water's edge.
//
// `[exe]` `anim/engine-sound.md`, in the disasm repo: the drive wrapper
// 0x49D4C0, run every frame of a ground hull (kinds 0..4) whose body is asleep
// (0x49A86D, 0x49AA10). Its engine arm 0x49D71B..0x49DD11 runs the ramp of
// lib/game/motorRamp.ts on bits 0x0F of the motion register `[veh+0xC0]`, drive
// forward or back and turn either way, against their copy from the frame
// before `[veh+0xC2]`; its turret arm 0x49DD14..0x49DF0F runs the same ramp on
// bits 0x30 for kinds 1 AM_TANK and 3 TANK only (0x49DD1A, 0x49DD1F). The
// wrapper clears the register at its end (0x49DF1B..0x49DF47).
//
// The keys are the hull's own (`Building.motorKeys`, lib/game/indoors.ts): the
// drive raises `MotorAxis.Drive` (lib/game/battle/hull.ts) and the turret's
// `Vehicle::ChangeAim` 0x49B6E0 `MotorAxis.Aim` (lib/game/battle/gun.ts).
//
// Its six bounds tests (0x49D503..0x49D5D4, x and z within ±15871) are not
// asked: a hull's x and z are held inside ±0x3000 by the drive itself
// (0x49BC3D; lib/game/drive.ts).
//
// Pure, seconds, like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'
import type { Emit } from './events'
import { MotorAxis } from './gunMotor'
import { isGroundHull } from './hullDamage'
import type { Building } from './indoors'
import { createMotorRamp, stepMotorRamp } from './motorRamp'
import type { MotorRamp } from './motorRamp'
import type { TerrainQuery } from './terrain'

/** The kinds whose turret runs a motor: 1 AM_TANK and 3 TANK (0x49DD1A,
 * 0x49DD1F) — the two whose turret moves (`objects/vehicle-turret.md`). */
export const TURRET_MOTOR_KINDS: ReadonlySet<Building['kind']> = new Set([1, 3])

/** What the engine needs of the battle. */
export interface HullEngineWorld {
  /** Every mount still on the map (lib/game/indoors.ts, `Indoors.all`); a
   * wrecked hull is taken off it (lib/game/hullWreck.ts). */
  mounts: () => readonly Pick<Building, 'id' | 'mount' | 'kind' | 'motorKeys' | 'flight' | 'box'>[]
  /** Whether a point is water — type 4 or 0xB under the water bit, with
   * `IsInWater` agreeing — and where its water line is (lib/game/terrain.ts). */
  query: Pick<TerrainQuery, 'isWater' | 'surface'>
}

export interface HullEngines {
  /** Run the wrapper's two arms once for every whole exe frame `delta`
   * completes. */
  update(delta: number): void
}

/** One hull's two loops and the engine's water flag. */
interface Engine {
  drive: MotorRamp
  turret: MotorRamp
  /** `[veh+0x11C]`: whether the hull was on water when the engine started, or
   * at its last crossing; 0 when it stops (0x49D87C). */
  wet: boolean
}

export function createHullEngines(world: HullEngineWorld, emit: Emit): HullEngines {
  /** Every ground hull's engine, by the hull's id. */
  const engines = new Map<Building['id'], Engine>()
  let carry = 0

  const engineOf = (hull: Building['id']): Engine => {
    let one = engines.get(hull)
    if (one === undefined) {
      one = { drive: createMotorRamp(), turret: createMotorRamp(), wet: false }
      engines.set(hull, one)
    }
    return one
  }

  /** Step one ramp on its key, and say what changed. */
  const run = (
    hull: Building['id'],
    axis: MotorAxis,
    ramp: MotorRamp,
    up: boolean,
    crossed: (started: boolean) => boolean
  ): void => {
    const was = { playing: ramp.playing, volume: ramp.volume, pitch: ramp.pitch }
    stepMotorRamp(ramp, up)
    const restart = up && ramp.playing && crossed(!was.playing)
    if (!restart && ramp.playing === was.playing && ramp.volume === was.volume && ramp.pitch === was.pitch) return
    emit({ kind: 'hullEngine', hull, axis, playing: ramp.playing, volume: ramp.volume, pitch: ramp.pitch, restart })
  }

  /** One exe frame of the drive wrapper's sound, for every ground hull. */
  const frame = (): void => {
    const present = new Set<Building['id']>()
    for (const hull of world.mounts()) {
      if (hull.mount !== 'vehicle' || !isGroundHull(hull.kind)) continue
      present.add(hull.id)
      // A thrown hull's update takes the airborne arm, not the wrapper
      // (0x49A86D): its loops keep their level, their counters wait, and its
      // keys are not cleared.
      if (hull.flight !== null) continue
      const engine = engineOf(hull.id)
      // "On water" at the hull's centre, where this frame's motion left it
      // (0x49D733..0x49D7EC, 0x49DAC2..0x49DADA).
      const wet = world.query.isWater(hull.box.x, hull.box.z)
      run(hull.id, MotorAxis.Drive, engine.drive, hull.motorKeys.has(MotorAxis.Drive), (started) => {
        // The first frame of a hold with no engine sets the flag to where the
        // hull is (0x49D9C5, 0x49DA01): starting on water splashes nothing.
        if (started) {
          engine.wet = wet
          return false
        }
        if (wet === engine.wet) return false
        // The crossing, into water (0x49DAC2..0x49DAE8) or out of it
        // (0x49DB91..0x49DB98): the loop stopped and started again at the
        // current level (0x49DB50, 0x49DC00), the splash effect 0x0E
        // (0x49DC49) and `I_SPLASH` at 60 (0x49DC6D) at the hull's point. The
        // effect's own Init puts it on the water line (0x488C19).
        engine.wet = wet
        emit({
          kind: 'hullSplashed',
          hull: hull.id,
          at: { x: hull.box.x, y: world.query.surface(hull.box.x, hull.box.z), z: hull.box.z }
        })
        return true
      })
      // The stop at the fade's end clears the flag (0x49D87C).
      if (!engine.drive.playing) engine.wet = false
      // The turret's motor: no water test (0x49DD14..0x49DF0F).
      if (TURRET_MOTOR_KINDS.has(hull.kind)) {
        run(hull.id, MotorAxis.Aim, engine.turret, hull.motorKeys.has(MotorAxis.Aim), () => false)
      }
      hull.motorKeys.clear()
    }
    // A hull gone from the map takes its loops with it: the destructor stops
    // both handles that are not −1 (0x49A121..0x49A144).
    for (const [id, engine] of engines) {
      if (present.has(id)) continue
      for (const [axis, ramp] of [
        [MotorAxis.Drive, engine.drive],
        [MotorAxis.Aim, engine.turret]
      ] as const) {
        if (!ramp.playing) continue
        emit({ kind: 'hullEngine', hull: id, axis, playing: false, volume: ramp.volume, pitch: ramp.pitch, restart: false })
      }
      engines.delete(id)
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
