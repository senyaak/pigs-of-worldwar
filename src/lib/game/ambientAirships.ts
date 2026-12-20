// THE AMBIENT AIRSHIP IN THE BATTLE — the one NORMAL MODE sends with nobody
// asking, held while it is in the air and flown a frame at a time
// (lib/game/ambientAirship.ts is the gate, the way in and the flight).
//
// Apart from the strike airships (lib/game/airships.ts) because everything else
// in the battle that reads those asks a thing this one never answers: it
// carries nobody, drops nothing, takes no camera and holds no turn
// (`objects/airship.md` § The two flights side by side). The one rule that
// counts both is the gate's own: none is sent while an airship of any sort is
// alive (0x4916B6, 0x4916BF), so it is handed how many strike airships are.
//
// The exe's step runs the mode machine first and the world after it
// (0x47FB35, 0x47FBD4, `scale/frame-rate.md`), and so does the engine's: the
// gate and the way in roll in the battle's frame (`pass`,
// lib/game/battle/ambientGate.ts), the flight in the world's (`update`,
// lib/game/engine.ts), whatever mode the battle is in.
//
// It never leaves: nothing but a hit ends it (0x49ABA1 → 0x49C850 → 0x49ABB9),
// and nothing can hit it yet (docs/todo/ambient-airship.md).
//
// Pure, seconds, like the rest of lib/game.

import { exeRand, sendAmbient, sendsAmbient, stepAmbient } from './ambientAirship'
import type { AmbientAirship } from './ambientAirship'
import { FRAME_SECONDS } from './ballistics'
import type { Random } from './random'

export interface AmbientSky {
  /** The map's highest ground, game Y-down — the exe's ceiling `[map+0x30]`
   * (lib/game/terrain.ts, `TerrainQuery.peak`). */
  ceiling: number
  /** The battle is played between machines: `[game+0x320]` (0x4916A3). */
  networkGame: boolean
  /** How many strike airships are in the air (lib/game/airships.ts). */
  strikes(): number
  /** The battle's one stream (lib/game/random.ts). */
  random: Random
}

export interface AmbientAirships {
  /** `delta` of NORMAL MODE gone by: the gate, once for every exe frame of it,
   * and the airship it sends (0x491699..0x4916D5). `charging` is the fire
   * gauge, `[game+0x4E4]`. */
  pass(delta: number, charging: boolean): void
  /** Fly it, a whole exe frame at a time (0x49C850). */
  update(delta: number): void
  /** The one in the air, or null. */
  flight(): Readonly<AmbientAirship> | null
}

export function createAmbientAirships({ ceiling, networkGame, strikes, random }: AmbientSky): AmbientAirships {
  const rand = exeRand(random)
  let ship: AmbientAirship | null = null
  /** Time of NORMAL MODE not yet put to the gate, against `FRAME_SECONDS`. */
  let offered = 0
  /** …and time it has not flown yet. */
  let carry = 0

  return {
    pass(delta, charging) {
      offered += delta
      while (offered >= FRAME_SECONDS) {
        offered -= FRAME_SECONDS
        const alive = strikes() + (ship === null ? 0 : 1)
        if (!sendsAmbient(charging, networkGame, alive, rand)) continue
        ship = sendAmbient(ceiling, rand)
        // The world's half of this very step flies its first frame.
        carry = FRAME_SECONDS
      }
    },
    update(delta) {
      if (ship === null) return
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        stepAmbient(ship, rand)
      }
    },
    flight: () => ship
  }
}
