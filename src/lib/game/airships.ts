// The STRIKE AIRSHIPS in the air — every one an AIR STRIKE, a CLUSTER AIR
// STRIKE or a SPECIAL OPS has sent, flown a frame at a time (lib/game/airship.ts), its bombs let go
// into the battle's lobs or its pig let fall, its drone and its drops
// announced.
//
// The pig a SPECIAL OPS airship carries is aboard here and nowhere else: from
// the press until the drop it is not drawn (`[pig+0x30] = 0`, 0x469B7B) and
// its body is out of the world, and `carrying` is how the rest of the battle
// knows (`objects/airship.md`).
//
// The camera each one takes as it is sent, and hands to the bomb its cargo
// arm names or to its pig, is lib/game/strikeCamera.ts; this tells it when.
//
// The world's, not the turn's: an airship is a vehicle the exe updates every
// frame whoever's turn it is, and it flies on out after the turn it was sent
// in has been handed over. What the turn waits on is `holding`, the flag the
// flight raises while it is inbound or hovering (`[0x537FC0]`).
//
// Pure, seconds, game space — like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'
import { Cargo, holdsTurn, launchAirship, stepAirship } from './airship'
import type { Airship, BombCargo } from './airship'
import type { Emit } from './events'
import type { Pig } from './game'
import { AIRSHIP_BOMB, FIRE_BOMB } from './grenade'
import type { Lobbed } from './grenade'
import type { Lobs } from './lobs'
import type { Point } from './pose'
import type { StrikeCamera } from './strikeCamera'
import { headingOfYaw } from './targeting'

export interface AirshipWorld {
  /** The map's highest ground, game Y-down — the exe's ceiling `[map+0x30]`
   * (lib/game/terrain.ts, `TerrainQuery.peak`). */
  ceiling: number
  /** Where the bombs go. */
  lobs: Pick<Lobs, 'drop'>
  /** The camera every one of them takes as it is sent (0x4705D1) and hands
   * on over the target (0x49B616, 0x49B1B6). */
  camera: Pick<StrikeCamera, 'seat' | 'bombAway' | 'pigAway'>
  /** The pig a SPECIAL OPS airship lets go: put with its soles `at`, facing
   * `heading` (this engine's), and falling (`Pig::DropFromAirship`, 0x471640;
   * lib/game/battle/flight.ts). */
  release(pig: Pig, at: Point, heading: number): void
  /** One has flown off the map and is finished (0x49CC9E..0x49CD2B): its finish
   * puts out whoever climbed to it (0x49A190; lib/game/flyingMounts.ts). Told
   * while it is still among `all`. */
  finished(ship: AirshipView['id']): void
}

/** One airship as whoever draws it needs it: where, and which way the hull
 * points — in this engine's heading, forward `(sin h, cos h)`. */
export interface AirshipView {
  id: number
  x: number
  y: number
  z: number
  heading: number
}

/** The row each bomb cargo lets go: 390 `WE_BOMB` for cargo 1 (0x49B5A7),
 * 391 `WE_FIRB` for cargo 2 (0x49B3A1). */
export const BOMB_ROW: Record<BombCargo, Lobbed['skill']> = {
  [Cargo.Bombs]: AIRSHIP_BOMB,
  [Cargo.FireBombs]: FIRE_BOMB
}

export interface Airships {
  /** Send one in at `target` on `bearing` with bombs (0x470430 with kind 5,
   * cargo 1 for 58 or 2 for 59). */
  launch(target: Point, bearing: number, cargo: BombCargo): void
  /** …and one with `pig` aboard (0x470430 with kind 5, cargo 4; 0x469B61). */
  airlift(target: Point, bearing: number, pig: Pig): void
  /** Whether `pig` is aboard one — not drawn, and nowhere on the field. */
  carrying(pig: Pig): boolean
  /** Fly them all, a whole exe frame at a time. */
  update(delta: number): void
  /** Whether one is inbound or hovering — the turn waits for it. */
  holding(): boolean
  /** Every one still in the air. */
  all(): readonly AirshipView[]
  /** Spec access to the flights themselves. */
  flights(): readonly Airship[]
  /** Drop the lot — a new battle, or a warp — and stop any drone still
   * sounding. */
  clear(): void
}

export function createAirships(world: AirshipWorld, emit: Emit): Airships {
  /** `pig` is who is aboard, null for a bomber or once it has let go. */
  const ships: { id: number; flight: Airship; pig: Pig | null }[] = []
  let named = 0
  /** Real time not yet stepped, against `FRAME_SECONDS`. */
  let carry = 0

  /** Announce the drone when it moves. */
  const tune = (id: number, flight: Airship, was: { playing: boolean; volume: number; pitch: number }): void => {
    if (flight.playing === was.playing && flight.volume === was.volume && flight.pitch === was.pitch) return
    emit({ kind: 'drone', ship: id, playing: flight.playing, volume: flight.volume, pitch: flight.pitch })
  }

  const frame = (): void => {
    for (let i = ships.length - 1; i >= 0; i--) {
      const ship = ships[i]
      const { id, flight } = ship
      const was = { playing: flight.playing, volume: flight.volume, pitch: flight.pitch }
      const drop = stepAirship(flight)
      if (drop !== null && drop.cargo !== Cargo.Pig) {
        const bomb = world.lobs.drop(BOMB_ROW[drop.cargo], drop.at, headingOfYaw(drop.yaw), drop.aim, drop.charge)
        emit({ kind: 'bombDropped', at: { ...drop.at } })
        if (bomb === null) console.warn(`airship ${id} let go of a bomb with no row`)
        else if (drop.followed) world.camera.bombAway(id, bomb)
      }
      if (drop !== null && drop.cargo === Cargo.Pig) {
        const pig = ship.pig
        ship.pig = null
        if (pig === null) {
          console.warn(`airship ${id} let go of a pig it was not carrying`)
        } else {
          world.release(pig, drop.at, headingOfYaw(drop.yaw))
          world.camera.pigAway(id, pig.id)
          // …and it squeals as it goes: P_SQUEA1 at 90/100 (0x49B268).
          emit({ kind: 'pigDropped', pig: pig.id, at: { ...drop.at } })
        }
      }
      tune(id, flight, was)
      if (flight.gone) {
        world.finished(id)
        ships.splice(i, 1)
      }
    }
  }

  return {
    launch(target, bearing, cargo) {
      const id = named++
      ships.push({ id, flight: launchAirship(target, bearing, world.ceiling, cargo), pig: null })
      world.camera.seat(id, target, bearing, world.ceiling)
    },
    airlift(target, bearing, pig) {
      const id = named++
      ships.push({ id, flight: launchAirship(target, bearing, world.ceiling, Cargo.Pig), pig })
      world.camera.seat(id, target, bearing, world.ceiling)
    },
    carrying: (pig) => ships.some((ship) => ship.pig === pig),
    update(delta) {
      if (ships.length === 0) {
        carry = 0
        return
      }
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        frame()
      }
    },
    holding: () => ships.some(({ flight }) => holdsTurn(flight)),
    all: () =>
      ships.map(({ id, flight }) => ({
        id,
        x: flight.x,
        y: flight.y,
        z: flight.z,
        heading: headingOfYaw(flight.heading)
      })),
    flights: () => ships.map(({ flight }) => flight),
    clear() {
      for (const { id, flight } of ships) {
        if (flight.playing) emit({ kind: 'drone', ship: id, playing: false, volume: 0, pitch: flight.pitch })
      }
      ships.length = 0
      carry = 0
    }
  }
}
