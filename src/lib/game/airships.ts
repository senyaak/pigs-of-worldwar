// The STRIKE AIRSHIPS in the air — every one an AIR STRIKE has sent, flown a
// frame at a time (lib/game/airship.ts), its bombs let go into the battle's
// lobs, its drone and its drops announced.
//
// The world's, not the turn's: an airship is a vehicle the exe updates every
// frame whoever's turn it is, and it flies on out after the turn it was sent
// in has been handed over. What the turn waits on is `holding`, the flag the
// flight raises while it is inbound or hovering (`[0x537FC0]`).
//
// Pure, seconds, game space — like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'
import { holdsTurn, launchAirship, stepAirship } from './airship'
import type { Airship } from './airship'
import type { Emit } from './events'
import { AIRSHIP_BOMB } from './grenade'
import type { Lobs } from './lobs'
import type { Point } from './pose'
import { headingOfYaw } from './targeting'

export interface AirshipWorld {
  /** The map's highest ground, game Y-down — the exe's ceiling `[map+0x30]`
   * (lib/game/terrain.ts, `TerrainQuery.peak`). */
  ceiling: number
  /** Where the bombs go. */
  lobs: Pick<Lobs, 'drop'>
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

export interface Airships {
  /** Send one in at `target` on `bearing` (0x470430 with kind 5, cargo 1). */
  launch(target: Point, bearing: number): void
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
  const ships: { id: number; flight: Airship }[] = []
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
      const { id, flight } = ships[i]
      const was = { playing: flight.playing, volume: flight.volume, pitch: flight.pitch }
      const drop = stepAirship(flight)
      if (drop !== null) {
        world.lobs.drop(AIRSHIP_BOMB, drop.at, headingOfYaw(drop.yaw), drop.aim, drop.charge)
        emit({ kind: 'bombDropped', at: { ...drop.at } })
      }
      tune(id, flight, was)
      if (flight.gone) ships.splice(i, 1)
    }
  }

  return {
    launch(target, bearing) {
      ships.push({ id: named++, flight: launchAirship(target, bearing, world.ceiling) })
    },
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
