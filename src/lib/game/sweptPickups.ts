// THE PICKUPS IN A BLAST'S ONE SWEEP: a crate, a medal or a drum is woken and
// thrown, and told of the blast.
//
// `[exe]` `weapons/fire/phantom-sweep.md` (the disasm repo). The sweep 0x409EF0
// finds a pickup as it finds any body: its own box touched by the blast's sphere,
// and one of the two sight lines to its centre open. Then:
//
// - one still under its canopy is not thrown: the push half goes on only when
//   `[obj+0x89]` is 0 (0x40A2BD's switch), a byte of the pointer to the canopy. So
//   whether the exe throws one from under its canopy is the heap's; here none is
//   (docs/facts/exe-fixes.md);
// - the gases' and the heal's sweep wakes nothing and pushes nothing (0x489AAA:
//   `[ph+0x50]` and `[ph+0x51]` clear; `pushes` in lib/game/blastSweep.ts);
// - any other wakes it, whatever its force (0x40A309 → 0x4A9720), and ADDS the
//   force builder's push over its mass, 60, to the speed it has (0x40A41A,
//   0x40A500; lib/game/blastPush.ts). No spin: the coin is a pig's alone.
//
// What it does from then on is lib/game/wokenCrates.ts.
//
// Whatever it does to its speed, the contact is queued (0x40A296), ahead of both gates: a
// gas's and the heal's as well, round a corner, their phantom skipping the sight lines
// (`[ph+0x52]`, 0x40A12B). It is a touch as any body's is, on the next frame
// (lib/game/pickupDamage.ts): one under its canopy loses it, with the puff and the thud
// (0x4665B1..0x466649), and falls the rest of the way. Only the explosions' ids hurt
// (0x4667A0..0x4667B9).
//
// Pure, game space (Y-down).

import { catches } from './blastCatch'
import { blastPush } from './blastPush'
import type { Seen } from './blastSight'
import { pushes, sweeps } from './blastSweep'
import type { Sweep } from './blastSweep'
import type { MapObject } from '../formats/pog'
import type { Oriented } from './orientedBox'
import type { Velocity } from './tumble'
import { PICKUP_MAKE } from './wokenCrates'
import { hurtsBuildings } from './wreck'

/** A pickup as a sweep finds it. */
export interface SweptPickup {
  id: MapObject['id']
  /** Its box, where it is and as it is turned. */
  box: Oriented
  /** Under a canopy: told of the blast, and not thrown. */
  hung: boolean
}

/** What a blast hurts with: its centre, the row's +0x04 and its +0x0C, in 128ths. */
export type HurtfulBlast = Pick<Sweep, 'at' | 'radius'> & { damage: number }

export interface SweptPickups {
  /** Every one a sweep can find: in the physics. */
  swept(): readonly SweptPickup[]
  /** Wake it, if it is asleep, and add this to its speed, units a frame. */
  push(id: SweptPickup['id'], by: Velocity): void
  /** A blast has touched it, which it hears of on the next frame (lib/game/pickupDamage.ts):
   * null for one that hurts no pickup, a gas or a heal. */
  struck(id: SweptPickup['id'], blast: HurtfulBlast | null): void
}

/** The sweep over the pickups of a blast of `damage`, in 128ths. `unseen` is its own
 * sight (lib/game/blastSight.ts). */
export function sweepPickups(sweep: Sweep, damage: number, pickups: SweptPickups, unseen: Seen): void {
  if (!sweeps(sweep.effect)) return
  for (const { id, box, hung } of pickups.swept()) {
    if (!catches(sweep, { box }) || unseen(box.centre, id)) continue
    // The ids a building is hurt by, asked here at 0x4667A0..0x4667B9.
    pickups.struck(id, hurtsBuildings(sweep.effect) ? { at: { ...sweep.at }, radius: sweep.radius, damage } : null)
    if (hung || !pushes(sweep.effect)) continue
    const { x, y, z } = box.centre
    const off = { x: x - sweep.at.x, y: y - sweep.at.y, z: z - sweep.at.z }
    pickups.push(id, blastPush(sweep.force, sweep.radius, off, PICKUP_MAKE.mass))
  }
}
