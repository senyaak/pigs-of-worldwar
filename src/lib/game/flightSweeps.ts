// EVERY SWEEP OF A STEP, HELD TO THE STEP'S END and then handed to what flies
// and goes off when a sweep reaches it: the jetpack's pack, the guided and the
// homing missile (lib/game/blastSweep.ts, `strike`).
//
// `[exe]` `weapons/fire/blast-push-projectile.md` § What the push does next
// (the disasm repo): an effect made in a step is the newest object and is
// updated after every projectile already in flight
// (`effects/child-first-update.md`, 0x4A895A), so its sweep's push lands in
// that frame; the next world update steps the physics (0x4A8945) and the pump
// then sets the shell off (0x4A8955, 0x4381F0). So a sweep in frame N sets it
// off in frame N + 1, never in N: the engine hands this step's sweeps over at
// the step's end, once every projectile has taken its frame
// (lib/game/engine.ts, `step`).
//
// Pure, game space (Y-down), like the rest of lib/game.

import type { Sweep } from './blastSweep'
import { handling } from './events'
import type { BattleBus } from './events'

/** Whatever flies and answers a sweep. */
export interface SweptInFlight {
  blasted(sweep: Sweep): void
}

export interface FlightSweeps {
  /** Hand every sweep heard since the last call to each of `flying`, in the
   * order they were made, and forget them. */
  deliver(): void
}

/** Listen on `bus` for every sweep a step makes, and hold it for `deliver`. */
export function createFlightSweeps(bus: Pick<BattleBus, 'on'>, flying: readonly SweptInFlight[]): FlightSweeps {
  const held: Sweep[] = []
  bus.on(handling({ blasted: (sweep) => held.push(sweep) }))
  return {
    deliver() {
      for (const sweep of held.splice(0)) {
        for (const one of flying) one.blasted(sweep)
      }
    }
  }
}
