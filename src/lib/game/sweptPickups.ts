// THE PICKUPS IN A BLAST'S ONE SWEEP: a crate, a medal or a drum is woken and
// thrown.
//
// `[exe]` `weapons/fire/phantom-sweep.md` (the disasm repo). The sweep 0x409EF0
// finds a pickup as it finds any body: its own box touched by the blast's sphere,
// and one of the two sight lines to its centre open. Then:
//
// - one still under its canopy is passed over: the push half goes on only when
//   `[obj+0x89]` is 0 (0x40A2BD's switch), the middle byte of the pointer to the
//   canopy. So the exe throws one crate in 256 from under its canopy, by where the
//   heap put it; here none is (docs/facts/exe-fixes.md);
// - the gases' and the heal's sweep wakes nothing and pushes nothing (0x489AAA:
//   `[ph+0x50]` and `[ph+0x51]` clear; `pushes` in lib/game/blastSweep.ts);
// - any other wakes it, whatever its force (0x40A309 → 0x4A9720), and ADDS the
//   force builder's push over its mass, 60, to the speed it has (0x40A41A,
//   0x40A500; lib/game/blastPush.ts). No spin: the coin is a pig's alone.
//
// What it does from then on is lib/game/wokenCrates.ts.
//
// `[gap]` What the blast takes off it is #754's; and a crate under its canopy that a
// blast touches loses the canopy, as at any touch (its `OnHit`, 0x4665B1..0x4665CE),
// #1631.
//
// Pure, game space (Y-down).

import { catches } from './blastCatch'
import { blastPush } from './blastPush'
import type { Seen } from './blastSight'
import { pushes } from './blastSweep'
import type { Sweep } from './blastSweep'
import type { MapObject } from '../formats/pog'
import type { Oriented } from './orientedBox'
import { exeBox } from './projectileBody'
import type { Velocity } from './tumble'
import { PICKUP_MAKE } from './wokenCrates'

/** A pickup as a sweep finds it. */
export interface SweptPickup {
  id: MapObject['id']
  /** Its box, where it is and as it is turned. */
  box: Oriented
}

export interface SweptPickups {
  /** Every one a sweep can throw: in the physics, with no canopy over it. */
  swept(): readonly SweptPickup[]
  /** Wake it, if it is asleep, and add this to its speed, units a frame. */
  push(id: SweptPickup['id'], by: Velocity): void
}

/** The sweep over the pickups. `unseen` is the blast's own sight
 * (lib/game/blastSight.ts). */
export function sweepPickups(sweep: Sweep, pickups: SweptPickups, unseen: Seen): void {
  if (!pushes(sweep.effect)) return
  for (const { id, box } of pickups.swept()) {
    if (!catches(sweep, { box: exeBox(box) }) || unseen(box.centre, id)) continue
    const { x, y, z } = box.centre
    const off = { x: x - sweep.at.x, y: y - sweep.at.y, z: z - sweep.at.z }
    pickups.push(id, blastPush(sweep.force, sweep.radius, off, PICKUP_MAKE.mass))
  }
}
