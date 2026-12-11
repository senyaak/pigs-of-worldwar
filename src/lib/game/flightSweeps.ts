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
// A GAS CLOUD sweeps too: every effect of id 0x42..0x62 gets a phantom of its
// row's radius and sweeps once at its first update, and a gas's, ids
// 0x5D..0x5F, queues the same contact with no sight lines and no push
// (`weapons/projectile-contacts.md` § Meeting a blast; 0x489493, 0x48A579..
// 0x48A593, 0x489AAA..0x489AB3, 0x40A12B, 0x40A30E). The pack's handler and
// the missiles' take any such id (0x4383E6, 0x438481), so a cloud let go
// beside one sets it off. lib/game/gas.ts sweeps the pigs itself and says each
// cloud as `gasPuffed`; it is held here as the sweep it is, with the cloud's
// id for the effect. The picture of a `blasted` is not drawn for it.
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

/** Listen on `bus` for every sweep a step makes — a blast's and a gas
 * cloud's — and hold it for `deliver`. */
export function createFlightSweeps(bus: Pick<BattleBus, 'on'>, flying: readonly SweptInFlight[]): FlightSweeps {
  const held: Sweep[] = []
  bus.on(
    handling({
      blasted: (sweep) => held.push(sweep),
      gasPuffed: ({ at, cloud, radius, force }) => held.push({ at, effect: cloud, radius, force })
    })
  )
  return {
    deliver() {
      for (const sweep of held.splice(0)) {
        for (const one of flying) one.blasted(sweep)
      }
    }
  }
}
