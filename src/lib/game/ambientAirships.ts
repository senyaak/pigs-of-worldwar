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
// What whoever draws it needs is `view`, the snapshot's `ambient`; its drone is
// the `drone` event the strike airships' is, named apart from theirs
// (`FIRST_NAME`).
//
// Pure, seconds, like the rest of lib/game.

import { ambientRoll, sendAmbient, sendsAmbient, stepAmbient } from './ambientAirship'
import type { AmbientAirship } from './ambientAirship'
import type { AirshipView } from './airships'
import { FRAME_SECONDS } from './ballistics'
import type { Emit } from './events'
import { exeRand } from './random'
import type { Random } from './random'
import { headingOfYaw } from './targeting'

/** The ambient airship as whoever draws it needs it: a strike airship's view
 * and the bank its flight rolls the hull by. */
export interface AmbientView extends AirshipView {
  /** The ROLL about the hull's own forward axis after its yaw, 4096ths, game
   * space (Y-down): a positive one lifts its +z side, as lib/game/hullFrame.ts
   * counts a hull's. The exe's `0x4A9660(−heading, 2·bank, 0)` (0x49CB25) is
   * `Ry(−heading) · Rx(2·bank)` in its own y-up world
   * (`movement/turned-bodies.md`, the builders in
   * `weapons/fire/projectile-pose.md`); flipped once into Y-down
   * (docs/facts/space-and-scale.md) the Rx turns the other way, so the hull's
   * +z side — the inside of its turn, the heading only growing (0x49CAA7) —
   * goes DOWN: it banks into its turns. */
  roll: number
}

/** The first ambient airship's name, its view's `id` and its drone's `ship`.
 * The strike airships count theirs up from 0 (lib/game/airships.ts), so the
 * ambient ones count DOWN from here and the two never share a loop or a
 * tween: a strike can be called under one. */
const FIRST_NAME = -1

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
  /** …as whoever draws it needs it, or null: where it is, its heading in this
   * engine's terms and its roll. */
  view(): AmbientView | null
}

export function createAmbientAirships(
  { ceiling, networkGame, strikes, random }: AmbientSky,
  emit: Emit
): AmbientAirships {
  const rand = exeRand(random)
  let ship: AmbientAirship | null = null
  /** The name of the one in the air (`FIRST_NAME`), and of the next. */
  let id = FIRST_NAME
  let next = FIRST_NAME
  /** Time of NORMAL MODE not yet put to the gate, against `FRAME_SECONDS`. */
  let offered = 0
  /** …and time it has not flown yet. */
  let carry = 0

  /** One frame of its flight, and its drone announced when the frame moved it:
   * `EN_BIP` started at volume 0 and pitch 112 on the step its ramp reaches
   * 0x18, then each step of the fade (0x49C8FB..0x49C950) — the strike
   * airships' event (lib/game/airships.ts, `tune`). */
  const frame = (flying: AmbientAirship): void => {
    const was = { playing: flying.playing, volume: flying.volume, pitch: flying.pitch }
    stepAmbient(flying, rand)
    if (flying.playing === was.playing && flying.volume === was.volume && flying.pitch === was.pitch) return
    emit({ kind: 'drone', ship: id, playing: flying.playing, volume: flying.volume, pitch: flying.pitch })
  }

  return {
    pass(delta, charging) {
      offered += delta
      while (offered >= FRAME_SECONDS) {
        offered -= FRAME_SECONDS
        const alive = strikes() + (ship === null ? 0 : 1)
        if (!sendsAmbient(charging, networkGame, alive, rand)) continue
        ship = sendAmbient(ceiling, rand)
        id = next--
        // The world's half of this very step flies its first frame.
        carry = FRAME_SECONDS
      }
    },
    update(delta) {
      if (ship === null) return
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        frame(ship)
      }
    },
    flight: () => ship,
    view: () =>
      ship === null
        ? null
        : {
            id,
            x: ship.x,
            y: ship.y,
            z: ship.z,
            heading: headingOfYaw(ship.heading),
            roll: -ambientRoll(ship)
          }
  }
}
